//! Ultra overlay skin. All coordinates use the original panel grid so mouse
//! hit tests, DPI fitting, warnings and keyboard navigation stay in sync.
use super::{
    Band, Look, Panel, Tone, blend, row_height,
    smooth::{Align::*, Run},
};

type Colour = [u8; 3];
const WHITE: Colour = [251, 248, 255];
const DIM: Colour = [202, 184, 222];
const PINK: Colour = [255, 42, 139];
const CYAN: Colour = [0, 237, 254];
const BASE: Colour = [17, 12, 30];
const LINE: Colour = [66, 48, 85];

fn grouped(text: &str) -> String {
    let mut out = String::new();
    for (i, c) in text.chars().enumerate() {
        if i > 0 && (text.len() - i) % 3 == 0 && text.bytes().all(|b| b.is_ascii_digit()) {
            out.push(' ');
        }
        out.push(c);
    }
    out
}

pub(super) fn decorate<'a>(
    panel: &'a Panel,
    look: &Look,
    pixels: &mut [Colour],
    runs: &mut Vec<Run<'a>>,
    labels: &'a mut Vec<String>,
) {
    let (w, h) = super::size(panel, look);
    let px = |v| look.px(v);
    let width = px(w).max(1);
    let m = look.margin;
    let r = w - m;
    let compact = matches!(panel.rows.get(1).map(|row| &row.band), Some(Band::Head));
    let menu = matches!(panel.rows.get(1).map(|row| &row.band), Some(Band::Tabs { .. }));
    let shader = panel.rows[0]
        .spans
        .first()
        .is_some_and(|s| s.text.contains("ШЕЙДЕРЫ"));
    if !(compact || menu || shader) {
        return;
    }
    let mut rect = |x: u32, y: u32, end: u32, bottom: u32, col: Colour| {
        let l = px(x).min(width);
        let right = px(end).min(width);
        if l >= right {
            return;
        }
        for line in px(y)..px(bottom).min(px(h)) {
            let start = (line * width) as usize;
            pixels[start + l as usize..start + right as usize].fill(col);
        }
    };
    let count = panel
        .rows
        .iter()
        .find(|row| shader && row.spans.len() == 2 && row.spans[0].text == "Готово")
        .map(|row| {
            row.spans[1]
                .text
                .split(" / ")
                .map(grouped)
                .collect::<Vec<_>>()
                .join(" / ")
        });
    labels.push(count.unwrap_or_default());
    let selected = panel
        .rows
        .iter()
        .find(|row| row.band == Band::Selected)
        .and_then(|row| row.spans.get(1))
        .filter(|s| s.tone == Tone::Value && !s.text.starts_with('<'));
    labels.push(selected.map_or_else(String::new, |s| format!("‹  {}  ›", s.text)));
    let mut extra = Vec::new();
    let mut text = |x, y, right, bottom, s: &'a str, style, colour, align| {
        extra.push(Run {
            bounds: [px(x), px(y), px(right), px(bottom)],
            text: s,
            style,
            colour,
            align,
        });
    };
    let head = &panel.rows[0];
    let end = 1 + super::TITLE_H;
    runs.retain(|a| a.bounds[1] >= px(end));
    rect(1, 1, w - 1, end, BASE);
    rect(m, end - 1, r, end, LINE);
    rect(5, 0, 45, 3, PINK);
    for j in 0..18 {
        let x = m + (17 - j) / 3;
        rect(x, 8 + j, x + if j >= 13 { 12 } else { 8 }, 9 + j, CYAN);
        rect(x + if j >= 13 { 11 } else { 13 }, 8 + j, x + 21, 9 + j, PINK);
    }
    text(m + 34, 1, m + 104, end, "ULTRA", 3, WHITE, Left);
    if !shader {
        text(m + 105, 2, m + 215, end, "LAUNCHER", 4, WHITE, Left);
    }
    if menu {
        rect(m + 224, 7, m + 225, 28, LINE);
        text(m + 244, 1, r - 65, end, "Настройки", 6, WHITE, Left);
        rect(r - 48, 5, r, 30, DIM);
        rect(r - 47, 6, r - 1, 29, BASE);
        text(r - 48, 5, r, 30, "F10", 1, DIM, Center);
    } else {
        if shader {
            rect(m + 117, 8, m + 118, 27, LINE);
            text(m + 132, 1, r - 75, end, "ШЕЙДЕРЫ", 3, WHITE, Left);
        }
        if let Some(value) = head.spans.get(1) {
            text(
                r - 72,
                1,
                r,
                end,
                value.text.trim(),
                if shader { 8 } else { 1 },
                if shader { PINK } else { DIM },
                Right,
            );
        }
    }
    if compact {
        let spans = &panel.rows[1].spans;
        let fps = spans.first().map_or("-", |s| s.text.as_str());
        let shown = spans.iter().find(|s| s.text.starts_with('('));
        let ms = spans
            .iter()
            .find(|s| s.text.ends_with(" ms"))
            .map_or("—".into(), |s| s.text.replace(" ms", " мс").replace('.', ","));
        labels.push(ms);
        let y = end;
        let bottom = y + 2 * look.row;
        runs.retain(|a| a.bounds[1] >= px(bottom));
        let split = m + 144;
        rect(split, y + 5, split + 1, bottom - 2, LINE);
        let count = fps.len() as u32;
        let unit = m + if count >= 3 { 88 } else { count * 31 + 5 };
        text(
            m,
            y,
            unit,
            bottom,
            fps,
            if count >= 3 { 2 } else { 5 },
            WHITE,
            Left,
        );
        text(
            unit,
            if shown.is_some() { y } else { y + 14 },
            split - 2,
            if shown.is_some() { y + 23 } else { bottom },
            "FPS",
            1,
            WHITE,
            Left,
        );
        if let Some(v) = shown {
            text(unit, y + 20, split - 1, bottom, &v.text, 7, CYAN, Left);
        }
        let mid = y + look.row;
        text(split + 12, y, r - 90, mid, "Время кадра", 7, DIM, Left);
        text(r - 90, y, r, mid, &labels[2], 1, PINK, Right);
        text(split + 12, mid, r - 90, bottom, "1% low", 7, DIM, Left);
        if let Some(graph) = panel.rows.get(2) {
            if let Some(low) = graph.spans.first() {
                text(r - 90, mid, r, bottom, &low.text, 1, WHITE, Right);
            }
            if let Band::Bars(bars) = &graph.band {
                let base = bottom + 2 * look.row;
                rect(m, bottom, r, base, BASE);
                let mut prev = None;
                for x in m..r {
                    if bars.is_empty() {
                        break;
                    }
                    let t = (x - m) as f32 / (r - m - 1) as f32 * (bars.len() - 1) as f32;
                    let i = t as usize;
                    let a = bars[i].0 as f32;
                    let b = bars[(i + 1).min(bars.len() - 1)].0 as f32;
                    let point = base - 4 - ((a + (b - a) * t.fract()) * 0.14) as u32;
                    for j in point..base {
                        rect(
                            x,
                            j,
                            x + 1,
                            j + 1,
                            blend(BASE, PINK, 0.38 * (base - j) as f32 / (base - point) as f32),
                        );
                    }
                    let last = prev.unwrap_or(point);
                    rect(x, point.min(last), x + 1, point.max(last) + 2, PINK);
                    prev = Some(point);
                }
            }
        }
    }
    let mut y = end;
    let mut offset = 0;
    for row in panel.rows.iter().skip(1) {
        let b = y + row_height(&row.band, look);
        let n = if matches!(row.band, Band::Bars(_) | Band::Meter { .. })
            || (compact && row.band == Band::Head)
        {
            0
        } else {
            row.spans.len()
        };
        let Some(items) = runs.get_mut(offset..offset + n) else {
            return;
        };
        offset += n;
        match &row.band {
            Band::Tabs { active } if n > 0 => {
                rect(m, y, r, b, [39, 29, 55]);
                let tab = (r - m) / n as u32;
                let x = m + tab * (*active as u32);
                rect(x + tab / 5, b - 3, x + tab - tab / 5, b, PINK);
                for (i, item) in items.iter_mut().enumerate() {
                    item.colour = if i == *active { PINK } else { DIM };
                    item.style = if i == *active { 6 } else { 0 };
                }
            }
            Band::Selected if menu => {
                for x in m / 2..w - m / 2 {
                    rect(
                        x,
                        y,
                        x + 1,
                        b,
                        blend([97, 29, 69], [46, 27, 56], x as f32 / w as f32),
                    );
                }
                if let Some(value) = items.get_mut(1).filter(|_| !labels[1].is_empty()) {
                    value.text = &labels[1];
                    value.colour = PINK;
                }
            }
            Band::Tiles { labels } => {
                rect(m, y, r, b, [43, 31, 59]);
                for i in 1..3 {
                    let x = m + i * (r - m) / 3;
                    rect(
                        x,
                        y + if *labels { 4 } else { 0 },
                        x + 1,
                        b - if *labels { 0 } else { 4 },
                        [82, 63, 105],
                    );
                }
                for item in items {
                    item.colour = if *labels { DIM } else { WHITE };
                    item.style = if *labels { 7 } else { 1 };
                }
            }
            Band::Plain if shader && n == 1 && row.spans[0].tone == Tone::Text => {
                let item = &mut items[0];
                item.bounds[0] = px(m + 27);
                item.style = 1;
                // Cache reads and compilation can run concurrently.
                let colour = if y == end
                    && panel
                        .rows
                        .get(2)
                        .is_some_and(|s| s.spans.len() == 1 && s.spans[0].tone == Tone::Text)
                {
                    CYAN
                } else {
                    PINK
                };
                for dx in -8i32..=8 {
                    for dy in -8i32..=8 {
                        let d = dx * dx + dy * dy;
                        if (25..=56).contains(&d) {
                            let x = (m as i32 + 10 + dx) as u32;
                            let yy = y + ((look.row / 2) as i32 + dy) as u32;
                            rect(x, yy, x + 1, yy + 1, if dx < 0 && dy < 0 { LINE } else { colour });
                        }
                    }
                }
            }
            Band::Plain if shader && n == 2 => {
                if let Some(v) = labels.first().filter(|s| !s.is_empty()) {
                    items[1].text = v;
                    items[1].bounds[0] = px(m + 90);
                    items[1].align = Right;
                    items[1].colour = WHITE;
                }
            }
            Band::Meter { parts, .. } if shader => {
                let length = parts.first().map_or(0, |p| u32::from(p.0) * (r - m) / 65535);
                for x in 0..r - m {
                    let t = x as f32 / length.max(1) as f32;
                    let col = if x >= length {
                        LINE
                    } else if t < 0.5 {
                        blend(CYAN, [117, 86, 255], t * 2.0)
                    } else {
                        blend([117, 86, 255], PINK, t * 2.0 - 1.0)
                    };
                    let inset = match x.min(r - m - x - 1) {
                        0 => 3,
                        1 => 1,
                        _ => 0,
                    };
                    rect(m + x, y + 2 + inset, m + x + 1, b + 3 - inset, col);
                }
            }
            Band::Plain if compact && n == 2 && row.spans[0].text == "Компиляция шейдеров" =>
            {
                rect(m + 2, y + 9, m + 9, y + 16, [255, 173, 54]);
                items[0].bounds[0] = px(m + 18);
                items[1].colour = [255, 181, 70];
            }
            _ => {}
        }
        y = b;
    }
    runs.extend(extra);
}
