"use client";

import { useMemo, useState } from "react";
import { Check, Copy, RefreshCw, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { generatePlaceholder, type PlaceholderUnit } from "@/lib/design-tools/thai-placeholder";
import { useI18n } from "@/lib/i18n";
import { ToolModal } from "./tool-modal";

const UNITS: PlaceholderUnit[] = ["paragraphs", "sentences", "words"];
const FONT_SIZES = [14, 16, 20, 28, 40];
const LINE_HEIGHTS = [1, 1.25, 1.5, 1.75];

export function ThaiPlaceholder({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [unit, setUnit] = useState<PlaceholderUnit>("paragraphs");
  const [count, setCount] = useState(2);
  const [tricky, setTricky] = useState(true);
  const [mixed, setMixed] = useState(false);
  const [seed, setSeed] = useState(1);
  const [fontSize, setFontSize] = useState(16);
  const [lineHeight, setLineHeight] = useState(1.5);
  const [copied, setCopied] = useState(false);

  const text = useMemo(
    () => generatePlaceholder({ unit, count, tricky, mixed, seed }),
    [unit, count, tricky, mixed, seed],
  );

  function copy() {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <ToolModal
      onClose={onClose}
      title={t("thaiPlaceholder__title")}
      subtitle={t("thaiPlaceholder__subtitle")}
      icon={Type}
      headerActions={
        <>
          <Button type="button" variant="outline" size="sm" onClick={() => setSeed((s) => s + 1)}>
            <RefreshCw />
            {t("thaiPlaceholder__regenerate")}
          </Button>
          <Button type="button" size="sm" onClick={copy}>
            {copied ? <Check /> : <Copy />}
            {copied ? t("thaiPlaceholder__copied") : t("thaiPlaceholder__copy")}
          </Button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 pb-2">
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-2">
            <Label htmlFor="thai-placeholder-count">{t("thaiPlaceholder__amount")}</Label>
            <div className="flex gap-2">
              <Input
                id="thai-placeholder-count"
                type="number"
                min={1}
                max={unit === "words" ? 500 : 50}
                value={count}
                onChange={(e) => setCount(Number(e.target.value) || 1)}
                className="w-20 tabular-nums"
              />
              <Select value={unit} onValueChange={(v) => setUnit(v as PlaceholderUnit)}>
                <SelectTrigger className="w-32" aria-label={t("thaiPlaceholder__unit")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNITS.map((u) => (
                    <SelectItem key={u} value={u}>
                      {t(`thaiPlaceholder__unit_${u}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2 pb-2">
            <Switch id="thai-placeholder-tricky" checked={tricky} onCheckedChange={setTricky} />
            <Label htmlFor="thai-placeholder-tricky">{t("thaiPlaceholder__tricky")}</Label>
          </div>
          <div className="flex items-center gap-2 pb-2">
            <Switch id="thai-placeholder-mixed" checked={mixed} onCheckedChange={setMixed} />
            <Label htmlFor="thai-placeholder-mixed">{t("thaiPlaceholder__mixed")}</Label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 border-t pt-4">
          <span className="text-sm font-medium">{t("thaiPlaceholder__preview")}</span>
          <Select value={String(fontSize)} onValueChange={(v) => setFontSize(Number(v))}>
            <SelectTrigger size="sm" className="w-28" aria-label={t("thaiPlaceholder__font_size")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FONT_SIZES.map((s) => (
                <SelectItem key={s} value={String(s)}>
                  {s}px
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={String(lineHeight)} onValueChange={(v) => setLineHeight(Number(v))}>
            <SelectTrigger size="sm" className="w-36" aria-label={t("thaiPlaceholder__line_height")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LINE_HEIGHTS.map((h) => (
                <SelectItem key={h} value={String(h)}>
                  {t("thaiPlaceholder__line_height_value", { value: h })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {lineHeight < 1.5 && <span className="text-xs text-warning">{t("thaiPlaceholder__line_height_hint")}</span>}
        </div>

        <div
          className="min-h-40 flex-1 overflow-y-auto rounded-lg border bg-muted/30 p-4 whitespace-pre-wrap"
          style={{ fontSize, lineHeight }}
          lang="th"
        >
          {text}
        </div>
      </div>
    </ToolModal>
  );
}
