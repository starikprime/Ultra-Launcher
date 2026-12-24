//! Isolated Pascal backend for the official launcher and the standalone test edition. No fallback to a regular RTX core or data directory.
use anyhow::{Context, Result, ensure};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

static ACTIVE: AtomicBool = AtomicBool::new(false);
pub fn busy() -> bool {
    ACTIVE.load(Ordering::Acquire)
}

pub fn pascal_edition() -> bool {
    cfg!(windows)
        && std::env::current_exe().ok().is_some_and(|p| {
            p.file_name()
                .is_some_and(|n| n.eq_ignore_ascii_case("Ultra Launcher GTX 10 Experimental.exe"))
                || p.with_file_name("UltraGTX10.experimental").is_file()
        })
}

fn target(line: &str) -> bool {
    let Some(s) = line
        .strip_prefix("DXGI adapter: ")
        .and_then(|v| v.split_once(" (PCI 10DE:"))
    else {
        return false;
    };
    let model = s.0.strip_prefix("NVIDIA ").unwrap_or(s.0);
    matches!(
        model.strip_prefix("GeForce GTX "),
        Some("1050" | "1050 Ti" | "1060" | "1070" | "1070 Ti" | "1080" | "1080 Ti")
    )
}

fn profile(scale: &str) -> Result<&'static str> {
    match scale {
        "quality" => Ok("0.6666667"),
        "balanced" => Ok("0.58"),
        "performance" => Ok("0.5"),
        _ => anyhow::bail!("Неизвестный режим FSR"),
    }
}

fn verify(root: &Path) -> Result<()> {
    for line in include_str!("pascal.sha256").lines() {
        let (hash, name) = line.split_once("  ").context("Ошибка списка компонентов")?;
        let path = root.join(name);
        ensure!(
            path.canonicalize().is_ok_and(|p| p.starts_with(root)),
            "Проверьте файл {name}"
        );
        let mut file = std::fs::File::open(&path).with_context(|| format!("Нет файла {name}"))?;
        let mut h = Sha256::new();
        std::io::copy(&mut file, &mut h)?;
        ensure!(format!("{:X}", h.finalize()) == hash, "Изменён файл {name}");
    }
    Ok(())
}

#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Options {
    pub scale: String,
    pub spare: bool,
}

pub fn selected(config: &crate::Config, kind: crate::process::Kind) -> bool {
    cfg!(windows) && config.gtx10.is_some() && kind == crate::process::Kind::Play
}

pub fn folder(launcher: &Path) -> Result<PathBuf> {
    let parent = launcher
        .parent()
        .context("Нет папки Ultra")?
        .canonicalize()?;
    let root = parent.join("GTX10");
    ensure!(
        root.canonicalize().is_ok_and(|p| p == root)
            && root
                .join("Core")
                .canonicalize()
                .is_ok_and(|p| p == root.join("Core")),
        "Не найдены компоненты GTX 10. Установите полный комплект Ultra Launcher."
    );
    Ok(root)
}

#[cfg(windows)]
fn check(root: &Path) -> Result<String> {
    use crate::platform;
    let core = root.join("Core");
    ensure!(core.canonicalize()? == core, "Проверьте расположение Core");
    verify(root)?;
    let missing = crate::cpu::unavailable();
    ensure!(
        missing.is_empty(),
        "Нужен процессор x86-64-v3. Отсутствует {}",
        missing.join(", ")
    );
    let probe = platform::command(core.join("UltraPascalProbe.exe"))
        .current_dir(&core)
        .output()?;
    let info = String::from_utf8_lossy(&probe.stdout);
    let gpu = info.lines().next().unwrap_or("DXGI недоступен");
    ensure!(
        probe.status.success(),
        "Не пройдена проверка D3D12. {}",
        info.trim()
    );
    ensure!(
        target(gpu),
        "Ultra Core GTX: {gpu}. Для этой видеокарты выключите режим GTX 10."
    );
    let space = platform::checks::free_gb(root).context("Не удалось проверить место на диске")?;
    ensure!(
        space >= 12.,
        "Требуется 12 ГиБ свободного места. Доступно {space:.1} ГиБ."
    );

    Ok(format!("Ultra Core GTX · {gpu} · D3D12 ✓ · {space:.0} ГиБ свободно"))
}

/// Read-only command-line equivalent of Settings → check GTX 10, for a portable package.
#[cfg(windows)]
pub(crate) fn surface_preflight() -> Result<String> {
    let root=folder(&std::env::current_exe()?)?;
    let _lease=crate::instance::lock_install(&root.join("Core"))?;
    check(&root)
}

#[tauri::command]
pub async fn check_gtx10() -> crate::Reply<String> {
    #[cfg(not(windows))]
    return Err("Windows only".into());
    #[cfg(windows)]
    tauri::async_runtime::spawn_blocking(|| {
        crate::reply((|| {
            let root = folder(&std::env::current_exe()?)?;
            let _lease = crate::instance::lock_install(&root.join("Core"))?;
            check(&root)
        })())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Only the experiment gets an individual, append-only, path-free diagnostic.
pub(crate) fn new_surface_report(root: &Path) -> Result<PathBuf> {
    use std::io::Write;
    let logs = root.join("Pascal-Logs");
    std::fs::create_dir_all(&logs)?;
    ensure!(logs.canonicalize()? == logs, "GTX 10: redirected log directory");
    let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_millis();
    let path=logs.join(format!("surface-{stamp}.txt"));
    let mut f=std::fs::File::create_new(&path)?;
    writeln!(f, "Ultra Core GTX | Surface R2 | checked Pascal adapter | reference mesh route requested")?;
    Ok(path)
}

pub fn integrated(root: &Path, config: &crate::Config) -> Result<std::process::Command> {
    #[cfg(not(windows))]
    {
        let _ = (root, config);
        anyhow::bail!("Windows only")
    }
    #[cfg(windows)]
    {
        check(root)?;
        let options = config.gtx10.as_ref().context("GTX 10 выключен")?;
        command(root, &config.paths.game_dir, &options.scale, options.spare)
    }
}

#[cfg(windows)]
fn command(root: &Path, game: &Path, scale: &str, spare: bool) -> Result<std::process::Command> {
    use std::fs;
    let scale = profile(scale)?;
    ensure!(game.is_absolute(), "Выберите папку игры");
    let game = game.canonicalize().context("Не найдена папка игры")?;
    ensure!(
        !game.starts_with(root) && !root.starts_with(&game),
        "Игра и Ultra должны находиться в отдельных папках"
    );
    let title = game.join("game_scarlett_master.exe");
    ensure!(
        title.is_file(),
        "В выбранной папке нет game_scarlett_master.exe"
    );
    let data = root.join("Pascal-Data");
    let cache = root.join("Pascal-Cache");
    for dir in [&data, &cache] {
        fs::create_dir_all(dir)?;
        ensure!(dir.canonicalize()? == *dir, "Папка данных перенаправлена");
    }
    let mut cmd = crate::platform::command(root.join("Core/UltraCoreGTX.exe"));
    let core = root.join("Core");
    for (key, _) in std::env::vars_os() {
        if key
            .to_string_lossy()
            .to_ascii_uppercase()
            .starts_with("LARP_")
        {
            cmd.env_remove(key);
        }
    }
    cmd.current_dir(&core)
        .arg("run")
        .arg(&title)
        .args(["--execute", "--console", "series-s"])
        .env("LARP_LOG", "info")
        .env("NO_COLOR", "1")
        .env("LARP_MESH_CORNER", "0")
        .env("LARP_GAME_DIR", &game)
        .env("LARP_DATA_DIR", &data)
        .env("LARP_CACHE_DIR", &cache)
        .env("LARP_SHADER_REPLACE", core.join("shader-replace"))
        .env("LARP_FSR_PATH", core.join("fsr"))
        .env("LARP_UPSCALER", "fsr")
        .env("LARP_UPSCALER_SCALE", scale)
        .env("LARP_FRAME_GENERATOR", "fsr")
        .env("LARP_FRAME_GENERATION", "off")
        .env("LARP_RESOLUTION", "1920x1080")
        .env("LARP_FRAME_RATE", "30")
        .env("LARP_DISPLAY_MODE", "windowed")
        .env("LARP_SHARPENING", "0.3")
        .env("LARP_TEXTURE_DETAIL", "0")
        .env("LARP_AMBIENT", "0.8")
        .env("LARP_AMBIENT_ASIDE", "1")
        .env("LARP_AMBIENT_SPECULAR", "0")
        .env("LARP_SKIP_SHADOW_MESH", "0")
        .env(
            "LARP_SKIP_PIPELINES",
            "f22a76fcb967ee59,b58eb3ca6ee46427,f607780aa8e502d0",
        )
        .env("LARP_DSTORAGE_CACHE_GB", "4")
        .env("LARP_HITCH_MS", "100");
    let cpus = std::thread::available_parallelism().map_or(0, usize::from);
    if spare && cpus >= 6 {
        cmd.env(
            "LARP_THIN_THREADS",
            ((cpus / 2).clamp(2, 8) - 1).to_string(),
        );
    }

    Ok(cmd)
}

#[cfg(windows)]
fn run(game: Option<PathBuf>, scale: String, spare: bool) -> Result<String> {
    use std::{fs, process::Stdio};
    ensure!(pascal_edition(), "Только для отдельной сборки GTX 10");
    let exe = std::env::current_exe()?;
    let root = exe.parent().context("Нет папки Ultra")?.canonicalize()?;
    let _lease = crate::instance::lock_install(&root.join("Core"))?;
    let info = check(&root)?;
    let Some(game) = game else { return Ok(info) };
    let mut cmd = command(&root, &game, &scale, spare)?;
    let logs = root.join("Pascal-Logs");
    fs::create_dir_all(&logs)?;
    ensure!(
        logs.canonicalize()? == logs,
        "Папка журналов перенаправлена"
    );
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)?
        .as_millis();
    let file = fs::File::create_new(logs.join(format!("play-{stamp}.log")))?;
    let status = cmd
        .stdin(Stdio::null())
        .stdout(file.try_clone()?)
        .stderr(file)
        .status()?;
    ensure!(
        status.success(),
        "Ultra Core GTX завершилось с ошибкой {status}. Журнал в Pascal-Logs"
    );
    Ok("Ultra Core GTX: игра закрыта. Журнал в Pascal-Logs".into())
}

#[tauri::command]
pub async fn pascal_run(game: Option<PathBuf>, scale: String, spare: bool) -> crate::Reply<String> {
    #[cfg(not(windows))]
    {
        let _ = (game, scale, spare);
        Err("Windows only".into())
    }
    #[cfg(windows)]
    tauri::async_runtime::spawn_blocking(move || {
        if ACTIVE.swap(true, Ordering::AcqRel) {
            return Err("Проверка или запуск уже выполняется".to_string());
        }
        struct Reset;
        impl Drop for Reset {
            fn drop(&mut self) {
                ACTIVE.store(false, Ordering::Release);
            }
        }
        let _reset = Reset;
        crate::reply(run(game, scale, spare))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(windows)]
    #[test]
    fn official_launcher_routes_only_opted_in_play() {
        use crate::process::Kind;
        let mut config = crate::Config::default();
        assert!(!selected(&config, Kind::Play));
        assert!(
            serde_json::to_value(&config)
                .unwrap()
                .get("gtx10")
                .is_none()
        );
        config.gtx10 = Some(Options {
            scale: "balanced".into(),
            spare: true,
        });
        let config: crate::Config =
            serde_json::from_value(serde_json::to_value(config).unwrap()).unwrap();
        assert!(selected(&config, Kind::Play));
        assert!(!selected(&config, Kind::Profile));
        assert!(!selected(&config, Kind::Shaders));
        let temp = tempfile::tempdir().unwrap();
        let base = temp.path().canonicalize().unwrap();
        let exe = base.join("Ultra Launcher.exe");
        assert!(folder(&exe).is_err());
        let root = base.join("GTX10");
        let game = base.join("mock");
        std::fs::create_dir_all(root.join("Core")).unwrap();
        std::fs::create_dir(&game).unwrap();
        std::fs::write(game.join("game_scarlett_master.exe"), b"fixture").unwrap();
        let cmd = command(&folder(&exe).unwrap(), &game, "balanced", true).unwrap();
        assert_eq!(cmd.get_program(), root.join("Core/UltraCoreGTX.exe").as_os_str());
        let env: std::collections::HashMap<_, _> = cmd
            .get_envs()
            .filter_map(|(k, v)| v.map(|v| (k.to_str().unwrap(), v)))
            .collect();
        assert_eq!(env["LARP_DATA_DIR"], root.join("Pascal-Data").as_os_str());
        assert_eq!(env["LARP_CACHE_DIR"], root.join("Pascal-Cache").as_os_str());
        assert_eq!(env["LARP_UPSCALER_SCALE"], "0.58");
        assert_eq!(env["LARP_FRAME_GENERATION"], "off");
        assert_eq!(env["LARP_LOG"], "info");
        assert_eq!(env["LARP_MESH_CORNER"], "0");
        assert!(!env.contains_key("LARP_MFG_UNLOCKER"));
    }
    #[test]
    fn pascal_targets_only() {
        for name in [
            "1050", "1050 Ti", "1060", "1070", "1070 Ti", "1080", "1080 Ti",
        ] {
            assert!(target(&format!(
                "DXGI adapter: NVIDIA GeForce GTX {name} (PCI 10DE:1234, 8.00 GiB)"
            )));
        }
        for name in ["RTX 3050", "GTX 1660", "GTX 10700", "GTX 1080 fake"] {
            assert!(!target(&format!(
                "DXGI adapter: NVIDIA GeForce {name} (PCI 10DE:1234, 8.00 GiB)"
            )));
        }
        assert!(!target(
            "DXGI adapter: NVIDIA GeForce GTX 1080 (PCI 1002:1234)"
        ));
        assert!(profile("dlss").is_err());
    }
}

#[cfg(all(windows,test))]
#[test]
fn packaged_full_launcher_qa() {
    use std::{ffi::OsStr,fs};
    let Some(base) = std::env::var_os("ULTRA_QA_RELEASE") else { return };
    let base=PathBuf::from(base).canonicalize().unwrap();
    assert!(base.ends_with("QA-CleanRelease"),"Use only the unpacked QA copy");
    assert!(!base.join("UltraGTX10.experimental").exists());
    let exe=base.join("Ultra Launcher.exe");
    let root=folder(&exe).unwrap();
    assert!(base.join("UltraCore/UltraCore.exe").is_file());
    verify(&root).expect("All Pascal files match the launcher’s compiled-in manifest");
    let temp=tempfile::tempdir().unwrap();
    fs::write(temp.path().join("game_scarlett_master.exe"),b"QA PLACEHOLDER - NOT EXECUTABLE").unwrap();
    let probe=crate::platform::command(root.join("Core/UltraPascalProbe.exe")).current_dir(root.join("Core")).output().unwrap();
    assert!(probe.status.success());
    let gpu=String::from_utf8_lossy(&probe.stdout); assert!(gpu.contains("RTX 3050"));
    let reason=check(&root).unwrap_err().to_string();assert!(reason.contains("RTX 3050")&&reason.contains("GTX 10"),"{reason}");
    assert!(!root.join("Pascal-Data").exists()&&!root.join("Pascal-Cache").exists(),"denied preflight must create no directories");
    // Command construction only: never launch the title or skip the guard in the Play path.
    let command=command(&root,temp.path(),"balanced",true).unwrap();
    assert_eq!(command.get_program(),root.join("Core/UltraCoreGTX.exe").as_os_str());
    let env:std::collections::HashMap<_,_>=command.get_envs().collect();
    assert_eq!(env[OsStr::new("LARP_DATA_DIR")],Some(root.join("Pascal-Data").as_os_str()));
    assert_eq!(env[OsStr::new("LARP_CACHE_DIR")],Some(root.join("Pascal-Cache").as_os_str()));
    assert_eq!(env[OsStr::new("LARP_FRAME_GENERATION")],Some(OsStr::new("off")));
    assert!(!root.join("Pascal-Logs").exists());
    eprintln!("Manifest OK; real adapter rejected as expected; GTX command points at isolated core, data and cache.");
}
