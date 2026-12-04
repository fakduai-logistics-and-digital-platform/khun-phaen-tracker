"use client";

import { Check, X } from "lucide-react";
import {
  THEME_NAMES,
  THEME_PAIRS,
  ratioBetween,
  type Palette,
  type Theme,
  type ThemeName,
} from "@/lib/design-tools/color-scale";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Black or white, whichever reads better on `hex`. */
const inkOn = (hex: string) => (ratioBetween(hex, "#000000") >= ratioBetween(hex, "#ffffff") ? "#000000" : "#ffffff");

export function PaletteScales({ palettes, onCopy }: { palettes: Palette[]; onCopy: (hex: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      {palettes.map((palette) => (
        <section key={palette.name} className="space-y-2">
          <h3 className="text-sm font-medium">{palette.name}</h3>
          <ul className="grid grid-cols-4 gap-1 sm:grid-cols-6 lg:grid-cols-11">
            {palette.swatches.map(({ step, hex }) => {
              const ink = inkOn(hex);
              return (
                <li key={step}>
                  <button
                    type="button"
                    onClick={() => onCopy(hex)}
                    aria-label={t("colorTokens__copy_swatch", { name: `${palette.name} ${step}`, hex })}
                    className="flex w-full flex-col items-start gap-0.5 rounded-md border p-2 text-start text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    style={{ backgroundColor: hex, color: ink }}
                  >
                    <span className="font-semibold">
                      {step}
                      {step === palette.baseStep && " •"}
                    </span>
                    <span className="font-mono">{hex}</span>
                    <span className="tabular-nums">{ratioBetween(hex, ink).toFixed(1)}:1</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-xs text-muted-foreground">{t("colorTokens__scale_note")}</p>
    </div>
  );
}

function ThemeCard({ mode, theme }: { mode: ThemeName; theme: Theme }) {
  const { t } = useI18n();
  return (
    <section className="overflow-hidden rounded-lg border">
      <div className="space-y-2 p-4" style={{ backgroundColor: theme.background.hex, color: theme.text.hex }}>
        <h3 className="text-sm font-semibold">{t(`colorTokens__mode_${mode}`)}</h3>
        <p className="text-sm">{t("colorTokens__sample_text")}</p>
        <p className="text-sm" style={{ color: theme["muted-text"].hex }}>
          {t("colorTokens__sample_muted")}
        </p>
        <div className="flex items-center gap-3 text-sm">
          <span
            className="rounded-md px-3 py-1.5 font-medium"
            style={{ backgroundColor: theme.primary.hex, color: theme["on-primary"].hex }}
          >
            {t("colorTokens__sample_button")}
          </span>
          <span className="underline" style={{ color: theme.primary.hex }}>
            {t("colorTokens__sample_link")}
          </span>
        </div>
      </div>
      <ul className="divide-y border-t text-xs">
        {THEME_PAIRS.map(({ foreground, background }) => {
          const ratio = ratioBetween(theme[foreground].hex, theme[background].hex);
          const pass = ratio >= 4.5;
          return (
            <li key={`${foreground}-${background}`} className="flex items-center gap-2 px-4 py-2">
              {pass ? <Check className="size-3.5 text-success" /> : <X className="size-3.5 text-destructive" />}
              <span className="flex-1 font-mono">
                {foreground} / {background}
              </span>
              <span className="tabular-nums">{ratio.toFixed(2)}:1</span>
              <span className={cn("font-medium", pass ? "text-success" : "text-destructive")}>
                {pass ? (ratio >= 7 ? "AAA" : "AA") : t("colorTokens__fail")}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ThemePreview({ themes }: { themes: Record<ThemeName, Theme> }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {THEME_NAMES.map((mode) => (
        <ThemeCard key={mode} mode={mode} theme={themes[mode]} />
      ))}
    </div>
  );
}
