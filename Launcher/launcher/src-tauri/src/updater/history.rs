//! Match a runtime to this launcher without starting it or trusting its filename.
use anyhow::{Context, Result, ensure};

pub(super) fn build_stamp(exe: &[u8]) -> Result<&[u8]> {
    ensure!(exe.starts_with(b"MZ"), "Not an Ultra executable");
    let mut stamp = None;
    for (offset, _) in exe.iter().enumerate().filter(|(_, b)| **b == b'U') {
        let Some(id) = exe[offset..]
            .strip_prefix(b"ULTRA-BUILD-ID:")
            .and_then(|tail| tail.get(..28))
        else {
            continue;
        };
        if id[..12].iter().all(|&b| b.is_ascii_digit() || matches!(b, b'a'..=b'f'))
            && id[12] == b'-'
            && id[13..27].iter().all(u8::is_ascii_digit)
            && id[27] == b';'
        {
            ensure!(
                stamp.is_none_or(|prev| prev == id),
                "Conflicting Ultra build IDs"
            );
            stamp = Some(id);
        }
    }
    stamp.context("Missing Ultra build ID")
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "abcdef012345-20261227050000;";

    #[test]
    fn reads_exact_stamps_and_accepts_repeated_identical_copies() {
        let exe = format!("MZ\0ULTRA-BUILD-ID:{ID}noise\0ULTRA-BUILD-ID:{ID}");
        assert_eq!(build_stamp(exe.as_bytes()).unwrap(), ID.as_bytes());
    }

    #[test]
    fn rejects_conflicts_truncation_and_non_executables() {
        for s in [
            format!("MZULTRA-BUILD-ID:{ID}ULTRA-BUILD-ID:012345abcdef-20261227050001;"),
            format!("ULTRA-BUILD-ID:{ID}"),
            "MZULTRA-BUILD-ID:012345abcdef-20261227050000".into(),
            "MZULTRA-BUILD-ID:012345ABCDEF-20261227050000;".into(),
            "MZULTRA-BUILD-ID:012345abcdef-2026122705000x;".into(),
            "MZULTRA-BUILD-ID:dev;".into(),
        ] {
            assert!(build_stamp(s.as_bytes()).is_err());
        }
    }
}
