//! Small, deterministic policies used by the pipeline workers and their tests.
use std::collections::HashMap;
pub(super) const MAX_KEYS: usize = 2048;
pub(super) type Scores = HashMap<String, u32>;

pub(super) fn record(scores: &mut Scores, key: &str, ms: u64) {
    if key.len() != 32 || !key.bytes().all(|c| c.is_ascii_hexdigit()) { return; }
    let score = scores.entry(key.to_ascii_lowercase()).or_default();
    *score = score.saturating_add(ms.clamp(1, 2000) as u32);
}

pub(super) fn parse(text: &str) -> Scores {
    let mut scores = Scores::new();
    for row in text.lines().take(MAX_KEYS) {
        if let Some((key, raw)) = row.split_once(' ')
            && key.len() == 32 && key.bytes().all(|c| c.is_ascii_hexdigit())
            && let Ok(value @ 1..) = raw.parse::<u32>()
        {
            scores.insert(key.to_ascii_lowercase(), value);
        }
    }
    scores
}

pub(super) fn encode(scores: &Scores) -> String {
    use std::fmt::Write;
    let mut ranked = scores.iter().collect::<Vec<_>>();
    ranked.sort_unstable_by(|a,b| b.1.cmp(a.1).then(a.0.cmp(b.0)));
    let mut result = String::new();
    for (key, value) in ranked.into_iter().take(MAX_KEYS) {
        let _ = writeln!(result, "{key} {value}");
    }
    result
}

// Extra work only. Never change the native checks for a mandatory draw.
pub(super) fn defer_reason(memory: Option<(u64,u64)>, cpu: Option<u64>, busy: bool, floor: u64) -> Option<&'static str> {
    let reserve = floor.saturating_add(512 << 20);
    if busy { return Some("engine_work"); }
    match cpu {
        None => return Some("cpu_sample_unavailable"),
        Some(pct) if pct >= 85 => return Some("cpu_busy"),
        _ => {}
    }
    match memory {
        None => Some("memory_sample_unavailable"),
        Some((commit,phys)) if commit.min(phys) < reserve => Some("memory_reserve"),
        _ => None,
    }
}

pub(super) fn load(previous: (u64,u64), current: (u64,u64)) -> Option<u64> {
    let total = current.1.checked_sub(previous.1)?;
    let idle = current.0.checked_sub(previous.0)?;
    if total == 0 || idle > total { return None; }
    Some(100 - idle.saturating_mul(100) / total)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn memory_cpu_and_live_draws_have_priority() {
        let floor = 2048 << 20;
        let ready = |memory, cpu, busy, floor| defer_reason(memory, cpu, busy, floor).is_none();
        let allow = |a,b,c,busy| ready(Some((a << 20,b << 20)),Some(c),busy,floor);
        assert!(allow(2560u64,2560u64,84,false));
        assert!(!allow(4096,2400,20,false));
        assert!(!allow(2500,4096,20,false));
        assert!(!allow(4096,4096,100,false));
        assert!(!allow(4096,4096,85,false));
        assert!(!allow(4096,4096,20,true));
        assert!(!ready(None,Some(0),false,floor));
        assert!(!ready(Some((u64::MAX,u64::MAX)),None,false,floor));
    }
    #[test]
    fn diagnostic_reason_distinguishes_busy_cpu_memory_and_unknown_samples() {
        let good = Some((4096 << 20, 4096 << 20));
        let low_ram = Some((4096 << 20, 1024 << 20));
        let floor = 2048 << 20;
        assert_eq!(defer_reason(good, Some(40), true, floor), Some("engine_work"));
        assert_eq!(defer_reason(good, Some(85), false, floor), Some("cpu_busy"));
        assert_eq!(defer_reason(low_ram, Some(40), false, floor), Some("memory_reserve"));
        assert_eq!(defer_reason(good, None, false, floor), Some("cpu_sample_unavailable"));
        assert_eq!(defer_reason(None, Some(40), false, floor), Some("memory_sample_unavailable"));
        assert_eq!(defer_reason(good, Some(40), false, floor), None);
    }
    #[test]
    fn cpu_usage_uses_deltas_and_rejects_bad_samples() {
        assert_eq!(load((15,100),(30,200)),Some(85));
        assert_eq!(load((0,100),(0,200)),Some(100));
        assert_eq!(load((0,100),(0,100)),None);
        assert_eq!(load((0,100),(1,50)),None);
    }
    #[test]
    fn stall_history_is_bounded_and_ranked() {
        let mut scores = parse("bad 34\n00000000000000000000000000000000 invalid\n");
        assert!(scores.is_empty());
        for i in 0..MAX_KEYS+2 { record(&mut scores,&format!("{i:032x}"),1); }
        let key = "1234567890ab1234567890ab12345678";
        record(&mut scores,key,200);
        record(&mut scores,key,300);
        let text = encode(&scores);
        assert!(text.starts_with(key));
        let result = parse(&text);
        assert_eq!(result.len(),MAX_KEYS);
        assert_eq!(result[key],500);
    }
}
