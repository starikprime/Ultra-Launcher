//! Shared CPU budget during the title's simulation. Only optional texture
//! helpers compete for these slots. Never wait for one on a title thread.
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::time::Instant;

mod response;
pub use response::{input_read, report};
pub(crate) use response::presented;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Budget {
    idle: usize,
    tick: usize,
}

fn budget(logical: usize, physical: usize, manual: Option<usize>) -> Budget {
    if let Some(n) = manual {
        return Budget { idle: n.min(3), tick: n.min(3) };
    }
    // Without topology assume SMT. Exclude CPUs outside the frame mask.
    let cores = if physical == 0 { logical.div_ceil(2) } else { physical.min(logical) };
    match cores {
        0..=1 => Budget { idle: 0, tick: 0 },
        2 => Budget { idle: 1, tick: 0 },
        3..=4 => Budget { idle: 2, tick: 1 },
        5..=6 => Budget { idle: 3, tick: 2 },
        _ => Budget { idle: 3, tick: 3 },
    }
}

static BUDGET: OnceLock<Budget> = OnceLock::new();
static SIMULATING: AtomicUsize = AtomicUsize::new(0);

/// Called once, before the title and the texture queues start.
pub fn configure(logical: usize, physical: usize, background: usize) {
    let manual = std::env::var("LARP_TEXTURE_HELPERS").ok()
        .and_then(|s| s.trim().parse::<usize>().ok());
    let plan = BUDGET.get_or_init(|| budget(logical, physical, manual));
    response::configure();
    larp_formats::texture::set_helper_limit(helper_limit);
    tracing::info!(
        logical, physical, background, helpers = plan.idle, during_tick = plan.tick,
        automatic = manual.is_none(), "frame load: shared texture helper budget"
    );
}

// Bound optional work after a CPU-heavy submission. Use a short frame
// deadline, not a blocking wait. Manual budgets and larger hosts opt out.
static BUSY_UNTIL: AtomicU64 = AtomicU64::new(0);

fn pressure_frames(plan: Budget, dt_us: u64, lists_us: u64, pipelines_us: u64) -> u64 {
    if plan.tick >= plan.idle || dt_us < 65_000 || lists_us.max(pipelines_us) < 30_000 {
        return 0;
    }
    if dt_us >= 100_000 { 4 } else { 2 }
}

pub(crate) fn submitted(dt_us: u64, lists_us: u64, pipelines_us: u64) {
    let Some(&plan) = BUDGET.get() else { return };
    let frames = pressure_frames(plan, dt_us, lists_us, pipelines_us);
    if frames > 0 {
        BUSY_UNTIL.store(crate::queue::presented().saturating_add(frames), Relaxed);
    }
}

fn recent_stall() -> bool {
    crate::queue::presented() < BUSY_UNTIL.load(Relaxed)
}

#[test]
fn slow_submissions_back_off_only_automatic_small_cpu_budgets() {
    let small = budget(8, 4, None);
    assert_eq!(pressure_frames(small, 90_000, 32_000, 0), 2);
    assert_eq!(pressure_frames(small, 120_000, 0, 60_000), 4);
    assert_eq!(pressure_frames(small, 45_000, 31_000, 0), 0);
    assert_eq!(pressure_frames(small, 90_000, 10_000, 0), 0);
    assert_eq!(pressure_frames(budget(16, 8, None), 120_000, 60_000, 0), 0);
    assert_eq!(pressure_frames(budget(4, 4, Some(2)), 120_000, 60_000, 0), 0);
}

fn helper_limit() -> usize {
    let Some(plan) = BUDGET.get() else { return 3 };
    if SIMULATING.load(Relaxed) == 0 && !recent_stall() { plan.idle } else { plan.tick }
}

// A reset is a hint, not proof of a cut. It can also mean a resolution
// change. Keep the pipeline recovery thread away from speculative work
// during a transition. This does not affect a requested PSO or a draw.
static RESET_UNTIL: AtomicU64 = AtomicU64::new(0);
static RESET_COUNT: AtomicU64 = AtomicU64::new(0);
static STORAGE_BUSY: AtomicBool = AtomicBool::new(false);
static DEFERRED: AtomicU64 = AtomicU64::new(0);

pub(crate) fn history_reset() {
    RESET_UNTIL.store(crate::queue::presented().saturating_add(3), Relaxed);
    RESET_COUNT.fetch_add(1, Relaxed);
}

// Called with the DirectStorage scheduler locked. No allocations, callbacks
// or locks. Only publish transitions, not one cache-line write per request.
pub(crate) fn storage_pressure(waiting: usize, urgent: bool) {
    let busy = waiting >= 16 || (urgent && waiting >= 4);
    if STORAGE_BUSY.load(Relaxed) != busy {
        STORAGE_BUSY.store(busy, Relaxed);
    }
}

fn pause_optional(unseen: bool, small: bool, storage: bool, frame: u64, until: u64) -> bool {
    unseen && (frame < until || (small && storage))
}

pub(crate) fn defer_unseen(unseen: bool) -> bool {
    let small = BUDGET.get().is_some_and(|plan| plan.tick < plan.idle);
    let defer = (unseen && recent_stall()) || pause_optional(unseen, small, STORAGE_BUSY.load(Relaxed),
        crate::queue::presented(), RESET_UNTIL.load(Relaxed));
    if defer {
        DEFERRED.fetch_add(1, Relaxed);
    }
    defer
}

struct Tick(Option<Instant>);

impl Drop for Tick {
    fn drop(&mut self) {
        SIMULATING.fetch_sub(1, Relaxed);
        if let Some(started) = self.0 {
            response::simulated(started.elapsed());
        }
    }
}

/// Covers just the game tick, excluding driver pacing. A nested or
/// overlapping call cannot release another tick's protection.
pub fn simulation() -> impl Drop {
    SIMULATING.fetch_add(1, Relaxed);
    Tick(response::enabled().then(Instant::now))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn budgets_scale_with_physical_and_allowed_cores() {
        for (logical, physical, idle, tick) in [
            (1, 1, 0, 0), (4, 2, 1, 0), (4, 4, 2, 1), (8, 4, 2, 1),
            (8, 0, 2, 1), (12, 6, 3, 2), (6, 16, 3, 2), (16, 8, 3, 3),
            (32, 16, 3, 3), (64, 0, 3, 3)
        ] {
            assert_eq!(budget(logical, physical, None), Budget { idle, tick });
        }
        assert_eq!(budget(8, 4, Some(0)), Budget { idle: 0, tick: 0 });
        assert_eq!(budget(4, 2, Some(72)), Budget { idle: 3, tick: 3 });
    }

    #[test]
    fn transition_expires_and_never_delays_a_known_draw() {
        assert!(pause_optional(true, false, false, 100, 103));
        assert!(pause_optional(true, false, false, 102, 103));
        assert!(!pause_optional(true, false, false, 103, 103));
        assert!(!pause_optional(false, true, true, 100, 103));
        assert!(pause_optional(true, true, true, 900, 103));
        assert!(!pause_optional(true, false, true, 900, 103));
        assert!(!pause_optional(true, true, false, 900, 103));
    }

    #[test]
    fn nested_simulation_guards_return_their_own_slot() {
        let before = SIMULATING.load(Relaxed);
        let first = simulation();
        let second = simulation();
        assert_eq!(SIMULATING.load(Relaxed), before + 2);
        drop(first);
        assert_eq!(SIMULATING.load(Relaxed), before + 1);
        drop(second);
        assert_eq!(SIMULATING.load(Relaxed), before);
    }
}
