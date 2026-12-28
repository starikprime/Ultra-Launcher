//! This is an observation channel, not another settings writer. The plug-in
//! owns Backspace preferences and the game owns F10 preferences.
use serde_json::Value;
use std::io::{Read, Write};
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, mpsc};
use std::time::{Duration, Instant, SystemTime};
use windows_sys::Win32::Foundation::FILETIME;
use windows_sys::Win32::System::Threading::{GetCurrentProcess, GetProcessTimes};

const STATUS: &str = "RTXMFG-Universal.status.json";
const MAX_BYTES: usize = 96 * 1024;
const MAX_AGE: Duration = Duration::from_secs(12);
const POLL: Duration = Duration::from_millis(650);

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Snapshot {
    mode: String,
    applied: String,
    limit: Option<u64>,
    pub(super) follow: bool,
    revision: u64,
    fixed: u64,
    ready: bool,
    // Feature and latch numbers, not a request to change the user's setting.
    reuse: Option<(u64, u64)>,
    heartbeat: Option<u64>,
}
impl Snapshot {
    pub(super) fn values(&self, requested: &str) -> String {
        format!("{} | F10 {}", self.applied, requested)
    }
    fn recent_reuse(&self, now: SystemTime) -> Option<(u64, u64)> {
        let age = now.duration_since(SystemTime::UNIX_EPOCH).ok()?.as_secs()
            .checked_sub(self.heartbeat?)?;
        self.reuse.filter(|_| age <= 2)
    }
    pub(super) fn details(&self) -> String {
        if self.reuse.is_some() {
            return format!("Backspace: {}. Модуль ограничил генерацию до 2x после ошибки буфера.", self.mode);
        }
        let cap = self
            .limit
            .map_or(String::new(), |v| format!(", предел {v}x"));
        format!(
            "Backspace: {}{cap}. {}",
            self.mode,
            if self.follow {
                "Следует выбору F10."
            } else {
                "Enter в F10 передаёт управление игре."
            }
        )
    }
}

fn number(j: &Value, k: &str) -> Option<u64> {
    j.get(k)?.as_u64()
}
fn flag(j: &Value, k: &str) -> Option<bool> {
    j.get(k)?.as_bool()
}
fn word<'a>(j: &'a Value, k: &str) -> Option<&'a str> {
    j.get(k)?.as_str()
}
fn parse(bytes: &[u8], pid: u32, birth: u64) -> Option<Snapshot> {
    let j: Value = serde_json::from_slice(bytes).ok()?;
    // Require the exact status schema of the supplied 1.8.0 module. A PID
    // alone may be recycled between sessions.
    if number(&j, "version")? != 41
        || number(&j, "pid")? != u64::from(pid)
        || birth == 0
        || number(&j, "processBirth")? != birth
        || flag(&j, "xemfgStandalone")?
        || word(&j, "integrationMode")? != "standalone"
    {
        return None;
    }
    let follow = flag(&j, "followGame")?;
    let mode = if follow {
        "как в игре".into()
    } else {
        match word(&j, "mode")? {
            "fixed" => match number(&j, "multiplier")? {
                1 => "выкл.".into(),
                n @ 2..=6 => format!("фикс. {n}x"),
                _ => return None,
            },
            "dynamic" => "динамический".into(),
            "off" => "выкл.".into(),
            _ => return None,
        }
    };
    let is_pending = flag(&j, "pending")?
        || flag(&j, "restartRequired")?
        || !flag(&j, "applied")?
        || number(&j, "requestRevision")? != number(&j, "appliedRevision")?;
    let applied = if flag(&j, "restartRequired")? {
        "перезапуск".into()
    } else if is_pending || !flag(&j, "bridgeReady")? {
        "ожидание".into()
    } else if !flag(&j, "appliedFrameGenerationOn")? {
        "выкл.".into()
    } else {
        if word(&j, "activeFrameGeneration")? != "dlss" {
            return None;
        }
        match word(&j, "appliedMode")? {
            "dynamic" => "динамич.".into(),
            _ => word(&j, "dlssgLastAccepted")
                .filter(|v| matches!(*v, "2x" | "3x" | "4x" | "5x" | "6x"))
                .unwrap_or("нет данных")
                .into(),
        }
    };
    let revision = number(&j, "requestRevision")?;
    let fixed = number(&j, "multiplier")?;
    let ready =
        !is_pending && flag(&j, "bridgeReady")? && number(&j, "universalRouteFailure") == Some(0);
    // A clamped request can stay pending indefinitely (appliedRevision=0).
    // Only the accepted revision and an explicit feature-local reuse latch
    // distinguish this case from unsupported modes or a pending UI edit.
    // In Follow mode the saved fixed multiplier is unrelated to the host
    // request. The module can report limited=false even with an explicit
    // reuse latch and both safety caps at 2x.
    let host = match word(&j, "dlssgHostRequest") {
        Some("3x") => 3, Some("4x") => 4, Some("5x") => 5, Some("6x") => 6, _ => 0,
    };
    let from_game = follow && !is_pending && word(&j, "mode") == Some("follow")
        && flag(&j, "gameFrameGenerationOn") == Some(true) && host >= 3;
    let from_fixed = !follow && (3..=6).contains(&fixed)
        && word(&j, "mode") == Some("fixed")
        && flag(&j, "requestedMultiplierLimited") == Some(true);
    let request = if from_game { host } else { fixed };
    let reuse = if (from_fixed || from_game)
        && word(&j, "appliedMode") == Some("fixed")
        && word(&j, "activeFrameGeneration") == Some("dlss")
        && flag(&j, "bridgeReady") == Some(true)
        && flag(&j, "restartRequired") == Some(false)
        && flag(&j, "appliedFrameGenerationOn") == Some(true)
        && number(&j, "universalRouteFailure") == Some(0)
        && number(&j, "activeLastAcceptedRevision") == Some(revision)
        && number(&j, "forcedMaximumMultiplier") == Some(2)
        && number(&j, "safeMaximumMultiplier") == Some(2)
        && number(&j, "wrapperNativeMaximumMultiplier").is_some_and(|n| n >= request)
        && number(&j, "appliedMultiplier") == Some(2)
        && word(&j, "dlssgLastAccepted") == Some("2x")
    {
        // v41 can omit the present feature after leaving dynamic mode.
        // Use the feature creation counter only with a verified host clamp.
        number(&j, "amperePresentFeature")
            .or_else(|| if from_game { number(&j, "ampereCreatedFeatures") } else { None })
            .zip(number(&j, "ampereOutputReuseLatches"))
            .filter(|&(feature, latch)| feature > 0 && latch > 0)
    } else {
        None
    };
    Some(Snapshot {
        reuse,
        heartbeat: reuse.and_then(|_| number(&j, "heartbeat")),
        mode,
        applied,
        revision,
        fixed,
        ready,
        limit: number(&j, "safeMaximumMultiplier").filter(|n| (2..=6).contains(n)),
        follow,
    })
}

fn process_birth() -> Option<u64> {
    let mut created = FILETIME::default();
    let mut exited = FILETIME::default();
    let mut kernel = FILETIME::default();
    let mut user = FILETIME::default();
    // Pseudo handle for our own process; output pointers remain valid for the call.
    if unsafe {
        GetProcessTimes(
            GetCurrentProcess(),
            &mut created,
            &mut exited,
            &mut kernel,
            &mut user,
        )
    } == 0
    {
        return None;
    }
    Some(u64::from(created.dwHighDateTime) << 32 | u64::from(created.dwLowDateTime))
}
fn status_path() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    if ["RTX_MFG_STATUS_PATH", "RTX_MFG_CONFIG_PATH"]
        .iter()
        .any(|k| std::env::var_os(k).is_some_and(|p| !p.is_empty()))
    {
        return None;
    }
    Some(dir.join("MFG-Unlocker").join(STATUS))
}
fn read(path: &Path, pid: u32, birth: u64, now: SystemTime) -> Option<Snapshot> {
    let f = std::fs::File::open(path).ok()?;
    let md = f.metadata().ok()?;
    if !md.is_file()
        || md.len() > MAX_BYTES as u64
        || now.duration_since(md.modified().ok()?).ok()? > MAX_AGE
    {
        return None;
    }
    let mut b = Vec::new();
    f.take(MAX_BYTES as u64 + 1).read_to_end(&mut b).ok()?;
    (b.len() <= MAX_BYTES)
        .then(|| parse(&b, pid, birth))
        .flatten()
}

// File operations never run on an input/render thread. At most one read is
// outstanding. Outside F10 the only reads are triggered by sustained 2x
// with the external module loaded. The worker never writes the config.
struct Monitor {
    tx: mpsc::SyncSender<()>,
    snapshot: std::sync::Arc<Mutex<Option<(Instant, Snapshot)>>>,
}
fn monitor() -> Option<&'static Monitor> {
    static MON: OnceLock<Option<Monitor>> = OnceLock::new();
    MON.get_or_init(|| {
        let (tx, rx) = mpsc::sync_channel::<()>(1);
        let snapshot = std::sync::Arc::new(Mutex::new(None));
        let out = snapshot.clone();
        std::thread::Builder::new()
            .name("mfg-menu-status".into())
            .spawn(move || {
                let target = status_path().zip(process_birth());
                while rx.recv().is_ok() {
                    let snap = target.as_ref().and_then(|(p, b)| {
                        publication(p, std::process::id(), *b, SystemTime::now())
                    });
                    larp_gpu::dlssfg::report_mfg_reuse(
                        snap.as_ref().and_then(|s| s.recent_reuse(SystemTime::now())),
                    );
                    *out.lock().unwrap_or_else(|e| e.into_inner()) =
                        snap.map(|s| (Instant::now(), s));
                }
            })
            .ok()?;
        Some(Monitor { tx, snapshot })
    })
    .as_ref()
}

#[derive(Default)]
pub(super) struct View {
    next: Option<Instant>,
    next_check: Option<Instant>,
    pub(super) last: Option<Snapshot>,
    #[cfg(test)]
    pub(super) fixture: Option<PathBuf>,
}
impl View {
    pub(super) fn check_reuse(&mut self) {
        if !larp_gpu::dlssfg::mfg_at_2x() {
            return;
        }
        let now = Instant::now();
        if self.next_check.is_some_and(|t| t > now) || self.next.is_some_and(|t| t > now) {
            return;
        }
        self.next_check = Some(now + Duration::from_secs(2));
        if let Some(m) = monitor() {
            let _ = m.tx.try_send(());
        }
    }
    pub(super) fn reset(&mut self) {
        self.next = None;
        self.last = None;
    }
    pub(super) fn poll(&mut self, now: Instant, enabled: bool) -> bool {
        if !enabled {
            let changed = self.last.take().is_some();
            self.next = None;
            return changed;
        }
        #[cfg(test)]
        if let Some(p) = &self.fixture {
            let next = read(
                p,
                std::process::id(),
                process_birth().unwrap(),
                SystemTime::now(),
            );
            let changed = next != self.last;
            self.last = next;
            return changed;
        }
        if self.next.is_some_and(|n| now < n) {
            return false;
        }
        self.next = Some(now + POLL);
        let Some(m) = monitor() else { return false };
        let _ = m.tx.try_send(());
        let next = m.snapshot.try_lock().ok().and_then(|v| {
            v.as_ref()
                .filter(|(t, _)| t.elapsed() < Duration::from_secs(2))
                .map(|(_, s)| s.clone())
        });
        let changed = next != self.last;
        self.last = next;
        changed
    }
}

fn ordinary(path: &Path, file: bool) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|m| {
        m.file_attributes() & 0x400 == 0 && if file { m.is_file() } else { m.is_dir() }
    })
}
fn prepare(doc: &[u8], observed: &Snapshot) -> Option<Vec<u8>> {
    if doc.len() > 4096 {
        return None;
    }
    let j: Value = serde_json::from_slice(doc).ok()?;
    if number(&j, "version")? != 13
        || flag(&j, "followGame")?
        || number(&j, "multiplier")? != observed.fixed
    {
        return None;
    }
    let same_mode = match word(&j, "mode")? {
        "fixed" => observed.mode.starts_with("фикс.") || observed.mode == "выкл.",
        "dynamic" => observed.mode == "динамический",
        _ => false,
    };
    if !same_mode {
        return None;
    }
    // Encodes the normal "Follow game" command, not a forced FG count.
    // 2 is the v1.8 neutral sentinel in this mode, not the user's request.
    // Keep unrecognised values, whitespace, order and escaped strings byte-for-byte.
    // serde's stream offsets delimit top-level fields, not names inside nested objects.
    let mut at = 0;
    let ws = |i: &mut usize| {
        while doc.get(*i).is_some_and(|b| b.is_ascii_whitespace()) {
            *i += 1
        }
    };
    ws(&mut at);
    if doc.get(at) != Some(&b'{') {
        return None;
    }
    at += 1;
    let mut edits = Vec::new();
    let mut seen = 0u8;
    loop {
        ws(&mut at);
        if doc.get(at) == Some(&b'}') {
            break;
        }
        let mut keys = serde_json::Deserializer::from_slice(doc.get(at..)?).into_iter::<String>();
        let key = keys.next()?.ok()?;
        at += keys.byte_offset();
        ws(&mut at);
        if doc.get(at) != Some(&b':') {
            return None;
        }
        at += 1;
        ws(&mut at);
        let begin = at;
        let mut vals = serde_json::Deserializer::from_slice(doc.get(at..)?).into_iter::<Value>();
        vals.next()?.ok()?;
        at += vals.byte_offset();
        let change = match key.as_str() {
            "followGame" => Some((1u8, &b"true"[..])),
            "mode" => Some((2, &br#""follow""#[..])),
            "multiplier" => Some((4, &b"2"[..])),
            _ => None,
        };
        if let Some((id, v)) = change {
            if seen & id != 0 {
                return None;
            }
            seen |= id;
            edits.push((begin..at, v));
        }
        ws(&mut at);
        match doc.get(at)? {
            b',' => at += 1,
            b'}' => break,
            _ => return None,
        }
    }
    if seen != 7 {
        return None;
    }
    let mut out = doc.to_owned();
    for (range, replacement) in edits.into_iter().rev() {
        out.splice(range, replacement.iter().copied());
    }
    (out.len() <= 4096).then_some(out)
}

fn eligible(s: &Snapshot, n: Option<u64>) -> bool {
    s.ready
        && !s.follow
        && n.is_some_and(|n| (1..=4).contains(&n) && s.limit.is_some_and(|l| n <= l))
}
fn commit_at(path: &Path, pid: u32, birth: u64, seen: &Snapshot, requested: u64) -> Result<(), ()> {
    let dir = path.parent().ok_or(())?;
    let cfg = dir.join("RTXMFG-Universal.json");
    if !ordinary(dir, false) || !ordinary(path, true) || !ordinary(&cfg, true) {
        return Err(());
    }
    // Same staging pathname as the shipped frontend. CREATE_NEW means a
    // pending Backspace write wins; denying read/write sharing until after
    // rename keeps its CREATE_ALWAYS writer out during our transaction.
    let tmp = dir.join("RTXMFG-Universal.json.tmp");
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .share_mode(4)
        .open(&tmp)
        .map_err(|_| ())?;
    let result = (|| {
        let live = publication(path, pid, birth, SystemTime::now()).ok_or(())?;
        if live.revision != seen.revision
            || live.mode != seen.mode
            || live.follow != seen.follow
            || live.fixed != seen.fixed
            || !eligible(&live, Some(requested))
        {
            return Err(());
        }
        let mut b = Vec::new();
        std::fs::File::open(&cfg)
            .map_err(|_| ())?
            .take(4097)
            .read_to_end(&mut b)
            .map_err(|_| ())?;
        let out = prepare(&b, &live).ok_or(())?;
        file.write_all(&out)
            .and_then(|_| file.sync_all())
            .map_err(|_| ())?;
        std::fs::rename(&tmp, &cfg).map_err(|_| ())
    })();
    // While held, we alone own this staging pathname.
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    drop(file);
    result
}
pub(super) fn take_over(view: &View, seen: &Snapshot, choice: Option<&str>) -> &'static str {
    #[cfg(test)]
    let path = view.fixture.clone().or_else(status_path);
    #[cfg(not(test))]
    let path = {
        let _ = view;
        status_path()
    };
    let n = match choice {
        Some("off") => Some(1),
        Some("2x") => Some(2),
        Some("3x") => Some(3),
        Some("4x") => Some(4),
        _ => None,
    };
    if !eligible(seen, n) {
        return "Запрос F10 сохранён. Режим Backspace не изменён.";
    }
    if path.zip(process_birth()).is_some_and(|(path, birth)| {
        commit_at(&path, std::process::id(), birth, seen, n.unwrap()).is_ok()
    }) {
        "Запрос F10 сохранён. Backspace: «Как в игре», ждём подтверждения."
    } else {
        "Запрос F10 сохранён; управление Backspace не менялось. Проверь статус."
    }
}

impl Snapshot {
    pub(super) fn allowed(&self, choice: Option<&str>) -> bool {
        let n = match choice {
            Some("2x") => 2,
            Some("3x") => 3,
            Some("4x") => 4,
            _ => return true,
        };
        self.limit.is_none_or(|cap| n <= cap)
    }
    pub(super) fn applied_pick(&self) -> Option<&str> {
        match self.applied.as_str() {
            "выкл." => Some("off"),
            v @ ("2x" | "3x" | "4x") => Some(v),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::atomic::{AtomicU32, Ordering};
    static NEXT: AtomicU32 = AtomicU32::new(0);
    fn fixture() -> Value {
        // Fields from the reported 16:55 session, with synthetic identity.
        json!({"version":41,"pid":42,"processBirth":987,"activeFrameGeneration":"dlss","integrationMode":"standalone","xemfgStandalone":false,
          "requestRevision":6,"appliedRevision":6,"followGame":false,"mode":"fixed","multiplier":2,
          "bridgeReady":true,"universalRouteFailure":0,"pending":false,"restartRequired":false,
          "applied":true,"appliedFrameGenerationOn":true,"appliedMode":"fixed","appliedMultiplier":2,
          "dlssgHostRequest":"4x","dlssgLastAccepted":"2x","safeMaximumMultiplier":2})
    }
    fn snap(v: &Value) -> Option<Snapshot> {
        parse(&serde_json::to_vec(v).unwrap(), 42, 987)
    }
    #[test]
    fn pending_fixed_three_reuse_requires_a_fresh_accepted_latch() {
        let mut v = fixture();
        for (k, value) in json!({
            "multiplier":3,"dlssgHostRequest":"2x","pending":true,"applied":false,
            "appliedRevision":0,"activeLastAcceptedRevision":6,"amperePresentFeature":1,
            "ampereOutputReuseLatches":1,"forcedMaximumMultiplier":2,
            "requestedMultiplierLimited":true,"wrapperNativeMaximumMultiplier":6,"heartbeat":100
        }).as_object().unwrap() {
            v[k] = value.clone();
        }
        let now = SystemTime::UNIX_EPOCH + Duration::from_secs(101);
        let sample = snap(&v).unwrap();
        assert_eq!(sample.recent_reuse(now), Some((1, 1)));
        assert!(!sample.ready);
        assert!(sample.details().contains("2x"));
        assert_eq!(sample.recent_reuse(now + Duration::from_secs(2)), None);
        for (k, value) in json!({
            "multiplier":2,"mode":"dynamic","followGame":true,"activeLastAcceptedRevision":5,
            "bridgeReady":false,"restartRequired":true,"ampereOutputReuseLatches":0,
            "amperePresentFeature":0,"forcedMaximumMultiplier":0,"requestedMultiplierLimited":false,
            "wrapperNativeMaximumMultiplier":2,"appliedFrameGenerationOn":false,
            "activeFrameGeneration":"xess","heartbeat":102,"processBirth":988
        }).as_object().unwrap() {
            let mut other = v.clone();
            other[k] = value.clone();
            assert_eq!(snap(&other).and_then(|s| s.recent_reuse(now)), None, "{k}");
        }
    }
    #[test]
    fn follow_reuse_requires_confirmed_host_clamp() {
        let mut v = fixture();
        for (k, value) in json!({
            "mode":"follow","followGame":true,"gameFrameGenerationOn":true,
            "dlssgHostRequest":"3x","activeLastAcceptedRevision":6,
            "ampereCreatedFeatures":2,"ampereOutputReuseLatches":2,
            "forcedMaximumMultiplier":2,"wrapperNativeMaximumMultiplier":6,
            "safeMaximumMultiplier":2,"requestedMultiplierLimited":false,"heartbeat":100
        }).as_object().unwrap() { v[k] = value.clone(); }
        assert_eq!(snap(&v).unwrap().reuse, Some((2,2)));
        for (key, value) in json!({
            "mode":"dynamic","followGame":false,"gameFrameGenerationOn":false,
            "dlssgHostRequest":"2x","pending":true,"activeLastAcceptedRevision":5,
            "ampereOutputReuseLatches":0,"forcedMaximumMultiplier":0,"safeMaximumMultiplier":6
        }).as_object().unwrap() {
            let mut other = v.clone();
            other[key] = value.clone();
            assert!(snap(&other).is_none_or(|s| s.reuse.is_none()), "{key}");
        }
    }

    #[test]
    fn fixed_override_shows_module_and_request_separately() {
        let s = snap(&fixture()).unwrap();
        assert_eq!(s.values("4x"), "2x | F10 4x");
        assert!(s.details().contains("фикс. 2x"));
        assert!(s.details().contains("предел 2x"));
        assert_eq!(s.applied_pick(), Some("2x"));
        assert!(!s.allowed(Some("4x")));
    }
    #[test]
    fn dynamic_off_follow_pending_and_restart_are_not_fake_fixed_counts() {
        let mut v = fixture();
        v["mode"] = "dynamic".into();
        v["appliedMode"] = "dynamic".into();
        assert_eq!(snap(&v).unwrap().applied_pick(), None);
        assert_eq!(snap(&v).unwrap().applied, "динамич.");
        v["followGame"] = true.into();
        assert!(snap(&v).unwrap().follow);
        v["pending"] = true.into();
        assert_eq!(snap(&v).unwrap().applied, "ожидание");
        v["restartRequired"] = true.into();
        assert_eq!(snap(&v).unwrap().applied, "перезапуск");
        let mut v = fixture();
        v["multiplier"] = 1.into();
        v["appliedFrameGenerationOn"] = false.into();
        let s = snap(&v).unwrap();
        assert_eq!(s.mode, "выкл.");
        assert_eq!(s.applied_pick(), Some("off"));
    }
    #[test]
    fn other_process_other_backend_corruption_dont_override() {
        let v = fixture();
        let b = serde_json::to_vec(&v).unwrap();
        assert!(
            parse(&b, 43, 987).is_none()
                && parse(&b, 42, 988).is_none()
                && parse(&b[..16], 42, 987).is_none()
        );
        for (k, value) in [
            ("version", 40.into()),
            ("xemfgStandalone", true.into()),
            ("activeFrameGeneration", "xess".into()),
            ("integrationMode", "optiscaler".into()),
        ] {
            let mut j = v.clone();
            j[k] = value;
            assert!(snap(&j).is_none(), "field {k}");
        }
    }
    fn case_files<T>(work: impl FnOnce(&Path, &Path, &Snapshot) -> T) -> T {
        let dir = std::env::temp_dir().join(format!(
            "UltraMenuSync-tests-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir(&dir).unwrap();
        let path = dir.join(STATUS);
        let cfg = dir.join("RTXMFG-Universal.json");
        std::fs::write(&path, serde_json::to_vec(&fixture()).unwrap()).unwrap();
        std::fs::write(&cfg,br#"{"version":13,"followGame":false,"mode":"fixed","multiplier":2,"vsyncMode":1,"dlssgPreset":3,"privateFuture":{"values":[true,3]}}"#).unwrap();
        let got = work(&path, &cfg, &snap(&fixture()).unwrap());
        std::fs::remove_dir_all(&dir).unwrap();
        got
    }
    #[test]
    fn explicit_supported_commit_transfers_only_owner_and_preserves_every_other_field() {
        case_files(|path, cfg, s| {
            let before: Value = serde_json::from_slice(&std::fs::read(cfg).unwrap()).unwrap();
            assert!(commit_at(path, 42, 987, s, 2).is_ok());
            let after: Value = serde_json::from_slice(&std::fs::read(cfg).unwrap()).unwrap();
            let mut expected = before;
            expected["followGame"] = true.into();
            expected["mode"] = "follow".into();
            assert_eq!(after, expected);
        });
    }
    #[test]
    fn unsupported_stale_wrong_process_and_concurrent_backspace_leave_both_files_alone() {
        case_files(|path, cfg, s| {
            let before = std::fs::read(cfg).unwrap();
            assert!(commit_at(path, 42, 987, s, 4).is_err());
            assert!(commit_at(path, 33, 987, s, 2).is_err());
            assert!(read(path, 42, 987, SystemTime::now() + Duration::from_secs(60)).is_none());
            let tmp = cfg.with_file_name("RTXMFG-Universal.json.tmp");
            std::fs::write(&tmp, b"belongs-to-backspace").unwrap();
            assert!(commit_at(path, 42, 987, s, 2).is_err());
            assert_eq!(std::fs::read(&tmp).unwrap(), b"belongs-to-backspace");
            std::fs::remove_file(tmp).unwrap();
            let mut v = fixture();
            v["requestRevision"] = 7.into();
            std::fs::write(path, serde_json::to_vec(&v).unwrap()).unwrap();
            assert!(commit_at(path, 42, 987, s, 2).is_err());
            assert_eq!(before, std::fs::read(cfg).unwrap());
        });
    }
    #[test]
    fn separately_changed_config_rejected_without_overwrite() {
        case_files(|path, cfg, s| {
            for b in [
                &br#"{"version":13,"followGame":false,"mode":"dynamic","multiplier":2}"#[..],
                &br#"{"version":99,"followGame":false,"mode":"fixed","multiplier":2}"#[..],
                &b"{partial"[..],
            ] {
                std::fs::write(cfg, b).unwrap();
                assert!(commit_at(path, 42, 987, s, 2).is_err());
                assert_eq!(b, std::fs::read(cfg).unwrap());
            }
        })
    }
}

#[cfg(test)]
pub(super) fn test_birth() -> u64 {
    process_birth().unwrap()
}

fn stream_name(path: &Path, pid: u32, birth: u64) -> String {
    use std::os::windows::ffi::OsStrExt;
    // v1.8.0's diagnostic_paths::PathHash. This is only a local IPC object name.
    let mut tag = 14695981039346656037u64;
    for u in path.as_os_str().encode_wide() {
        let c = match u {
            47 => 92,
            65..=90 => u + 32,
            _ => u,
        };
        tag = (tag ^ u64::from(c)).wrapping_mul(1099511628211);
    }
    format!("Local\\RTXMFG-Status-{pid}-{birth:016X}-{tag:016X}")
}
fn memory_bytes(path: &Path, pid: u32, birth: u64) -> Option<Vec<u8>> {
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0};
    use windows_sys::Win32::System::Memory::{
        FILE_MAP_READ, MapViewOfFile, OpenFileMappingW, UnmapViewOfFile,
    };
    use windows_sys::Win32::System::Threading::{
        MUTEX_MODIFY_STATE, OpenMutexW, ReleaseMutex, SYNCHRONIZATION_SYNCHRONIZE,
        WaitForSingleObject,
    };
    if pid != std::process::id() {
        return None;
    }
    struct Handle(HANDLE);
    impl Drop for Handle {
        fn drop(&mut self) {
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
    struct Held(HANDLE);
    impl Drop for Held {
        fn drop(&mut self) {
            unsafe {
                ReleaseMutex(self.0);
            }
        }
    }
    const HEADER: usize = 20;
    let name = stream_name(path, pid, birth);
    let lock_w: Vec<u16> = format!("{name}-Lock\0").encode_utf16().collect();
    let map_w: Vec<u16> = format!("{name}\0").encode_utf16().collect();
    // Open only the documented telemetry channel of this process (read only).
    // No target process is opened; a busy producer is never waited on.
    unsafe {
        let mutex = OpenMutexW(
            SYNCHRONIZATION_SYNCHRONIZE | MUTEX_MODIFY_STATE,
            0,
            lock_w.as_ptr(),
        );
        if mutex.is_null() {
            return None;
        }
        let mutex = Handle(mutex);
        let wait = WaitForSingleObject(mutex.0, 0);
        if wait != WAIT_OBJECT_0 && wait != WAIT_ABANDONED {
            return None;
        }
        let _held = Held(mutex.0);
        let mapping = OpenFileMappingW(FILE_MAP_READ, 0, map_w.as_ptr());
        if mapping.is_null() {
            return None;
        }
        let mapping = Handle(mapping);
        let view = MapViewOfFile(mapping.0, FILE_MAP_READ, 0, 0, HEADER + MAX_BYTES);
        if view.Value.is_null() {
            return None;
        }
        let got = {
            let bytes = std::slice::from_raw_parts(view.Value.cast::<u8>(), HEADER + MAX_BYTES);
            let u32_at = |n: usize| u32::from_le_bytes(bytes[n..n + 4].try_into().unwrap());
            let used = u32_at(16) as usize;
            if u32_at(0) == 0x5354464d
                && u32_at(4) == pid
                && u64::from_le_bytes(bytes[8..16].try_into().unwrap()) == birth
                && (1..=MAX_BYTES).contains(&used)
            {
                Some(bytes[HEADER..HEADER + used].to_vec())
            } else {
                None
            }
        };
        UnmapViewOfFile(view);
        got
    }
}
fn publication(path: &Path, pid: u32, birth: u64, now: SystemTime) -> Option<Snapshot> {
    if let Some(b) = memory_bytes(path, pid, birth) {
        let j: Value = serde_json::from_slice(&b).ok()?;
        let epoch = now.duration_since(SystemTime::UNIX_EPOCH).ok()?.as_secs();
        let age = epoch.checked_sub(number(&j, "heartbeat")?)?;
        if age <= 5 {
            return parse(&b, pid, birth);
        }
    }
    read(path, pid, birth, now)
}

#[cfg(test)]
#[test]
fn same_process_memory_publication_precedes_older_disk() {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Memory::{
        CreateFileMappingW, FILE_MAP_WRITE, MapViewOfFile, PAGE_READWRITE, UnmapViewOfFile,
    };
    use windows_sys::Win32::System::Threading::CreateMutexW;
    let pid = std::process::id();
    let birth = process_birth().unwrap();
    let path = std::env::temp_dir().join(format!("UltraMenuSync-memory-{pid}.json"));
    let name = stream_name(&path, pid, birth);
    let mw: Vec<_> = format!("{name}\0").encode_utf16().collect();
    let lw: Vec<_> = format!("{name}-Lock\0").encode_utf16().collect();
    let now = SystemTime::now();
    let mut v = serde_json::json!({"version":41,"pid":pid,"processBirth":birth,"heartbeat":now.duration_since(SystemTime::UNIX_EPOCH).unwrap().as_secs(),
        "xemfgStandalone":false,"integrationMode":"standalone","mode":"fixed","multiplier":2,"followGame":false,
        "requestRevision":6,"appliedRevision":6,"pending":false,"restartRequired":false,"applied":true,"appliedMode":"fixed",
        "appliedFrameGenerationOn":true,"activeFrameGeneration":"dlss","bridgeReady":true,"safeMaximumMultiplier":2,
        "universalRouteFailure":0,"dlssgLastAccepted":"2x"});
    std::fs::write(&path, serde_json::to_vec(&v).unwrap()).unwrap();
    v["followGame"] = true.into();
    let payload = serde_json::to_vec(&v).unwrap();
    // Simulated producer, using its public telemetry record and our own PID.
    let result = unsafe {
        let gate = CreateMutexW(std::ptr::null(), 0, lw.as_ptr());
        let h = CreateFileMappingW(
            INVALID_HANDLE_VALUE,
            std::ptr::null(),
            PAGE_READWRITE,
            0,
            (MAX_BYTES + 20) as u32,
            mw.as_ptr(),
        );
        assert!(!gate.is_null() && !h.is_null());
        let view = MapViewOfFile(h, FILE_MAP_WRITE, 0, 0, MAX_BYTES + 20);
        assert!(!view.Value.is_null());
        let bytes = std::slice::from_raw_parts_mut(view.Value.cast::<u8>(), MAX_BYTES + 20);
        for (off, a) in [(0, 0x5354464du32), (4, pid), (16, payload.len() as u32)] {
            bytes[off..off + 4].copy_from_slice(&a.to_le_bytes());
        }
        bytes[8..16].copy_from_slice(&birth.to_le_bytes());
        bytes[20..20 + payload.len()].copy_from_slice(&payload);
        let got = publication(&path, pid, birth, now);
        UnmapViewOfFile(view);
        CloseHandle(h);
        CloseHandle(gate);
        got
    };
    assert!(result.unwrap().follow);
    assert!(
        !publication(&path, pid, birth, SystemTime::now())
            .unwrap()
            .follow
    );
    std::fs::remove_file(path).unwrap();
}

#[cfg(test)]
#[test]
fn config_handoff_preserves_opaque_bytes_and_rejects_duplicate_control_keys() {
    let source=br#"{  "opaque":{"mode":"fixed", "precise":1.230000000000001e-10},"mode" : "fixed", "multiplier" : 2,"version":13,"followGame":false }"#;
    let s = Snapshot {
        mode: "фикс. 2x".into(),
        applied: "2x".into(),
        limit: Some(2),
        follow: false,
        revision: 6,
        reuse: None,
        heartbeat: None,
        fixed: 2,
        ready: true,
    };
    let expected=br#"{  "opaque":{"mode":"fixed", "precise":1.230000000000001e-10},"mode" : "follow", "multiplier" : 2,"version":13,"followGame":true }"#;
    assert_eq!(prepare(source, &s).unwrap(), expected);
    assert!(prepare(br#"{"version":13,"followGame":false,"followGame":false,"mode":"fixed","multiplier":2}"#,&s).is_none());
}
