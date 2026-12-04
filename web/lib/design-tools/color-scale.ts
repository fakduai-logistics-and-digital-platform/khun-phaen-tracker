import { contrastRatio, parseColor, toHex, type Rgb } from "./contrast.ts";

export const SCALE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
export type ScaleStep = (typeof SCALE_STEPS)[number];

export type Oklch = { l: number; c: number; h: number };
export type Swatch = { step: ScaleStep; hex: string; oklch: Oklch };
export type Palette = { name: string; swatches: Swatch[]; baseStep: ScaleStep | null };

const LIGHTNESS = [0.975, 0.94, 0.885, 0.81, 0.715, 0.63, 0.545, 0.47, 0.4, 0.33, 0.25];
/** Share of the base chroma per step: the ends of a scale cannot hold as much colour as the middle. */
const CHROMA = [0.15, 0.3, 0.55, 0.78, 0.94, 1, 1, 0.92, 0.8, 0.66, 0.48];
const NEUTRAL_CHROMA = 0.012;

const toLinear = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const toGamma = (c: number) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function rgbToOklch({ r, g, b }: Rgb): Oklch {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const c = Math.hypot(A, B);
  // Greys have no meaningful hue; rounding noise would otherwise pick one at random.
  if (c < 0.0001) return { l: L, c: 0, h: 0 };
  return { l: L, c, h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

function oklchToLinear({ l: L, c, h }: Oklch) {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

const inGamut = (rgb: number[]) => rgb.every((v) => v >= -0.0001 && v <= 1.0001);

/** Lowers chroma, keeping lightness and hue, until the colour exists in sRGB. */
export function fitToSrgb(color: Oklch): Oklch {
  if (inGamut(oklchToLinear(color))) return color;
  let low = 0;
  let high = color.c;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (inGamut(oklchToLinear({ ...color, c: mid }))) low = mid;
    else high = mid;
  }
  return { ...color, c: low };
}

export function oklchToRgb(color: Oklch): Rgb {
  const [r, g, b] = oklchToLinear(fitToSrgb(color)).map((v) => toGamma(Math.min(1, Math.max(0, v))));
  return { r, g, b };
}

function swatch(step: ScaleStep, color: Oklch): Swatch {
  const fitted = fitToSrgb(color);
  return { step, hex: toHex(oklchToRgb(fitted)), oklch: fitted };
}

/** An 11-step scale in which the step nearest in lightness to `base` is exactly `base`. */
export function generatePalette(name: string, base: Rgb): Palette {
  const source = rgbToOklch(base);
  let anchor = 0;
  LIGHTNESS.forEach((l, i) => {
    if (Math.abs(l - source.l) < Math.abs(LIGHTNESS[anchor] - source.l)) anchor = i;
  });
  const peak = source.c / CHROMA[anchor];
  const swatches = SCALE_STEPS.map((step, i) =>
    i === anchor
      ? { step, hex: toHex(base), oklch: source }
      : swatch(step, { l: LIGHTNESS[i], c: peak * CHROMA[i], h: source.h }),
  );
  return { name, swatches, baseStep: SCALE_STEPS[anchor] };
}

/** Greys tinted toward `hue`, for backgrounds and text. */
export function neutralPalette(name: string, base: Rgb): Palette {
  const { c, h } = rgbToOklch(base);
  const tint = Math.min(c, NEUTRAL_CHROMA);
  return { name, swatches: SCALE_STEPS.map((step, i) => swatch(step, { l: LIGHTNESS[i], c: tint, h })), baseStep: null };
}

/** Lower-case ASCII with hyphens, safe in CSS, token paths and (once cased) code identifiers. */
export function tokenName(input: string) {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) return "color";
  return /^[0-9]/.test(slug) ? `c-${slug}` : slug;
}

/** One palette per usable colour, plus a neutral derived from the first unless the user supplies their own. */
export function buildPalettes(colors: { name: string; value: string }[]): Palette[] {
  const taken = new Set<string>();
  const unique = (wanted: string) => {
    let name = wanted;
    for (let n = 2; taken.has(name); n++) name = `${wanted}-${n}`;
    taken.add(name);
    return name;
  };
  const valid = colors.flatMap(({ name, value }) => {
    const rgb = parseColor(value);
    return rgb ? [{ name: unique(tokenName(name)), rgb }] : [];
  });
  if (valid.length === 0) return [];
  const palettes = valid.map(({ name, rgb }) => generatePalette(name, rgb));
  if (!taken.has("neutral")) palettes.push(neutralPalette("neutral", valid[0].rgb));
  return palettes;
}

export const SEMANTIC_ROLES = ["background", "text", "muted-text", "primary", "on-primary"] as const;
export type SemanticRole = (typeof SEMANTIC_ROLES)[number];
export type Reference = { palette: string; step: ScaleStep; hex: string };
export type Theme = Record<SemanticRole, Reference>;
export const THEME_NAMES = ["light", "dark"] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

function pick(palette: Palette, step: ScaleStep): Reference {
  return { palette: palette.name, step, hex: palette.swatches[SCALE_STEPS.indexOf(step)].hex };
}

export function ratioBetween(a: string, b: string) {
  return contrastRatio(parseColor(a)!, parseColor(b)!);
}

/** Light and dark roles drawn from the first palette and the neutral one. */
export function buildThemes(palettes: Palette[]): Record<ThemeName, Theme> {
  const primary = palettes[0];
  const neutral = palettes.find((p) => p.name === "neutral")!;
  const theme = (background: ScaleStep, text: ScaleStep, muted: ScaleStep, candidates: ScaleStep[]): Theme => {
    const bg = pick(neutral, background);
    const options = candidates.map((step) => pick(primary, step));
    const accent = options.find((o) => ratioBetween(o.hex, bg.hex) >= 4.5) ?? options[options.length - 1];
    const [first, second] = [pick(neutral, 50), pick(neutral, 950)];
    return {
      background: bg,
      text: pick(neutral, text),
      "muted-text": pick(neutral, muted),
      primary: accent,
      "on-primary": ratioBetween(first.hex, accent.hex) >= ratioBetween(second.hex, accent.hex) ? first : second,
    };
  };
  return {
    light: theme(50, 900, 700, [600, 700, 800, 900]),
    dark: theme(950, 50, 300, [400, 300, 200, 100]),
  };
}

export const THEME_PAIRS: { foreground: SemanticRole; background: SemanticRole }[] = [
  { foreground: "text", background: "background" },
  { foreground: "muted-text", background: "background" },
  { foreground: "primary", background: "background" },
  { foreground: "on-primary", background: "primary" },
];
