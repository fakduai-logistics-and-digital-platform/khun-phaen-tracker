export type Rgb = { r: number; g: number; b: number };

/** WCAG 2.x minimum contrast ratios. */
export const WCAG_LEVELS = [
  { id: "aaNormal", ratio: 4.5 },
  { id: "aaLarge", ratio: 3 },
  { id: "aaaNormal", ratio: 7 },
  { id: "aaaLarge", ratio: 4.5 },
  { id: "ui", ratio: 3 },
] as const;
export type WcagLevelId = (typeof WCAG_LEVELS)[number]["id"];

const clamp = (n: number, min = 0, max = 255) => Math.min(max, Math.max(min, n));

/** Accepts #rgb, #rrggbb, rgb(r, g, b) and r g b; anything else is null. */
export function parseColor(input: string): Rgb | null {
  const s = input.trim().toLowerCase();
  const hex = s.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join("") : hex[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  const rgb = s.match(/^(?:rgba?\()?\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+[\d.]+%?)?\s*\)?$/);
  if (rgb) {
    const [r, g, b] = rgb.slice(1, 4).map(Number);
    if ([r, g, b].every((n) => n <= 255)) return { r, g, b };
  }
  return null;
}

export function toHex({ r, g, b }: Rgb) {
  return `#${[r, g, b].map((n) => Math.round(clamp(n)).toString(16).padStart(2, "0")).join("")}`;
}

function channel(c: number) {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance. */
export function luminance({ r, g, b }: Rgb) {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function toHsl({ r, g, b }: Rgb) {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rn ? ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6 : max === gn ? ((bn - rn) / d + 2) / 6 : ((rn - gn) / d + 4) / 6;
  return { h, s, l };
}

function fromHsl({ h, s, l }: { h: number; s: number; l: number }): Rgb {
  if (s === 0) return { r: l * 255, g: l * 255, b: l * 255 };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return { r: hue(h + 1 / 3) * 255, g: hue(h) * 255, b: hue(h - 1 / 3) * 255 };
}

/**
 * The colour closest in lightness to `color` (same hue and saturation) that reaches `target` against `against`,
 * or null when no lightness of that hue gets there.
 */
export function nearestPassing(color: Rgb, against: Rgb, target: number): Rgb | null {
  if (contrastRatio(color, against) >= target) return color;
  const hsl = toHsl(color);
  for (let step = 0.005; step <= 1; step += 0.005) {
    for (const l of [hsl.l - step, hsl.l + step]) {
      if (l < 0 || l > 1) continue;
      const candidate = fromHsl({ ...hsl, l });
      const rounded = parseColor(toHex(candidate))!;
      if (contrastRatio(rounded, against) >= target) return rounded;
    }
  }
  return null;
}
