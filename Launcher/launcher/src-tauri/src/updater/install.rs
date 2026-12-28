//! File transactions (including save imports) and shutdown must be mutually exclusive.
//! Try the lock without blocking the window thread.
use anyhow::{Result, anyhow, ensure};

#[derive(Default)]
struct CloseGate(std::sync::Mutex<bool>);

impl CloseGate {
    fn begin_close(&self) -> bool {
        match self.0.try_lock() {
            Ok(mut closing) => {
                *closing = true;
                true
            }
            Err(std::sync::TryLockError::WouldBlock) => false,
            Err(std::sync::TryLockError::Poisoned(_)) => true,
        }
    }

    fn begin_transaction(&self) -> Result<std::sync::MutexGuard<'_, bool>> {
        let closing = self.0.try_lock().map_err(|_| anyhow!("Another file operation is in progress"))?;
        ensure!(!*closing, "Ultra is closing");
        Ok(closing)
    }
}

static CLOSE_GATE: CloseGate = CloseGate(std::sync::Mutex::new(false));

pub(crate) fn begin_file_transaction() -> Result<std::sync::MutexGuard<'static, bool>> {
    CLOSE_GATE.begin_transaction()
}

pub fn begin_close() -> bool {
    CLOSE_GATE.begin_close()
}

#[cfg(test)]
mod tests {
    use super::*;
    use anyhow::bail;

    #[test]
    fn closing_prevents_a_new_transaction() {
        let gate = CloseGate::default();
        assert!(gate.begin_close());
        assert!(gate.begin_transaction().is_err());
    }

    #[test]
    fn close_is_blocked_through_install_and_restore_but_released_on_error() {
        let gate = CloseGate::default();
        let failed = (|| -> Result<()> {
            let _guard = gate.begin_transaction()?;
            assert!(!gate.begin_close());
            assert!(gate.begin_transaction().is_err());
            assert!(!gate.begin_close());
            bail!("install failure")
        })();
        assert!(failed.is_err());
        assert!(gate.begin_close());
    }
}
