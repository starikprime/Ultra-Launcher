//! Recover graphics PSOs passed over under RAM pressure. No file I/O in draws.
use super::*;
use std::sync::{Weak, mpsc::{sync_channel, SyncSender, Receiver}};
use std::path::PathBuf;
use super::ultra_policy::{self as policy, Scores};

enum Event {
    Deferred(Weak<Pending>),
    Stall(String, u64),
}
static EVENTS: OnceLock<SyncSender<Event>> = OnceLock::new();
static HOT: OnceLock<Scores> = OnceLock::new();
const LIMIT: usize = 32768;

fn path() -> Option<PathBuf> {
    Some(super::super::blobs::dir()?.join("ultra-priority-v1.txt"))
}

pub(super) fn init() {
    let history = HOT.get_or_init(|| {
        let saved = path().map(|p| {
            // Preserve priorities learned by earlier versions without modifying their files.
            if p.exists() { p } else { p.with_file_name("starik-priority-v1.txt") }
        }).filter(|p| p.metadata().is_ok_and(|m| m.len() <= 128*1024))
            .and_then(|p| std::fs::read_to_string(p).ok()).unwrap_or_default();
        policy::parse(&saved)
    });
    EVENTS.get_or_init(|| {
        let (tx,rx) = sync_channel(8192);
        let mut scores = history.clone();
        // Fade old trouble spots as new sessions teach us different routes.
        scores.retain(|_, ms| { *ms = (*ms / 4) * 3; *ms > 0 });
        if let Err(error) = std::thread::Builder::new().name("ultra-preload".into())
            .spawn(move || recover(rx,scores)) {
            tracing::warn!(%error, "Ultra: pipeline recovery unavailable");
        }
        tracing::info!(priority_keys=history.len(), "Ultra: adaptive pipeline preload");
        tx
    });
}

pub(super) fn prioritize(records: &mut [Arc<Pending>]) {
    if let Some(scores) = HOT.get().filter(|s| !s.is_empty()) {
        // Stable ordering for the ordinary replay records.
        records.sort_by_cached_key(|r| std::cmp::Reverse(scores.get(r.key()).copied().unwrap_or(0)));
    }
}

pub(super) fn stall(p: &Pending, ms: u64) {
    if !p.computes() && let Some(sender) = EVENTS.get() {
        let _ = sender.try_send(Event::Stall(p.key().to_owned(), ms));
    }
}

pub(super) fn deferred(p: &Arc<Pending>) {
    if p.warmed.load(Ordering::Relaxed) && eligible(p.preload_tier())
        && p.made.get().is_none() && p.asked.load(Ordering::Relaxed) == u64::MAX
        && let Some(sender) = EVENTS.get() {
        let _ = sender.try_send(Event::Deferred(Arc::downgrade(p)));
    }
}

#[cfg(windows)]
fn cpu_times() -> Option<(u64,u64)> {
    // FILETIME is two little-endian DWORDs. Kernel time includes idle time.
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetSystemTimes(idle: *mut u64, kernel: *mut u64, user: *mut u64) -> i32;
    }
    let (mut idle,mut kernel,mut user) = (0,0,0);
    // SAFETY: Three distinct aligned 8-byte output buffers, Windows x64.
    if unsafe { GetSystemTimes(&mut idle,&mut kernel,&mut user) } == 0 { return None; }
    Some((idle,kernel.saturating_add(user)))
}
#[cfg(not(windows))]
fn cpu_times() -> Option<(u64,u64)> { None }

// A normal replay cannot requeue a warmed PSO. Under the scheduler lock
// make one exception for a released, unclaimed prior draw. Queue::push
// remains the only publisher, with normal demand promotion and accounting.
fn eligible(tier: u8) -> bool {
    matches!(tier,TIER_DRAWN | TIER_NO_DEPTH_SHADOW | TIER_NO_DEPTH_OTHER)
        && preload_floor_for(preload_no_depth_mode(),tier).is_some()
}

fn restore(queue: &mut Queue, p: &Arc<Pending>) -> bool {
    if p.queue_state.load(Ordering::Relaxed) != NOT_QUEUED
        || p.asked.load(Ordering::Relaxed) != u64::MAX || p.made.get().is_some()
        || !eligible(p.preload_tier()) || !p.warmed.swap(false,Ordering::Relaxed) {
        return false;
    }
    if queue.push(p,QUEUED) != Some(true) {
        p.warmed.store(true,Ordering::Relaxed);
        return false;
    }
    true
}

fn retry(p: &Arc<Pending>) -> bool {
    let mut queue = QUEUE.lock().unwrap_or_else(|e| e.into_inner());
    if WAITING.load(Ordering::Relaxed) != 0 || bulk_building() || !restore(&mut queue,p) {
        return false;
    }
    PEAK.fetch_max(WAITING.fetch_add(1,Ordering::Relaxed)+1,Ordering::Relaxed);
    Work::Any.signal().notify_one();
    true
}

fn recover(rx: Receiver<Event>, mut scores: Scores) {
    let mut hot = VecDeque::new();
    let mut normal = VecDeque::new();
    let mut unseen = VecDeque::new();
    let mut previous = cpu_times();
    let mut saved = Instant::now();
    let mut dirty = false;
    let mut admitted = 0u64;
    let mut healthy = 0u32;
    let mut status = Instant::now();
    loop {
        std::thread::sleep(Duration::from_millis(100));
        for event in rx.try_iter().take(8192) {
            match event {
                Event::Stall(key,ms) => {
                    if scores.len() < 2 * policy::MAX_KEYS || scores.contains_key(&key) {
                        policy::record(&mut scores,&key,ms);
                        dirty = true;
                    }
                }
                Event::Deferred(weak) => {
                    let Some(p) = weak.upgrade() else {continue};
                    if p.preload_tier() != TIER_DRAWN {
                        if unseen.len() < LIMIT { unseen.push_back(weak); }
                    } else if HOT.get().is_some_and(|s| s.contains_key(p.key())) {
                        if hot.len() < policy::MAX_KEYS { hot.push_back(weak); }
                    } else if normal.len() < LIMIT {
                        normal.push_back(weak);
                    }
                }
            }
        }
        if dirty && saved.elapsed() >= Duration::from_secs(2) {
            saved = Instant::now();
            if let Some(file) = path() {
                let tmp = file.with_extension(format!("{}.tmp",std::process::id()));
                let result = std::fs::write(&tmp,policy::encode(&scores))
                    .and_then(|_| std::fs::rename(&tmp,&file));
                if let Err(error) = result {
                    tracing::warn!(%error,"Ultra: could not persist pipeline priorities");
                }
            }
            dirty = false;
        }
        let current = cpu_times();
        let cpu = previous.zip(current).and_then(|(a,b)| policy::load(a,b));
        previous = current;
        let additional = hot.is_empty() && normal.is_empty();
        if additional && unseen.is_empty() {healthy = 0; continue;}
        let tier = if additional {TIER_NO_DEPTH_SHADOW} else {TIER_DRAWN};
        let Some(floor) = preload_floor_for(preload_no_depth_mode(),tier) else { continue };
        let memory = avail_memory_headroom();
        let active_jobs = waiting();
        let busy = bulk_building() || LISTING.load(Ordering::Acquire) || active_jobs != 0;
        let reason = policy::defer_reason(memory, cpu, busy, floor);
        if status.elapsed() >= Duration::from_secs(15) {
            tracing::info!(
                admitted,
                optional_backlog = hot.len() + normal.len() + unseen.len(),
                priority_backlog = hot.len(),
                previously_drawn_backlog = hot.len() + normal.len(),
                unseen_backlog = unseen.len(),
                active_jobs,
                draw_dispatch_waiters = IN_WAIT.load(Ordering::Relaxed),
                ?cpu,
                available_mb = ?memory.map(|(a,b)| a.min(b) >> 20),
                reason = reason.unwrap_or("resources_available"),
                "Ultra: optional pipeline preloads (backlog is not active compilation)"
            );
            status = Instant::now();
        }
        if reason.is_some() { healthy = 0; continue;}
        healthy = healthy.saturating_add(1);
        if healthy < 3 {continue;}
        // Defer only speculative, never-drawn records. Do not pop or reorder
        // them. Recheck on the next existing recovery pass without sleeping
        // on the title thread or touching the requested PSO queue.
        if crate::frame_load::defer_unseen(additional) { continue; }
        // One job at a time, never submit a burst after a pause.
        for _ in 0..64 {
            let item = if additional {unseen.pop_front()} else {hot.pop_front().or_else(||normal.pop_front())};
            let Some(weak) = item else {break};
            let Some(p) = weak.upgrade() else {continue};
            if retry(&p) {
                admitted += 1;
                if admitted == 1 || admitted % 128 == 0 {
                    tracing::info!(admitted, remaining=hot.len()+normal.len()+unseen.len(),"Ultra: resumed pipeline preload");
                }
                break;
            }
            if waiting()!=0 || bulk_building() {
                if additional {unseen.push_front(weak)} else {normal.push_front(weak)}
                break;
            }
        }
    }
}

pub(super) fn has_history() -> bool {
    HOT.get().is_some_and(|s| !s.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn released_pipeline_is_queued_once_and_a_draw_can_promote_it() {
        let p = Arc::new(Pending::new(Vec::new(),None));
        let mut q = Queue::new();
        p.mark_preload_drawn();
        assert!(!restore(&mut q,&p));
        p.warmed.store(true,Ordering::Relaxed);
        assert!(restore(&mut q,&p));
        assert!(!restore(&mut q,&p));
        assert_eq!(q.push(&p, REQUESTED),Some(false));
        assert!(Arc::ptr_eq(&q.pop(0).unwrap(),&p));
        assert!(q.pop(0).is_none());
    }
    #[test]
    fn requested_and_completed_pipelines_never_replay() {
        for claimed in [true,false] {
            let p = Arc::new(Pending::new(Vec::new(),None));
            p.mark_preload_drawn();
            p.warmed.store(true,Ordering::Relaxed);
            if claimed { p.asked.store(1,Ordering::Relaxed); } else { assert!(p.made.set(None).is_ok()); }
            assert!(!restore(&mut Queue::new(),&p));
        }
    }
}
