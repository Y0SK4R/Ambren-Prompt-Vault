//! Reads the text in a picture, on the device itself. Two small models from PaddleOCR do the work:
//! one finds the lines, the other reads them. Nothing is sent anywhere, and the picture isn't kept.

use rten::{Model, ValueOrView};
use rten_tensor::{prelude::*, NdTensor, NdTensorView};

/// The letters the reading model knows, in its own order. Before them comes "nothing", after them the space.
const LETTERS: &str = include_str!("../read/letters.txt");
/// The picture is looked at in this size to find the lines, and read in its own size after that.
const LOOK: f32 = 1280.0;
const HIGH: usize = 48; // of a line, for the reading model
const LONGEST: usize = 2400;

/// Three bytes a pixel: red, green, blue.
pub struct Picture {
    pub width: usize,
    pub height: usize,
    pub pixels: Vec<u8>,
}

pub struct Reader {
    find: Model,
    read: Model,
    letters: Vec<char>,
}

/// A piece of text and where it is, straightened: `left` and `right` along the line, `middle` across it.
#[derive(Clone, Debug)]
struct Piece {
    text: String,
    left: f32,
    right: f32,
    middle: f32,
    height: f32,
}

impl Picture {
    /// A part of the picture in another size. `at` is the middle, `along` and `down` are the steps
    /// for one new pixel. Several points are taken together when it gets smaller.
    fn part(&self, at: (f32, f32), along: (f32, f32), down: (f32, f32), w: usize, h: usize, mut put: impl FnMut(usize, usize, [f32; 3])) {
        let many = along.0.hypot(along.1).max(down.0.hypot(down.1)).ceil().clamp(1.0, 6.0) as usize;
        let (mx, my) = (self.width as f32 - 1.0, self.height as f32 - 1.0);
        for y in 0..h {
            for x in 0..w {
                let mut sum = [0.0; 3];
                for i in 0..many * many {
                    let spot = |k: usize| (k as f32 + 0.5) / many as f32;
                    let a = x as f32 + spot(i % many) - w as f32 / 2.0;
                    let b = y as f32 + spot(i / many) - h as f32 / 2.0;
                    let px = (at.0 + a * along.0 + b * down.0 - 0.5).clamp(0.0, mx);
                    let py = (at.1 + a * along.1 + b * down.1 - 0.5).clamp(0.0, my);
                    let (x0, y0) = (px as usize, py as usize);
                    let (x1, y1) = ((x0 + 1).min(self.width - 1), (y0 + 1).min(self.height - 1));
                    let (fx, fy) = (px - x0 as f32, py - y0 as f32);
                    for (c, s) in sum.iter_mut().enumerate() {
                        let v = |x: usize, y: usize| self.pixels[(y * self.width + x) * 3 + c] as f32;
                        *s += (v(x0, y0) * (1.0 - fx) + v(x1, y0) * fx) * (1.0 - fy) + (v(x0, y1) * (1.0 - fx) + v(x1, y1) * fx) * fy;
                    }
                }
                put(x, y, sum.map(|s| s / (many * many) as f32 / 255.0));
            }
        }
    }
}

impl Reader {
    pub fn new() -> Result<Reader, String> {
        let load = |bytes| Model::load_static_slice(bytes).map_err(|e| e.to_string());
        let letters = LETTERS.lines().filter_map(|l| l.chars().next()).chain([' ']).collect();
        Ok(Reader { find: load(include_bytes!("../read/lines.onnx"))?, read: load(include_bytes!("../read/letters.onnx"))?, letters })
    }

    /// The text in the picture, with lines that only broke off at the edge made whole. '' when there's none.
    pub fn text(&self, picture: &Picture) -> Result<String, String> {
        if picture.width < 8 || picture.height < 8 || picture.pixels.len() != picture.width * picture.height * 3 {
            return Err("That picture can’t be read.".into());
        }
        let lines = self.lines(picture)?;
        // The picture may be slanted, so everything's measured along the direction most text has.
        let mut slants: Vec<(f32, f32)> = lines.iter().map(|l| (l.slant, l.width)).collect();
        slants.sort_by(|a, b| a.0.total_cmp(&b.0));
        let half = slants.iter().map(|s| s.1).sum::<f32>() / 2.0;
        let mut so_far = 0.0;
        let slant = slants.iter().find(|s| { so_far += s.1; so_far >= half }).map_or(0.0, |s| s.0);
        let (sin, cos) = slant.sin_cos();
        let mut pieces = Vec::new();
        for l in &lines {
            let text = self.one(picture, l)?;
            if text.is_empty() {
                continue;
            }
            let (along, across) = (l.x * cos + l.y * sin, l.y * cos - l.x * sin);
            pieces.push(Piece { text, left: along - l.width / 2.0, right: along + l.width / 2.0, middle: across, height: l.height });
        }
        Ok(lay_out(pieces))
    }

    fn lines(&self, p: &Picture) -> Result<Vec<Line>, String> {
        let long = p.width.max(p.height) as f32;
        let scale = (LOOK / long).min(2.0);
        let size = |v: usize| ((v as f32 * scale / 32.0).round() as usize).max(1) * 32;
        let (w, h) = (size(p.width), size(p.height));
        let (sx, sy) = (p.width as f32 / w as f32, p.height as f32 / h as f32);
        let mut input = NdTensor::<f32, 4>::zeros([1, 3, h, w]);
        p.part((p.width as f32 / 2.0, p.height as f32 / 2.0), (sx, 0.0), (0.0, sy), w, h, |x, y, [r, g, b]| {
            input[[0, 0, y, x]] = (b - 0.485) / 0.229;
            input[[0, 1, y, x]] = (g - 0.456) / 0.224;
            input[[0, 2, y, x]] = (r - 0.406) / 0.225;
        });
        let out = self.find.run_one(ValueOrView::from(input.view()), None).map_err(|e| e.to_string())?;
        let out: NdTensor<f32, 4> = out.try_into().map_err(|_| "The lines can’t be found.")?;
        let sure: NdTensorView<f32, 2> = out.slice((0, 0));
        Ok(shapes(&sure).iter().filter_map(|s| Line::from(s, sx, sy)).collect())
    }

    /// What one line says.
    fn one(&self, p: &Picture, l: &Line) -> Result<String, String> {
        let step = l.height / HIGH as f32;
        let w = ((l.width / step).ceil() as usize).clamp(HIGH, LONGEST);
        let along = l.width.max(step * HIGH as f32) / w as f32;
        let (sin, cos) = l.slant.sin_cos();
        let mut input = NdTensor::<f32, 4>::zeros([1, 3, HIGH, w]);
        p.part((l.x, l.y), (cos * along, sin * along), (-sin * step, cos * step), w, HIGH, |x, y, [r, g, b]| {
            for (c, v) in [b, g, r].into_iter().enumerate() {
                input[[0, c, y, x]] = v * 2.0 - 1.0;
            }
        });
        let out = self.read.run_one(ValueOrView::from(input.view()), None).map_err(|e| e.to_string())?;
        let out: NdTensor<f32, 3> = out.try_into().map_err(|_| "The text can’t be read.")?;
        let (mut text, mut before, mut sure, mut many) = (String::new(), 0, 0.0, 0);
        for t in 0..out.size(1) {
            let (best, p) = (0..out.size(2)).map(|i| (i, out[[0, t, i]])).max_by(|a, b| a.1.total_cmp(&b.1)).unwrap_or((0, 0.0));
            if best != 0 && best != before {
                text.extend(self.letters.get(best - 1));
                sure += p;
                many += 1;
            }
            before = best;
        }
        // Pictures and patterns give letters too, but never with much certainty.
        Ok(if many > 0 && sure / many as f32 > 0.6 { text.trim().to_string() } else { String::new() })
    }
}

/// Where a line is in the picture: its middle, its size, and how far it leans.
struct Line {
    x: f32,
    y: f32,
    width: f32,
    height: f32,
    slant: f32,
}

/// What the model marked in one go: the ends of each row, and how sure it was of it all.
struct Shape {
    edge: Vec<(f32, f32)>,
    sure: f32,
}

/// Everything marked, one shape for each part that hangs together.
fn shapes(sure: &NdTensorView<f32, 2>) -> Vec<Shape> {
    let (h, w) = (sure.size(0), sure.size(1));
    let mut open: Vec<bool> = sure.iter().map(|v| *v > 0.3).collect();
    let mut found = Vec::new();
    for start in 0..open.len() {
        if !std::mem::take(&mut open[start]) {
            continue;
        }
        let (mut todo, mut sum, mut many) = (vec![start], 0.0, 0);
        let mut rows = std::collections::BTreeMap::new();
        while let Some(at) = todo.pop() {
            let (x, y) = (at % w, at / w);
            sum += sure[[y, x]];
            many += 1;
            let row = rows.entry(y).or_insert((x, x));
            *row = (row.0.min(x), row.1.max(x));
            for (nx, ny) in [(x.wrapping_sub(1), y), (x + 1, y), (x, y.wrapping_sub(1)), (x, y + 1)] {
                if nx < w && ny < h && std::mem::take(&mut open[ny * w + nx]) {
                    todo.push(ny * w + nx);
                }
            }
        }
        if many > 12 {
            let corners = |(y, (a, b)): (usize, (usize, usize))| {
                let (a, b, y) = (a as f32, b as f32 + 1.0, y as f32);
                [(a, y), (b, y), (a, y + 1.0), (b, y + 1.0)]
            };
            found.push(Shape { edge: rows.into_iter().flat_map(corners).collect(), sure: sum / many as f32 });
        }
    }
    found
}

/// The outside of a group of points, going around (Andrew's monotone chain).
fn around(points: &[(f32, f32)]) -> Vec<(f32, f32)> {
    let mut all = points.to_vec();
    all.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.total_cmp(&b.1)));
    let half = |points: &mut dyn Iterator<Item = &(f32, f32)>| {
        let mut out: Vec<(f32, f32)> = Vec::new();
        for &p in points {
            while let [.., a, b] = out[..] {
                if (b.0 - a.0) * (p.1 - a.1) - (b.1 - a.1) * (p.0 - a.0) > 0.0 {
                    break;
                }
                out.pop();
            }
            out.push(p);
        }
        out.pop();
        out
    };
    let mut out = half(&mut all.iter());
    out.extend(half(&mut all.iter().rev()));
    out
}

impl Line {
    fn from(shape: &Shape, sx: f32, sy: f32) -> Option<Line> {
        if shape.sure < 0.6 {
            return None;
        }
        // The smallest box around it has one side along the outside.
        let outside = around(&shape.edge);
        let mut best: Option<(f32, [f32; 4], (f32, f32))> = None;
        for (i, a) in outside.iter().enumerate() {
            let b = outside[(i + 1) % outside.len()];
            let long = (b.0 - a.0).hypot(b.1 - a.1);
            if long == 0.0 {
                continue;
            }
            let (ux, uy) = ((b.0 - a.0) / long, (b.1 - a.1) / long);
            let mut size = [f32::MAX, f32::MIN, f32::MAX, f32::MIN];
            for p in &outside {
                let (u, v) = (p.0 * ux + p.1 * uy, p.1 * ux - p.0 * uy);
                size = [size[0].min(u), size[1].max(u), size[2].min(v), size[3].max(v)];
            }
            let area = (size[1] - size[0]) * (size[3] - size[2]);
            if best.is_none_or(|b| area < b.0) {
                best = Some((area, size, (ux, uy)));
            }
        }
        let (_, [u0, u1, v0, v1], (ux, uy)) = best?;
        let (u, v) = ((u0 + u1) / 2.0, (v0 + v1) / 2.0);
        let (cx, cy) = (u * ux - v * uy, u * uy + v * ux);
        // The side that runs most from left to right is the direction of the text.
        let (mut ax, mut ay, mut long, mut short) = (ux, uy, u1 - u0, v1 - v0);
        if ax.abs() < ay.abs() {
            (ax, ay, long, short) = (-uy, ux, v1 - v0, u1 - u0);
        }
        if ax < 0.0 {
            (ax, ay) = (-ax, -ay);
        }
        if short < 3.0 {
            return None;
        }
        // The model marks the heart of a line. This much belongs around it.
        let around = long * short * 1.6 / (2.0 * (long + short));
        let (long, short) = (long + 2.0 * around, short + 2.0 * around);
        let (dx, dy) = (ax * sx, ay * sy);
        Some(Line { x: cx * sx, y: cy * sy, width: long * dx.hypot(dy), height: short * (ay * sx).hypot(ax * sy), slant: dy.atan2(dx) })
    }
}

/// Puts the pieces in order, and makes sentences whole that only broke off at the edge.
fn lay_out(mut pieces: Vec<Piece>) -> String {
    pieces.sort_by(|a, b| a.middle.total_cmp(&b.middle));
    let mut rows: Vec<Vec<Piece>> = Vec::new();
    for p in pieces {
        let same = rows.iter_mut().rev().take(3).find(|r| r.iter().any(|q| (q.middle - p.middle).abs() < 0.4 * q.height.min(p.height) && (p.left > q.right - q.height || p.right < q.left + q.height)));
        match same {
            Some(row) => row.push(p),
            None => rows.push(vec![p]),
        }
    }
    let rows: Vec<Piece> = rows
        .into_iter()
        .map(|mut row| {
            row.sort_by(|a, b| a.left.total_cmp(&b.left));
            let text = row.iter().map(|p| p.text.as_str()).collect::<Vec<_>>().join(" ");
            let n = row.len() as f32;
            Piece {
                text,
                left: row[0].left,
                right: row.iter().fold(f32::MIN, |m, p| m.max(p.right)),
                middle: row.iter().map(|p| p.middle).sum::<f32>() / n,
                height: row.iter().fold(0.0, |m, p| p.height.max(m)),
            }
        })
        .collect();
    let mut out = String::new();
    for (i, row) in rows.iter().enumerate() {
        if i > 0 {
            let before = &rows[i - 1];
            let gap = row.middle - before.middle;
            let high = row.height.min(before.height);
            let alike = row.height.max(before.height) < 1.35 * high;
            let new_block = gap > 2.1 * high;
            // Lines above and below that belong together say how wide the text could be.
            let edge = rows.iter().filter(|r| r.height.max(high) < 1.5 * r.height.min(high) && (r.left - row.left).abs() < 6.0 * high).fold(0.0, |m: f32, r| m.max(r.right));
            let letter = (before.right - before.left) / before.text.chars().count().max(1) as f32;
            let word = row.text.split(' ').next().unwrap_or("").chars().count() as f32 * letter;
            let broke_off = before.right + letter + word > edge - 0.5 * letter;
            let from_left = row.left > before.left - 1.2 * high && row.left < before.left + 2.5 * high;
            if alike && !new_block && broke_off && from_left && !starts_list(&row.text) {
                out.push(' ');
            } else {
                out.push_str(if new_block { "\n\n" } else { "\n" });
            }
        }
        out.push_str(&tidy(&row.text));
    }
    out
}

/// A sign in front of a line that makes it a point of its own.
fn starts_list(text: &str) -> bool {
    let first = text.split(' ').next().unwrap_or("");
    let number = first.trim_end_matches(['.', ')']);
    text.starts_with(['•', '●', '▪', '◦', '-', '–', '*', '✓', '☑', '□', '·', '∙', '⋅'])
        || (number.len() < first.len() && !number.is_empty() && number.len() < 3 && number.bytes().all(|b| b.is_ascii_digit()))
}

/// Round signs in front of a line become the list the app knows.
fn tidy(text: &str) -> String {
    match text.strip_prefix(['•', '●', '▪', '◦', '·', '∙', '⋅']) {
        Some(rest) if !rest.trim().is_empty() => format!("- {}", rest.trim()),
        _ => text.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(file: &str) -> String {
        let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("read/test").join(file);
        let image = image::open(at).unwrap().into_rgb8();
        let picture = Picture { width: image.width() as usize, height: image.height() as usize, pixels: image.into_raw() };
        Reader::new().unwrap().text(&picture).unwrap()
    }

    const PROMPT: &str = "Rewrite the text below so that it's clear, friendly and at most 200 words.";

    #[test]
    fn a_screenshot() {
        let text = read("screen.png");
        assert!(text.starts_with("Prompt for a blog post\n") && text.contains(PROMPT), "{text}");
        assert!(text.contains("\n- Keep the {{tone}} the same.\n") && text.contains("https://example.com/tips?id=42"), "{text}");
    }

    #[test]
    fn a_slanted_photo_of_a_page() {
        let text = read("photo.png");
        assert!(text.contains(PROMPT) && text.contains("{{tone}}") && text.contains("End with 1 question for the reader."), "{text}");
    }

    #[test]
    fn letters_with_accents() {
        let text = read("accents.png");
        assert!(text.contains("waarin je één vraag stelt. Gebruik géén moeilijke woorden"), "{text}");
        assert!(text.contains("Überprüfe die Größe für das Mädchen.") && text.contains("Écris une réponse à l'élève."), "{text}");
    }

    #[test]
    fn nothing_to_read() {
        let reader = Reader::new().unwrap();
        let plain = |v: u8| Picture { width: 300, height: 200, pixels: vec![v; 300 * 200 * 3] };
        assert_eq!(reader.text(&plain(255)).unwrap(), "");
        assert_eq!(reader.text(&plain(0)).unwrap(), "");
        assert!(reader.text(&Picture { width: 300, height: 200, pixels: vec![0; 9] }).is_err());
        assert_eq!(reader.letters.len() + 1, 838, "as many as the model tells apart");
    }
}
