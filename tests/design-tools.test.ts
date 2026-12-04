import { describe, expect, it } from "vitest";
import { buildPalettes, buildThemes, oklchToRgb, rgbToOklch, tokenName, THEME_PAIRS, ratioBetween } from "../web/lib/design-tools/color-scale.ts";
import { parseColor, toHex } from "../web/lib/design-tools/contrast.ts";
import { exportTokens } from "../web/lib/design-tools/token-export.ts";
import { TARGET_RULES, fromLogical, judgeTarget, toLogical } from "../web/lib/design-tools/units.ts";

const settings = { rootPx: 16, fontScale: 1.5 };
const rule = (id: string) => TARGET_RULES.find((r) => r.id === id)!;

describe("units", () => {
  it("converts through logical units", () => {
    expect(toLogical(3, "rem", settings)).toBe(48);
    expect(toLogical(16, "sp", settings)).toBe(24);
    expect(fromLogical(48, "rem", settings)).toBe(3);
    expect(toLogical(44, "pt", settings)).toBe(44);
  });

  it("judges a target by its shorter side", () => {
    expect(judgeTarget(100, 43, rule("ios"))).toBe("minimum");
    expect(judgeTarget(44, 44, rule("ios"))).toBe("pass");
    expect(judgeTarget(100, 27, rule("ios"))).toBe("fail");
    expect(judgeTarget(23.9, 24, rule("wcagAA"))).toBe("fail");
  });
});

describe("colour scale", () => {
  it("round-trips sRGB through OKLCH", () => {
    for (const hex of ["#000000", "#ffffff", "#3b82f6", "#ff0000", "#10b981"]) {
      expect(toHex(oklchToRgb(rgbToOklch(parseColor(hex)!)))).toBe(hex);
    }
  });

  it("keeps the base colour and darkens step by step", () => {
    for (const hex of ["#3b82f6", "#ffff00", "#000000", "#ffffff"]) {
      const [palette] = buildPalettes([{ name: "primary", value: hex }]);
      expect(palette.swatches.find((s) => s.step === palette.baseStep)!.hex).toBe(hex);
      const lightness = palette.swatches.map((s) => s.oklch.l);
      expect(lightness).toEqual([...lightness].sort((a, b) => b - a));
    }
  });

  it("makes safe, unique names and adds a neutral", () => {
    expect(tokenName("Brand {Main}.2")).toBe("brand-main-2");
    expect(tokenName("500")).toBe("c-500");
    expect(tokenName("สีหลัก")).toBe("color");
    const palettes = buildPalettes([
      { name: "a", value: "#3b82f6" },
      { name: "A", value: "#10b981" },
      { name: "broken", value: "nope" },
    ]);
    expect(palettes.map((p) => p.name)).toEqual(["a", "a-2", "neutral"]);
  });

  it("builds themes whose text pairs pass AA", () => {
    for (const hex of ["#3b82f6", "#facc15", "#ef4444", "#111827"]) {
      const themes = buildThemes(buildPalettes([{ name: "primary", value: hex }]));
      for (const theme of Object.values(themes)) {
        for (const pair of THEME_PAIRS) {
          expect(ratioBetween(theme[pair.foreground].hex, theme[pair.background].hex)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});

describe("token export", () => {
  const palettes = buildPalettes([{ name: "brand main", value: "#3b82f6" }]);
  const themes = buildThemes(palettes);

  it("writes DTCG colour tokens with resolvable aliases", () => {
    const file = JSON.parse(exportTokens("dtcg", palettes, themes));
    expect(file.color.$type).toBe("color");
    const value = file.color["brand-main"]["500"].$value;
    expect(value.colorSpace).toBe("oklch");
    expect(value.components).toHaveLength(3);
    for (const mode of [file.light, file.dark]) {
      const [, group, step] = mode.primary.$value.slice(1, -1).split(".");
      expect(file.color[group][step].$value.hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("uses identifiers each platform accepts", () => {
    expect(exportTokens("css", palettes, themes)).toContain("--color-brand-main-500:");
    expect(exportTokens("swift", palettes, themes)).toContain("static let brandMain500 =");
    expect(exportTokens("compose", palettes, themes)).toContain("val BrandMain500 = Color(0xFF");
    expect(exportTokens("xaml", palettes, themes)).toContain('<Color x:Key="BrandMain500">#');
  });
});
