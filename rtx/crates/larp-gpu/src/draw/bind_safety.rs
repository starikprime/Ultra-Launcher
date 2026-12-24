//! Legality and per-thread crash context for native pipeline binds.
//! Only a small value is copied on a pipeline change; no COM queries,
//! allocation, clock reads, or per-draw logging.
use std::cell::Cell;
use std::fmt::Write;
use std::num::NonZeroU128;

#[inline]
pub(super) fn allowed(compute_list: bool, compute_cmd: bool) -> bool {
    !compute_list || compute_cmd
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(super) struct Stamp {
    pub(super) blob: Option<NonZeroU128>,
    pub(super) list: u64,
    pub(super) compute_list: bool,
    pub(super) compute_pso: bool,
    pub(super) mesh: bool,
}

thread_local! {
    static ACTIVE: Cell<Option<Stamp>> = const { Cell::new(None) };
}

#[inline]
pub(super) fn track<T>(stamp: Stamp, call: impl FnOnce() -> T) -> T {
    struct Restore(Option<Stamp>);
    impl Drop for Restore {
        #[inline]
        fn drop(&mut self) {
            ACTIVE.set(self.0);
        }
    }
    let _scope = Restore(ACTIVE.replace(Some(stamp)));
    call()
}

/// Only a bind active on the faulting thread is evidence. Use the existing
/// fixed-buffer exception writer, never follow graphics object pointers here.
pub(super) fn write_if_active(out: &mut dyn Write) -> bool {
    let Ok(Some(s)) = ACTIVE.try_with(Cell::get) else {
        return false;
    };
    let list_type = if s.compute_list { "compute" } else { "direct" };
    let pso_type = if s.mesh {
        "mesh"
    } else if s.compute_pso {
        "compute"
    } else {
        "graphics"
    };
    let _ = write!(
        out,
        "larp: D3D12 SetPipelineState list={} type={} pso={} blob=",
        s.list, list_type, pso_type
    );
    if let Some(id) = s.blob {
        let _ = write!(out, "{:032x}", id.get());
    } else {
        let _ = out.write_str("unknown");
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    fn stamp(n: u64) -> Stamp {
        Stamp {
            blob: NonZeroU128::new(n.into()),
            list: n,
            compute_list: false,
            compute_pso: false,
            mesh: false,
        }
    }
    fn text() -> String {
        let mut s = String::new();
        write_if_active(&mut s);
        s
    }
    #[test]
    fn native_list_admission() {
        assert!(allowed(false, false)); // graphics on direct
        assert!(allowed(false, true)); // compute on direct
        assert!(allowed(true, true)); // compute on compute
        assert!(!allowed(true, false)); // graphics/mesh on compute
    }
    #[test]
    fn nested_and_completed_binds_do_not_leave_stale_crash_evidence() {
        assert!(text().is_empty());
        track(stamp(1), || {
            let outer = text();
            assert!(
                outer.contains(
                    "list=1 type=direct pso=graphics blob=00000000000000000000000000000001"
                )
            );
            track(
                Stamp {
                    mesh: true,
                    blob: None,
                    ..stamp(2)
                },
                || {
                    assert!(text().contains("list=2 type=direct pso=mesh blob=unknown"));
                },
            );
            assert_eq!(text(), outer);
        });
        assert!(text().is_empty());
    }
    #[test]
    fn probe_is_thread_local_and_unwind_restores_it() {
        track(stamp(3), || {
            std::thread::spawn(|| {
                assert!(text().is_empty());
            })
            .join()
            .unwrap();
            let outer = text();
            let _ = std::panic::catch_unwind(|| track(stamp(4), || panic!("test unwind")));
            assert_eq!(text(), outer);
        });
        assert!(text().is_empty());
    }
}
