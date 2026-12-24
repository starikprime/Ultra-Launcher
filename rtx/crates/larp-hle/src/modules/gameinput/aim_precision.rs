pub(super) fn response(x: f32, y: f32, trigger: f32, level: u32) -> (f32, f32) {
    // Radial, memoryless curve. Leave the inner dead zone and full throw alone.
    if level == 0 || !trigger.is_finite() || trigger <= 0.18 {
        return (x, y);
    }
    let r = x.hypot(y);
    let start = 0.20;
    if !(start..1.0).contains(&r) {
        return (x, y);
    }
    let pressure = ((trigger - 0.18) / 0.52).min(1.0);
    let strength = match level {
        1 => 0.30,
        2 => 0.55,
        3 => 0.78,
        _ => return (x, y),
    };
    let t = (r - start) / (1.0 - start);
    // Interpolate linear and quadratic travel above the dead zone.
    let scale = 1.0 - strength * pressure * (1.0 - t) * (r - start) / r;
    (x * scale, y * scale)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn neutral_trigger_disabled_full_and_invalid_inputs_pass_through() {
        for (x,y,lt,level) in [(0.5,-0.2,0.0,2),(0.5,0.0,0.18,3),(0.5,0.0,1.0,0),
            (0.0,0.0,1.0,3),(0.12,0.0,1.0,3),(0.8,0.6,1.0,3),(1.0,-1.0,1.0,3),
            (0.5,0.0,f32::NAN,3)] {
            assert_eq!(response(x,y,lt,level), (x,y));
        }
    }

    #[test]
    fn precision_increases_with_trigger_and_level() {
        let travel = |lt,level| response(0.5,0.0,lt,level).0;
        assert!(travel(0.0,2) > travel(0.4,2) && travel(0.4,2) > travel(1.0,2));
        assert!(travel(1.0,1) > travel(1.0,2) && travel(1.0,2) > travel(1.0,3));
    }

    #[test]
    fn response_preserves_direction_and_is_monotonic() {
        for level in 1..=3 {
            for lt in [0.2, 0.5, 1.0] {
                let mut prev = 0.0;
                for i in 0..=1000 {
                    let r = i as f32 / 1000.0;
                    let (x,y) = response(0.6*r, -0.8*r, lt, level);
                    assert!((0.8*x + 0.6*y).abs() < 1e-5);
                    let out = x.hypot(y);
                    assert!(out >= prev && out <= r + 1e-5);
                    prev = out;
                }
            }
        }
    }
}
