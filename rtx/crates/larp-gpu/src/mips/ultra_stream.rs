//! Ultra: background preparation of finer texture levels. No guest pointers,
//! additional I/O or placeholder textures. This queue owns completed reads
//! and never holds a registry lock while waiting for work or detiling.
use super::*;

const CAPACITY: usize = 6;
const MAX_BUFFER: usize = 2 << 20;
const MIN_BUFFER: usize = 32 << 10;
static QUEUED: AtomicU64 = AtomicU64::new(0);
static INLINE: AtomicU64 = AtomicU64::new(0);
static FINISHED: AtomicU64 = AtomicU64::new(0);

fn enabled() -> bool {
    static ON: OnceLock<bool> = OnceLock::new();
    *ON.get_or_init(|| std::env::var("LARP_STARIK_STREAM").as_deref() != Ok("0"))
}

// Only refine an existing, complete and submitted texture. In particular,
// never hold up a first view, whole replacement, CPU reader, drop or recovery.
pub(super) fn eligible(r: &Record, c: &Change, cap: usize) -> bool {
    r.range.kind == Kind::InPlace && !r.range.cpu_read && !c.found
        && r.shown_whole && c.open != 0 && c.new.0 < c.new.1
        && (MIN_BUFFER..=MAX_BUFFER).contains(&cap)
        && r.changes.front().is_some_and(|head| head.id == c.id)
        && r.shown.as_ref().is_some_and(|(first, _, old)| {
            c.first < *first && c.new.1 == *first && old.ready() && !old.unlanded()
        })
}

struct Detail {
    buffer: Buffer,
    work: LandedWork,
    since: Instant,
}

// If a worker unwinds before committing its piece, abandon just that piece,
// as on a failed read. advance_ready keeps the previous complete texture.
// The ticket lives outside the lock scope in finish_landed.
pub(super) struct Ticket {
    handle: u64,
    id: u64,
    pub(super) committed: bool,
}

impl Ticket {
    fn live(&self, r: &Record) -> bool {
        r.changes.front().is_some_and(|c| c.id == self.id && c.open > 0 && !c.found)
    }
}

impl Drop for Ticket {
    fn drop(&mut self) {
        if self.committed { return; }
        let pending = with_mips(|m| {
            let r = record_in(&mut m.slots, self.handle).ok()?;
            if !self.live(r) { return None; }
            r.changes.front_mut()?.open -= 1;
            advance_ready(&mut m.store, self.handle, r)
        });
        confirm_allocations(pending);
    }
}

#[cfg(test)]
pub(super) static TEST_GATE: Mutex<Option<mpsc::Receiver<()>>> = Mutex::new(None);

fn run(detail: Detail) {
    #[cfg(test)]
    if let Some(gate) = TEST_GATE.lock().unwrap().take() {
        let _ = gate.recv_timeout(std::time::Duration::from_secs(8));
    }
    let Detail { buffer, work, since } = detail;
    let Some(id) = buffer.change else { return };
    let ticket = Ticket { handle: buffer.handle, id, committed: false };
    if !with_mips_read(|m| m.is_some_and(|m| record_ref(m, ticket.handle).is_ok_and(|r| ticket.live(r)))) {
        return;
    }
    finish_landed(buffer, work, Some(ticket));
    let finished = FINISHED.fetch_add(1, Relaxed) + 1;
    let elapsed = since.elapsed().as_millis() as u64;
    if finished == 1 || finished % 512 == 0 || (elapsed > 100 && finished % 32 == 0) {
        tracing::info!(finished, queued = QUEUED.load(Relaxed), inline = INLINE.load(Relaxed),
            elapsed_ms = elapsed, "Ultra stream: texture detail");
    }
}

// One consumer on the 4C/8T machine. At most six queued buffers plus one
// in flight (14 MiB input total). Backpressure falls back to the original
// path, never discards a request or waits on queue space.
#[allow(clippy::result_large_err)]
pub(super) fn enqueue(buffer: Buffer, work: LandedWork) -> Result<(), (Buffer, LandedWork)> {
    static WORKERS: OnceLock<Option<Workers<Box<Detail>>>> = OnceLock::new();
    if !enabled() { return Err((buffer, work)); }
    let pool = WORKERS.get_or_init(|| {
        let workers = Workers::start_count("ultra-stream", CAPACITY, 1, |job: Box<Detail>| run(*job));
        tracing::info!(active = workers.is_some(), capacity = CAPACITY, "Ultra stream: background mip upgrades");
        workers
    });
    let Some(workers) = pool else { return Err((buffer, work)) };
    let job = Box::new(Detail { buffer, work, since: Instant::now() });
    match workers.queue.try_push(job) {
        Ok(()) => {
            QUEUED.fetch_add(1, Relaxed);
            Ok(())
        }
        Err((_, job)) => {
            INLINE.fetch_add(1, Relaxed);
            Err((job.buffer, job.work))
        }
    }
}
