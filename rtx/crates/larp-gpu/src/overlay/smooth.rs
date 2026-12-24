//! Windows vector fonts for the in-game display. The pixel font in the parent
//! remains a fallback when a device context cannot be created.
use std::ffi::c_void;
use std::ptr::null_mut;

type Handle = *mut c_void;
#[repr(C)]
struct BitmapInfo {
    size: u32, width: i32, height: i32, planes: u16, depth: u16,
    compression: u32, bytes: u32, xppm: i32, yppm: i32,
    colours: u32, important: u32, first_colour: u32,
}
#[repr(C)]
struct Rect { left: i32, top: i32, right: i32, bottom: i32 }

#[link(name = "gdi32")]
unsafe extern "system" {
    fn CreateCompatibleDC(dc: Handle) -> Handle;
    fn DeleteDC(dc: Handle) -> i32;
    fn CreateDIBSection(dc: Handle, info: *const BitmapInfo, usage: u32, bits: *mut Handle,
        section: Handle, offset: u32) -> Handle;
    fn SelectObject(dc: Handle, object: Handle) -> Handle;
    fn DeleteObject(object: Handle) -> i32;
    fn CreateFontW(height: i32, width: i32, escapement: i32, orientation: i32, weight: i32,
        italic: u32, underline: u32, strikeout: u32, charset: u32, out_precision: u32,
        clip_precision: u32, quality: u32, pitch_and_family: u32, face: *const u16) -> Handle;
    fn SetBkMode(dc: Handle, mode: i32) -> i32;
    fn SetTextColor(dc: Handle, color: u32) -> u32;
    fn GdiFlush() -> i32;
}
#[link(name = "user32")]
unsafe extern "system" {
    fn DrawTextW(dc: Handle, text: *const u16, count: i32, rect: *mut Rect, format: u32) -> i32;
}

#[derive(Clone, Copy)]
pub(super) enum Align { Left, Center, Right }
pub(super) struct Run<'a> {
    pub(super) bounds: [u32; 4],
    pub(super) text: &'a str,
    pub(super) colour: [u8; 3],
    pub(super) style: usize, // normal / semibold / headline
    pub(super) align: Align,
}

pub(super) fn draw(pixels: &mut [[u8; 3]], width: u32, height: u32, scale: f32, runs: &[Run<'_>]) -> bool {
    let (Ok(w), Ok(h)) = (i32::try_from(width), i32::try_from(height)) else { return false; };
    let Some(bytes) = pixels.len().checked_mul(4) else { return false; };
    if w == 0 || h == 0 || bytes > isize::MAX as usize { return false; }
    let desc = BitmapInfo {
        size: 40, width: w, height: -h, planes: 1, depth: 32, compression: 0,
        bytes: 0, xppm: 0, yppm: 0, colours: 0, important: 0, first_colour: 0,
    };
    let face: Vec<u16> = "Segoe UI\0".encode_utf16().collect();
    // Own the DC and all selected GDI objects for this one raster pass.
    // None of these handles survives the call or crosses threads.
    unsafe {
        let dc = CreateCompatibleDC(null_mut());
        if dc.is_null() { return false; }
        let mut bits = null_mut();
        let bitmap = CreateDIBSection(dc, &desc, 0, &mut bits, null_mut(), 0);
        if bitmap.is_null() || bits.is_null() {
            if !bitmap.is_null() { DeleteObject(bitmap); }
            DeleteDC(dc);
            return false;
        }
        let old_bitmap = SelectObject(dc, bitmap);
        if old_bitmap.is_null() || old_bitmap as isize == -1 {
            DeleteObject(bitmap);
            DeleteDC(dc);
            return false;
        }
        let styles = [
            (17.0, 400), (17.0, 600), (35.0, 700), // standard, semibold, large
            (20.0, 900), (17.0, 600),              // italic Ultra wordmark
            (54.0, 800), (21.0, 700), (16.0, 400), (23.0, 800),
        ];
        let count = 1 + runs.iter().map(|run| run.style).max().unwrap_or(0);
        let fonts = styles.into_iter().take(count).enumerate().map(|(index, (size, weight))| {
            let italic = u32::from(matches!(index, 3 | 4));
            CreateFontW(-((size * scale).round() as i32).max(8), 0, 0, 0, weight,
                italic, 0, 0, 1, 0, 0, 4, 0, face.as_ptr())
        }).collect::<Vec<_>>();
        let result = if fonts.iter().all(|f| !f.is_null()) {
            let old_font = SelectObject(dc, fonts[0]);
            if old_font.is_null() || old_font as isize == -1 {
                false
            } else {
                let rgb = bits.cast::<u8>();
                {
                    let dib = std::slice::from_raw_parts_mut(rgb, bytes);
                    for (dst, &[r,g,b]) in dib.chunks_exact_mut(4).zip(pixels.iter()) {
                        dst.copy_from_slice(&[b,g,r,0]);
                    }
                }
                SetBkMode(dc, 1);
                let mut wide = Vec::<u16>::new();
                let mut font_style = 0usize;
                for run in runs {
                    let [left, top, right, bottom] = run.bounds;
                    if left >= right || top >= bottom || run.text.is_empty() { continue; }
                    if font_style != run.style {
                        SelectObject(dc, fonts[run.style]);
                        font_style = run.style;
                    }
                    let mut rect = Rect { left: left as i32, top: top as i32, right: right as i32, bottom: bottom as i32 };
                    let [r,g,b] = run.colour;
                    SetTextColor(dc, u32::from(r) | (u32::from(g) << 8) | (u32::from(b) << 16));
                    wide.clear();
                    wide.extend(run.text.encode_utf16());
                    let alignment = match run.align { Align::Left => 0, Align::Center => 1, Align::Right => 2 };
                    // Single line, vertical centre, literal ampersands and ellipsis on overflow.
                    DrawTextW(dc, wide.as_ptr(), wide.len() as i32, &mut rect, alignment | 4 | 32 | 0x800 | 0x8000);
                }
                GdiFlush();
                let dib = std::slice::from_raw_parts(rgb.cast_const(), bytes);
                for (dst, src) in pixels.iter_mut().zip(dib.chunks_exact(4)) {
                    *dst = [src[2], src[1], src[0]];
                }
                SelectObject(dc, old_font);
                true
            }
        } else { false };
        for font in fonts { if !font.is_null() { DeleteObject(font); } }
        SelectObject(dc, old_bitmap);
        DeleteObject(bitmap);
        DeleteDC(dc);
        result
    }
}