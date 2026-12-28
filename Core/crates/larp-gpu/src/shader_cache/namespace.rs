//! Keep the R5 test build's cache after moving its unit tests out of the
//! runtime source file. Only this audited pair of fingerprints has identical
//! translation, encoding and cache format. A different translator, setting,
//! runtime source, adapter or rule still follows the normal invalidation path.
//! Disk keys, payload checks and manifest validation remain in shader_cache.

use larp_shader::emit::key;

const R5_TRANSLATOR: &str = "ba9e3ba40431b88aa4fecff2095feec9a3c0010510ee4362e98cf08d6e525f56";
const R5_SPLIT: &str = "485cf7ab2f14c806c647bd406632539dda8310f465554500adcde9367463ceda";
const R5_INLINE: &str = "b9cc3423202b3559736fb2bcda8cb51b9c942c4466518e752c4a87bd5745cb40";

pub(super) fn for_release(normalized: [u8; 32], translator: &str) -> [u8; 32] {
    if translator == R5_TRANSLATOR && key::unhex::<32>(R5_SPLIT) == Ok(normalized) {
        key::unhex::<32>(R5_INLINE).unwrap_or(normalized)
    } else {
        normalized
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_verified_test_split_uses_the_previous_namespace() {
        let split = key::unhex::<32>(R5_SPLIT).unwrap();
        let inline = key::unhex::<32>(R5_INLINE).unwrap();
        assert_ne!(split, inline);
        assert_eq!(for_release(split, R5_TRANSLATOR), inline);
        assert_eq!(for_release(split, "changed translator"), split);
        let mut edited = split;
        edited[31] ^= 1;
        assert_eq!(for_release(edited, R5_TRANSLATOR), edited);
    }

    #[test]
    fn r5_settings_produce_the_same_stamp_as_the_pre_split_executable() {
        let current = super::super::normalized_sources();
        let active = for_release(current, key::SOURCES_DIGEST);
        if key::SOURCES_DIGEST != R5_TRANSLATOR || current != key::unhex::<32>(R5_SPLIT).unwrap() {
            assert_eq!(active, current, "new sources must invalidate the old identity");
            return;
        }
        let previous = key::unhex::<32>(R5_INLINE).unwrap();
        assert_eq!(active, previous);
        for settings in [[0; 32], [17; 32], [255; 32]] {
            for warp in [false, true] {
                let mut h = blake3::Hasher::new();
                h.update(b"ultra source\0");
                h.update(&previous);
                h.update(&key::unhex::<32>(R5_TRANSLATOR).unwrap());
                h.update(&settings);
                h.update(&[u8::from(warp)]);
                assert_eq!(super::super::source_stamp(&settings, warp), *h.finalize().as_bytes());
            }
        }
    }
}
