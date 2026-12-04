export const LENGTH_UNITS = ["px", "pt", "dp", "sp", "epx", "rem"] as const;
export type LengthUnit = (typeof LENGTH_UNITS)[number];

export type UnitSettings = {
  /** Root font size in CSS px, for rem. */
  rootPx: number;
  /** Android font scale, for sp. */
  fontScale: number;
};

/** CSS px, pt, dp and epx are each one logical unit at 1x, which is how design tools hand them off. */
function logicalPerUnit(unit: LengthUnit, { rootPx, fontScale }: UnitSettings) {
  if (unit === "rem") return rootPx;
  if (unit === "sp") return fontScale;
  return 1;
}

export function toLogical(value: number, unit: LengthUnit, settings: UnitSettings) {
  return value * logicalPerUnit(unit, settings);
}

export function fromLogical(logical: number, unit: LengthUnit, settings: UnitSettings) {
  return logical / logicalPerUnit(unit, settings);
}

export const DENSITIES = [
  { platform: "iOS", scales: [["@1x", 1], ["@2x", 2], ["@3x", 3]] },
  { platform: "Android", scales: [["mdpi", 1], ["hdpi", 1.5], ["xhdpi", 2], ["xxhdpi", 3], ["xxxhdpi", 4]] },
  { platform: "Windows", scales: [["100%", 1], ["125%", 1.25], ["150%", 1.5], ["200%", 2]] },
] as const;

export type TargetRule = {
  id: string;
  name: string;
  /** The size to design for, in logical units. */
  recommended: number;
  /** The floor, where the guideline publishes one below its recommendation. */
  minimum?: number;
  unit: "px" | "pt" | "dp" | "epx";
  source: string;
};

const APPLE = "https://developer.apple.com/design/human-interface-guidelines/accessibility";

export const TARGET_RULES: TargetRule[] = [
  {
    id: "wcagAA",
    name: "WCAG 2.2 AA (2.5.8)",
    recommended: 24,
    unit: "px",
    source: "https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html",
  },
  {
    id: "wcagAAA",
    name: "WCAG 2.2 AAA (2.5.5)",
    recommended: 44,
    unit: "px",
    source: "https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html",
  },
  { id: "ios", name: "iOS / iPadOS", recommended: 44, minimum: 28, unit: "pt", source: APPLE },
  { id: "macos", name: "macOS", recommended: 28, minimum: 20, unit: "pt", source: APPLE },
  { id: "watchos", name: "watchOS", recommended: 44, minimum: 28, unit: "pt", source: APPLE },
  { id: "visionos", name: "visionOS", recommended: 60, minimum: 28, unit: "pt", source: APPLE },
  { id: "tvos", name: "tvOS", recommended: 66, minimum: 56, unit: "pt", source: APPLE },
  {
    id: "android",
    name: "Android",
    recommended: 48,
    unit: "dp",
    source: "https://developer.android.com/guide/topics/ui/accessibility/apps",
  },
  {
    id: "windows",
    name: "Windows",
    recommended: 40,
    unit: "epx",
    source: "https://learn.microsoft.com/en-us/windows/apps/design/input/guidelines-for-targeting",
  },
];

export type TargetVerdict = "pass" | "minimum" | "fail";

/** Both sides of a target must reach the size, so the shorter one decides. */
export function judgeTarget(width: number, height: number, rule: TargetRule): TargetVerdict {
  const side = Math.min(width, height);
  if (side >= rule.recommended) return "pass";
  if (rule.minimum !== undefined && side >= rule.minimum) return "minimum";
  return "fail";
}

export function formatNumber(n: number) {
  return String(Math.round(n * 1000) / 1000);
}
