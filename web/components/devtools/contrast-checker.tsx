"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Check, Contrast, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WCAG_LEVELS, contrastRatio, nearestPassing, parseColor, toHex, type Rgb } from "@/lib/design-tools/contrast";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ToolModal } from "./tool-modal";

const STORAGE_KEY = "contrast-checker";
const DEFAULTS = { fg: "#6b7280", bg: "#ffffff" };

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && parseColor(saved.fg) && parseColor(saved.bg)) return saved as typeof DEFAULTS;
  } catch {
    /* A missing or corrupt entry falls back to the defaults. */
  }
  return DEFAULTS;
}

function ColorField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const parsed = parseColor(value);
  return (
    <div className="flex-1 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={t("contrastChecker__pick", { label })}
          value={parsed ? toHex(parsed) : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
        />
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!parsed}
          aria-describedby={parsed ? undefined : `${id}-error`}
          spellCheck={false}
          className="font-mono"
        />
      </div>
      {!parsed && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {t("contrastChecker__invalid")}
        </p>
      )}
    </div>
  );
}

function Suggestion({ label, color, onUse }: { label: string; color: Rgb; onUse: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span aria-hidden className="size-5 shrink-0 rounded border" style={{ backgroundColor: toHex(color) }} />
      <span className="min-w-0 flex-1 text-muted-foreground">
        {label} <span className="font-mono text-foreground">{toHex(color)}</span>
      </span>
      <Button type="button" variant="outline" size="sm" onClick={onUse}>
        {t("contrastChecker__use")}
      </Button>
    </div>
  );
}

export function ContrastChecker({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [colors, setColors] = useState(DEFAULTS);

  useEffect(() => setColors(readSaved()), []);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(colors));
    } catch {
      /* Remembering the last pair is a convenience only. */
    }
  }, [colors]);

  const fg = parseColor(colors.fg);
  const bg = parseColor(colors.bg);
  const ratio = fg && bg ? contrastRatio(fg, bg) : null;
  const suggestions = useMemo(() => {
    const text = parseColor(colors.fg);
    const background = parseColor(colors.bg);
    if (!text || !background || contrastRatio(text, background) >= 4.5) return null;
    return { text: nearestPassing(text, background, 4.5), background: nearestPassing(background, text, 4.5) };
  }, [colors.fg, colors.bg]);

  return (
    <ToolModal
      onClose={onClose}
      title={t("contrastChecker__title")}
      subtitle={t("contrastChecker__subtitle")}
      icon={Contrast}
      contentClassName="h-auto max-h-[90vh] sm:max-w-3xl"
    >
      <div className="space-y-6 pb-2">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <ColorField
            id="contrast-fg"
            label={t("contrastChecker__text")}
            value={colors.fg}
            onChange={(v) => setColors((c) => ({ ...c, fg: v }))}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="self-center sm:mb-0.5 sm:self-end"
            aria-label={t("contrastChecker__swap")}
            title={t("contrastChecker__swap")}
            onClick={() => setColors((c) => ({ fg: c.bg, bg: c.fg }))}
          >
            <ArrowLeftRight />
          </Button>
          <ColorField
            id="contrast-bg"
            label={t("contrastChecker__background")}
            value={colors.bg}
            onChange={(v) => setColors((c) => ({ ...c, bg: v }))}
          />
        </div>

        {ratio !== null && fg && bg && (
          <>
            <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
              <div role="status" aria-live="polite" className="flex flex-col gap-1">
                <span className="text-sm text-muted-foreground">{t("contrastChecker__ratio")}</span>
                <span className="text-4xl font-semibold tabular-nums">{ratio.toFixed(2)}:1</span>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {WCAG_LEVELS.map((level) => {
                  const pass = ratio >= level.ratio;
                  return (
                    <li key={level.id} className="flex items-center gap-2 text-sm">
                      <span
                        className={cn(
                          "flex size-5 shrink-0 items-center justify-center rounded-full",
                          pass ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive",
                        )}
                      >
                        {pass ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                      </span>
                      <span className="flex-1">{t(`contrastChecker__level_${level.id}`)}</span>
                      <span className="font-mono text-xs text-muted-foreground">{level.ratio}:1</span>
                      <span className="sr-only">{pass ? t("contrastChecker__pass") : t("contrastChecker__fail")}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <section aria-label={t("contrastChecker__preview")} className="overflow-hidden rounded-lg border">
              <div className="space-y-3 p-6" style={{ backgroundColor: toHex(bg), color: toHex(fg) }}>
                <p className="text-base">{t("contrastChecker__sample_normal")}</p>
                <p className="text-2xl font-semibold">{t("contrastChecker__sample_large")}</p>
                <div className="flex items-center gap-3 text-sm">
                  <span className="rounded-md border-2 px-3 py-1.5" style={{ borderColor: toHex(fg) }}>
                    {t("contrastChecker__sample_button")}
                  </span>
                  <span className="text-xs">{t("contrastChecker__sample_small")}</span>
                </div>
              </div>
            </section>

            {suggestions && (suggestions.text || suggestions.background) && (
              <section className="space-y-3">
                <h3 className="text-sm font-medium">{t("contrastChecker__suggest_title")}</h3>
                {suggestions.text && (
                  <Suggestion
                    label={t("contrastChecker__suggest_text")}
                    color={suggestions.text}
                    onUse={() => setColors((c) => ({ ...c, fg: toHex(suggestions.text!) }))}
                  />
                )}
                {suggestions.background && (
                  <Suggestion
                    label={t("contrastChecker__suggest_background")}
                    color={suggestions.background}
                    onUse={() => setColors((c) => ({ ...c, bg: toHex(suggestions.background!) }))}
                  />
                )}
              </section>
            )}
          </>
        )}
      </div>
    </ToolModal>
  );
}
