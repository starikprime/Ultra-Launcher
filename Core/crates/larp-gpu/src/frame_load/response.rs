//! CPU-side timing, not a display latency estimate. One changed pad sample
//! (including mapped keyboard/mouse) per sequence. The next host present
//! need not contain this input: rendering and simulation may overlap.
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

const CAP: usize = 2048;
static ENABLED: AtomicBool = AtomicBool::new(false);
static SKIPPED: AtomicU64 = AtomicU64::new(0);
static LAST_READ: AtomicU64 = AtomicU64::new(0);
static STATE: LazyLock<Mutex<State>> = LazyLock::new(|| Mutex::new(State::default()));

pub(super) fn configure() {
    let enabled = std::env::var("LARP_RESPONSE_STATS").as_deref() != Ok("0");
    if enabled {
        LazyLock::force(&STATE);
    }
    ENABLED.store(enabled, Relaxed);
}

pub(super) fn enabled() -> bool {
    ENABLED.load(Relaxed)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Mode(&'static str, u32);

fn mode() -> Mode {
    if let Some(each) = crate::xefg::shown_each() {
        return Mode("XeSS", each);
    }
    match (crate::dlssfg::running(), crate::dlssfg::generated_each()) {
        (Some(g), n @ 1..) => Mode(g.name(), n.saturating_add(1)),
        (None, 0) => Mode("off", 1),
        _ => Mode("transition", 0),
    }
}

struct Series {
    values: Vec<u32>,
    peak: u32,
    total: usize,
}

impl Default for Series {
    fn default() -> Self {
        Self { values: Vec::with_capacity(CAP), peak: 0, total: 0 }
    }
}

impl Series {
    fn add(&mut self, us: u64) {
        let v = us.min(u64::from(u32::MAX)) as u32;
        self.total += 1;
        self.peak = self.peak.max(v);
        if self.values.len() < CAP {
            self.values.push(v);
        }
    }

    fn summary(&mut self) -> (usize, u32, u32, u32) {
        self.values.sort_unstable();
        let n = self.values.len();
        if n == 0 { return (0, 0, 0, 0); }
        (self.total, self.values[(n - 1) / 2], self.values[(n * 95).div_ceil(100) - 1], self.peak)
    }
}

#[derive(Default)]
struct Window {
    mode: Option<Mode>,
    mixed: bool,
    ticks: Series,
    pickup: Series,
    next: Series,
    presented: usize,
    observed: u64,
    observations: u64,
    observed_min: u32,
    observed_max: u32,
    superseded: usize,
}

#[derive(Default)]
struct State {
    window: Window,
    pending: Option<(Mode, Instant)>,
}

impl State {
    fn note(&mut self, current: Mode) {
        if *self.window.mode.get_or_insert(current) != current || current.1 == 0 {
            self.window.mixed = true;
        }
    }

    fn read(&mut self, current: Mode, at: Instant, age: u64) {
        self.note(current);
        self.window.pickup.add(age);
        if self.pending.replace((current, at)).is_some() {
            self.window.superseded += 1;
        }
    }

    fn present(&mut self, current: Mode, at: Instant, observed: Option<u32>) {
        self.note(current);
        self.window.presented += 1;
        if let Some(shown) = observed.filter(|&n| n > 0) {
            let w = &mut self.window;
            w.observed_min = if w.observations == 0 { shown } else { w.observed_min.min(shown) };
            w.observed_max = w.observed_max.max(shown);
            self.window.observed += u64::from(shown);
            self.window.observations += 1;
        }
        if let Some((previous, read)) = self.pending {
            if current != previous {
                self.window.mixed = true;
                self.pending = None;
            } else if let Some(elapsed) = at.checked_duration_since(read) {
                self.window.next.add(elapsed.as_micros() as u64);
                self.pending = None;
            }
        }
    }
}

// Never stall the poll, title or present threads for diagnostics. All storage
// is reserved before the first read. Sorting and logging run outside the lock.
fn record(f: impl FnOnce(&mut State)) {
    if let Ok(mut s) = STATE.try_lock() {
        f(&mut s);
    } else {
        SKIPPED.fetch_add(1, Relaxed);
    }
}

/// A successful current reading of the mapped pad. Sequence 1 establishes
/// the initial state; an idle reread must not grow into a fake latency spike.
pub fn input_read(sequence: u64, age_us: u64) {
    if !enabled() || sequence <= 1 || LAST_READ.swap(sequence, Relaxed) == sequence {
        return;
    }
    let at = Instant::now();
    record(|s| s.read(mode(), at, age_us));
}

pub(super) fn simulated(elapsed: Duration) {
    record(|s| {
        s.note(mode());
        s.window.ticks.add(elapsed.as_micros() as u64);
    });
}

pub(crate) fn presented() {
    if !enabled() { return; }
    let at = Instant::now();
    let current = mode();
    let observed = match current {
        Mode("DLSS", _) => crate::dlssfg::observed_each(),
        Mode("XeSS", n) => Some(n),
        Mode("off", _) => Some(1),
        _ => None,
    };
    record(|s| s.present(current, at, observed));
}

/// Called by the existing periodic input report, also in release builds.
pub fn report() {
    let ngx_errors = crate::streamline::take_dlssg_errors();
    if ngx_errors > 1 {
        tracing::warn!(ngx_errors, "DLSS-G: repeated NGX evaluate failures (0xbad00001, including first)");
    }
    if !enabled() { return; }
    let fresh = Window::default();
    let mut w = {
        let mut s = STATE.lock().unwrap_or_else(|e| e.into_inner());
        std::mem::replace(&mut s.window, fresh)
    };
    let skipped = SKIPPED.swap(0, Relaxed);
    let Some(Mode(fg, target_x)) = w.mode else { return };
    let (ticks, tick_p50_us, tick_p95_us, tick_max_us) = w.ticks.summary();
    let (reads, read_p50_us, read_p95_us, read_max_us) = w.pickup.summary();
    let (pairs, next_p50_us, next_p95_us, next_max_us) = w.next.summary();
    tracing::info!(
        fg, target_x, mixed = w.mixed, ngx_errors, presents = w.presented,
        history_resets = super::RESET_COUNT.swap(0, Relaxed),
        preload_deferrals = super::DEFERRED.swap(0, Relaxed),
        observed_total = w.observed, observed_samples = w.observations,
        observed_min = w.observed_min, observed_max = w.observed_max,
        ticks, tick_p50_us, tick_p95_us, tick_max_us,
        reads, read_p50_us, read_p95_us, read_max_us,
        pairs, next_p50_us, next_p95_us, next_max_us,
        superseded = w.superseded, skipped, capped = ticks.max(reads).max(pairs) > CAP,
        "input: CPU timing"
    );
}

#[cfg(test)]
mod tests {
    use super::*;
    const ON: Mode = Mode("DLSS", 2);
    const OFF: Mode = Mode("off", 1);

    #[test]
    fn latest_read_only_once_and_no_pair_across_modes() {
        let mut s = State::default();
        let t = Instant::now();
        s.read(ON, t, 99);
        s.read(ON, t + Duration::from_millis(2), 3);
        s.present(ON, t + Duration::from_millis(5), Some(2));
        s.present(ON, t + Duration::from_millis(9), None);
        assert_eq!(s.window.next.summary(), (1, 3000, 3000, 3000));
        assert_eq!(s.window.pickup.summary(), (2, 3, 99, 99));
        assert_eq!((s.window.superseded, s.window.observed, s.window.observations), (1, 2, 1));
        s.read(ON, t, 10);
        s.present(OFF, t, Some(1));
        assert!(s.window.mixed && s.pending.is_none());
        assert_eq!(s.window.next.total, 1);
    }

    #[test]
    fn pending_survives_report_and_out_of_order_callback() {
        let mut s = State::default();
        let t = Instant::now();
        s.read(OFF, t + Duration::from_millis(1), 35);
        s.window = Window::default();
        s.present(OFF, t, None);
        assert_eq!(s.window.next.total, 0);
        s.present(OFF, t + Duration::from_millis(6), Some(1));
        assert_eq!(s.window.next.summary(), (1, 5000, 5000, 5000));
    }

    #[test]
    fn configured_multiplier_does_not_replace_runtime_observations() {
        let mut s = State::default();
        for shown in [Some(3), None, Some(6), Some(0), Some(3)] {
            s.present(ON, Instant::now(), shown);
        }
        assert_eq!(s.window.mode, Some(ON));
        assert_eq!((s.window.observed_min, s.window.observed_max), (3, 6));
        assert_eq!((s.window.observations, s.window.observed), (3, 12));
    }

    #[test]
    fn bounded_samples_preserve_peak_and_count() {
        let mut s = Series::default();
        for n in 1..=100 { s.add(n); }
        assert_eq!(s.summary(), (100, 50, 95, 100));
        for _ in 0..CAP { s.add(5); }
        s.add(9_000_000);
        assert_eq!(s.values.len(), CAP);
        assert_eq!(s.summary().3, 9_000_000);
        assert_eq!(s.total, CAP + 101);
    }
}
