//! Strictly observational, per-run Pascal surface report. Never changes capability results, code, or pipeline state.
use std::{fs::{File, OpenOptions}, io::Write, sync::{Mutex, OnceLock, atomic::{AtomicUsize, Ordering}}};

fn report() -> Option<&'static Mutex<File>> {
    static FILE: OnceLock<Option<Mutex<File>>> = OnceLock::new();
    FILE.get_or_init(|| {
        let path = std::env::var_os("ULTRA_PASCAL_SURFACE_REPORT")?;
        // Only append to the report that the launcher has already created.
        OpenOptions::new().append(true).open(path).ok().map(Mutex::new)
    }).as_ref()
}
pub(crate) fn line(args: std::fmt::Arguments<'_>) {
    if let Some(file) = report() && let Ok(mut lock) = file.lock() {
        let _ = writeln!(*lock, "{args}");
    }
}
pub(crate) fn enabled() -> bool { report().is_some() }
pub(crate) fn sample(kind: &str) -> bool {
    static COUNTS: [AtomicUsize; 3] = [const {AtomicUsize::new(0)}; 3];
    if !enabled() { return false }
    let index = match kind { "graphics"=>0, "mesh"=>1, "compute"=>2, _=>return false };
    COUNTS[index].fetch_add(1, Ordering::Relaxed) < 20
}
// DXBC header: 4 magic + 16 digest + 4 version + 4 size + 4 part count;
// each offset points to fourcc, payload length, then little-endian payload.
pub(crate) fn shader_flags(b: &[u8]) -> Option<u64> {
    fn word(b: &[u8], at: usize) -> Option<usize> {
        Some(u32::from_le_bytes(b.get(at..at.checked_add(4)?)?.try_into().ok()?) as usize)
    }
    if b.get(..4)? != b"DXBC" { return None; }
    let declared = word(b,24)?;
    let b=b.get(..declared)?;
    let n=word(b,28)?;
    let table=b.get(32..32usize.checked_add(n.checked_mul(4)?)?)?;
    for entry in table.chunks_exact(4) {
        let off=u32::from_le_bytes(entry.try_into().ok()?) as usize;
        let header=b.get(off..off.checked_add(8)?)?;
        if &header[..4] != b"SFI0" { continue; }
        let n=word(header,4)?;
        let payload=b.get(off.checked_add(8)?..off.checked_add(8)?.checked_add(n)?)?;
        return Some(u64::from_le_bytes(payload.get(..8)?.try_into().ok()?));
    }
    None
}
#[cfg(test)]
mod tests {
    use super::*;
    fn dxbc() -> Vec<u8> {
        let mut b=vec![0;52];
        b[..4].copy_from_slice(b"DXBC"); b[24..28].copy_from_slice(&52u32.to_le_bytes());
        b[28..32].copy_from_slice(&1u32.to_le_bytes()); b[32..36].copy_from_slice(&36u32.to_le_bytes());
        b[36..40].copy_from_slice(b"SFI0"); b[40..44].copy_from_slice(&8u32.to_le_bytes());
        b[44..52].copy_from_slice(&0x1234_0010_0000_0080u64.to_le_bytes()); b
    }
    #[test] fn reference_flag_bytes(){assert_eq!(shader_flags(&dxbc()), Some(0x1234_0010_0000_0080));}
    #[test] fn malformed_or_absent_chunk_is_unknown(){
        let b=dxbc(); for n in 0..b.len(){assert_eq!(shader_flags(&b[..n]), None);}
        for at in [24usize,28,32,40]{let mut b=dxbc();b[at..at+4].fill(0xff);assert_eq!(shader_flags(&b),None);}
        let mut b=dxbc();b[36]=b'X';assert_eq!(shader_flags(&b),None);
    }
}
