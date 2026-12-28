use super::*;

/// Launch-local only: an old or imported profile must not feed the native
/// DLSS-G plug-in on Turing/Ampere. DLSS Super Resolution is independent.
#[derive(Debug, Default, PartialEq, Eq)]
pub(super) struct Guard {
    fsr_pair: bool,
}

impl Guard {
    fn legacy_play(kind: Kind, vendor: Option<u32>, arch: &str) -> bool {
        cfg!(windows) && kind == Kind::Play && vendor == Some(0x10de)
            && matches!(arch, "turing" | "ampere")
    }

    fn decide(
        saved: &Values,
        pending: &Values,
        checked_fsr: impl FnOnce() -> bool,
    ) -> Result<Self> {
        // The UI can submit both selectors in the same Play request. Its
        // values supersede the existing INI, including an explicit reset.
        let get = |key: &str| pending.get(key).or_else(|| saved.get(key)).map(String::as_str);
        if !matches!(get("frame_generation"), Some("2x" | "3x" | "4x"))
            || !matches!(get("frame_generator"), None | Some("dlss" | "default"))
        {
            return Ok(Self::default());
        }
        ensure!(
            checked_fsr(),
            "DLSS Frame Generation не поддерживается этой видеокартой. Для FSR ×2 восстановите модуль AMD FSR в разделе модулей или отключите генерацию кадров."
        );
        Ok(Self { fsr_pair: true })
    }

    pub(super) fn for_play(
        config: &mut Config,
        root: &Path,
        kind: Kind,
        vendor: Option<u32>,
        arch: &str,
        pending: &Values,
    ) -> Result<Self> {
        if !Self::legacy_play(kind, vendor, arch) || config.launch.use_mfg_unlocker {
            return Ok(Self::default());
        }
        // Config is the runner's local clone; do not rewrite any profile.
        // Disable it before even constructing the command from the old INI.
        config.launch.use_mfg_unlocker = false;
        let saved = if config.paths.data_dir.is_absolute() {
            settings::load(&config.paths.data_dir)?
        } else { Values::new() };
        Self::decide(&saved, pending, || crate::runtimes::bundled_fsr_verified(root))
    }

    pub(super) fn apply(&self, command: &mut Command) {
        if self.fsr_pair {
            // These two supported variables outrank the INI for this run.
            command.env("LARP_FRAME_GENERATOR", "fsr")
                .env("LARP_FRAME_GENERATION", "2x")
                .env_remove("LARP_MFG_UNLOCKER")
                .env_remove("LARP_XESS_FG");
        }
    }

    pub(super) fn note(&self) -> Option<&'static str> {
        self.fsr_pair.then_some("Совместимость: вместо неподдерживаемой NVIDIA DLSS Frame Generation выбран AMD FSR ×2 для этого запуска. Настройка масштабирования не изменена.")
    }
}

#[cfg(all(windows, test))]
mod tests {
    use super::*;

    fn settings(generator: &str, count: &str) -> Values {
        Values::from([("frame_generator".into(), generator.into()), ("frame_generation".into(), count.into())])
    }

    #[test]
    fn legacy_only_regular_windows_play() {
        for arch in ["ampere", "turing"] {
            assert!(Guard::legacy_play(Kind::Play, Some(0x10de), arch));
            assert!(!Guard::legacy_play(Kind::Shaders, Some(0x10de), arch));
            assert!(!Guard::legacy_play(Kind::Profile, Some(0x10de), arch));
            assert!(!Guard::legacy_play(Kind::Play, Some(0x1002), arch));
        }
        for arch in ["ada", "blackwell", "unknown", "pascal"] {
            assert!(!Guard::legacy_play(Kind::Play, Some(0x10de), arch));
        }
    }

    #[test]
    fn pending_changes_override_saved_and_preserve_explicit_off_or_other_providers() {
        let old = settings("dlss", "4x");
        for pending in [settings("dlss", "off"), settings("fsr", "2x"), settings("xess", "2x"),
            Values::from([("frame_generation".into(), "default".into())])] {
            let g = Guard::decide(&old, &pending, || panic!("no verification needed")).unwrap();
            assert!(!g.fsr_pair);
        }
        for mult in ["2x", "3x", "4x"] {
            let g = Guard::decide(&settings("fsr", "2x"), &settings("dlss", mult), || true).unwrap();
            assert!(g.fsr_pair);
        }
        assert!(Guard::decide(&old, &Values::new(), || false).is_err());
    }

    #[test]
    fn fallback_runtime_environment_only_and_per_launch() {
        let ini = settings("dlss", "4x");
        let guard = Guard::decide(&ini, &Values::new(), || true).unwrap();
        let mut command = Command::new("fixture.exe");
        command.env("LARP_XESS_FG", "3").env("LARP_MFG_UNLOCKER", "old");
        command.env("LARP_UPSCALER", "dlss");
        guard.apply(&mut command);
        let val = |key: &str| command.get_envs()
            .find(|(k, _)| *k == std::ffi::OsStr::new(key)).and_then(|(_, v)| v).and_then(|v| v.to_str());
        assert_eq!(val("LARP_FRAME_GENERATOR"), Some("fsr"));
        assert_eq!(val("LARP_FRAME_GENERATION"), Some("2x"));
        assert_eq!(val("LARP_UPSCALER"), Some("dlss"));
        assert_eq!(val("LARP_XESS_FG"), None);
        assert_eq!(val("LARP_MFG_UNLOCKER"), None);
        assert_eq!(ini["frame_generation"], "4x");
    }
}
