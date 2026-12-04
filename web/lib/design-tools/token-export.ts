import { SEMANTIC_ROLES, THEME_NAMES, type Palette, type Theme, type ThemeName } from "./color-scale.ts";
import { parseColor } from "./contrast.ts";

type Themes = Record<ThemeName, Theme>;

export const EXPORT_FORMATS = [
  { id: "dtcg", label: "DTCG JSON", file: "colors.tokens.json" },
  { id: "css", label: "CSS", file: "tokens.css" },
  { id: "tailwind", label: "Tailwind v4", file: "theme.css" },
  { id: "swift", label: "SwiftUI", file: "ColorTokens.swift" },
  { id: "compose", label: "Compose", file: "ColorTokens.kt" },
  { id: "xaml", label: "XAML", file: "ColorTokens.xaml" },
] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number]["id"];

const round = (n: number, digits = 4) => Number(n.toFixed(digits));
const words = (name: string) => name.split("-");
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const pascal = (name: string) => words(name).map(capital).join("");
const camel = (name: string) => pascal(name).replace(/^./, (c) => c.toLowerCase());
const hexDigits = (hex: string) => hex.slice(1).toUpperCase();

function dtcg(palettes: Palette[], themes: Themes) {
  const color = Object.fromEntries(
    palettes.map((p) => [
      p.name,
      Object.fromEntries(
        p.swatches.map(({ step, hex, oklch }) => {
          // The format excludes 360, which rounding a hue just below it would produce.
          const components = [round(oklch.l), round(oklch.c), round(oklch.h, 3) % 360];
          return [step, { $value: { colorSpace: "oklch", components, alpha: 1, hex } }];
        }),
      ),
    ]),
  );
  const modes = Object.fromEntries(
    THEME_NAMES.map((mode) => [
      mode,
      {
        $type: "color",
        ...Object.fromEntries(
          SEMANTIC_ROLES.map((role) => {
            const { palette, step } = themes[mode][role];
            return [role, { $value: `{color.${palette}.${step}}` }];
          }),
        ),
      },
    ]),
  );
  return `${JSON.stringify({ color: { $type: "color", ...color }, ...modes }, null, 2)}\n`;
}

function scaleLines(palettes: Palette[], indent: string) {
  return palettes
    .flatMap((p) => p.swatches.map((s) => `${indent}--color-${p.name}-${s.step}: ${s.hex};`))
    .join("\n");
}

function roleLines(theme: Theme) {
  return SEMANTIC_ROLES.map((role) => `  --${role}: var(--color-${theme[role].palette}-${theme[role].step});`).join("\n");
}

function css(palettes: Palette[], themes: Themes) {
  return `:root {\n${scaleLines(palettes, "  ")}\n\n${roleLines(themes.light)}\n}\n\n.dark {\n${roleLines(themes.dark)}\n}\n`;
}

function tailwind(palettes: Palette[], themes: Themes) {
  const roles = SEMANTIC_ROLES.map((role) => `  --color-${role}: var(--${role});`).join("\n");
  return `@theme {\n${scaleLines(palettes, "  ")}\n}\n\n:root {\n${roleLines(themes.light)}\n}\n\n.dark {\n${roleLines(themes.dark)}\n}\n\n@theme inline {\n${roles}\n}\n`;
}

function swift(palettes: Palette[], themes: Themes) {
  const color = (hex: string) => {
    const { r, g, b } = parseColor(hex)!;
    const unit = (n: number) => (n / 255).toFixed(4);
    return `Color(.sRGB, red: ${unit(r)}, green: ${unit(g)}, blue: ${unit(b)}, opacity: 1)`;
  };
  const scales = palettes
    .flatMap((p) => p.swatches.map((s) => `    static let ${camel(p.name)}${s.step} = ${color(s.hex)}`))
    .join("\n");
  const modes = THEME_NAMES.map((mode) => {
    const lines = SEMANTIC_ROLES.map((role) => {
      const { palette, step } = themes[mode][role];
      return `        static let ${camel(role)} = ColorTokens.${camel(palette)}${step}`;
    }).join("\n");
    return `    enum ${capital(mode)} {\n${lines}\n    }`;
  }).join("\n\n");
  return `import SwiftUI\n\nenum ColorTokens {\n${scales}\n\n${modes}\n}\n`;
}

function compose(palettes: Palette[], themes: Themes) {
  const scales = palettes
    .flatMap((p) => p.swatches.map((s) => `    val ${pascal(p.name)}${s.step} = Color(0xFF${hexDigits(s.hex)})`))
    .join("\n");
  const modes = THEME_NAMES.map((mode) => {
    const lines = SEMANTIC_ROLES.map((role) => {
      const { palette, step } = themes[mode][role];
      return `    val ${pascal(role)} = ColorTokens.${pascal(palette)}${step}`;
    }).join("\n");
    return `object ${capital(mode)}ColorTokens {\n${lines}\n}`;
  }).join("\n\n");
  return `import androidx.compose.ui.graphics.Color\n\nobject ColorTokens {\n${scales}\n}\n\n${modes}\n`;
}

function xaml(palettes: Palette[], themes: Themes) {
  const scales = palettes
    .flatMap((p) => p.swatches.map((s) => `    <Color x:Key="${pascal(p.name)}${s.step}">#${hexDigits(s.hex)}</Color>`))
    .join("\n");
  const modes = THEME_NAMES.map((mode) => {
    // Theme dictionaries hold their own values: a StaticResource there cannot reliably reach the outer dictionary.
    const lines = SEMANTIC_ROLES.map(
      (role) => `            <SolidColorBrush x:Key="${pascal(role)}Brush" Color="#${hexDigits(themes[mode][role].hex)}" />`,
    ).join("\n");
    return `        <ResourceDictionary x:Key="${capital(mode)}">\n${lines}\n        </ResourceDictionary>`;
  }).join("\n");
  return `<ResourceDictionary\n    xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"\n    xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml">\n${scales}\n\n    <ResourceDictionary.ThemeDictionaries>\n${modes}\n    </ResourceDictionary.ThemeDictionaries>\n</ResourceDictionary>\n`;
}

const EXPORTERS: Record<ExportFormat, (palettes: Palette[], themes: Themes) => string> = {
  dtcg,
  css,
  tailwind,
  swift,
  compose,
  xaml,
};

export function exportTokens(format: ExportFormat, palettes: Palette[], themes: Themes) {
  return EXPORTERS[format](palettes, themes);
}
