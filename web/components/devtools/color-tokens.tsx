"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Plus, SwatchBook, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { buildPalettes, buildThemes } from "@/lib/design-tools/color-scale";
import { parseColor, toHex } from "@/lib/design-tools/contrast";
import { EXPORT_FORMATS, exportTokens, type ExportFormat } from "@/lib/design-tools/token-export";
import { useI18n } from "@/lib/i18n";
import { PaletteScales, ThemePreview } from "./color-token-preview";
import { ToolModal } from "./tool-modal";

const STORAGE_KEY = "color-tokens";
const MAX_COLORS = 8;
type Row = { id: number; name: string; value: string };
const DEFAULTS: Row[] = [{ id: 1, name: "primary", value: "#3b82f6" }];

function readSaved() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (Array.isArray(saved) && saved.length > 0 && saved.every((r) => typeof r?.name === "string" && typeof r?.value === "string")) {
      return saved.slice(0, MAX_COLORS).map((r, i) => ({ id: i + 1, name: r.name, value: r.value })) as Row[];
    }
  } catch {
    /* A missing or corrupt entry falls back to the defaults. */
  }
  return DEFAULTS;
}

function ColorRow({ row, onChange, onRemove }: { row: Row; onChange: (patch: Partial<Row>) => void; onRemove?: () => void }) {
  const { t } = useI18n();
  const parsed = parseColor(row.value);
  const errorId = `color-token-error-${row.id}`;
  return (
    <li className="space-y-1">
      <div className="flex items-center gap-2">
        <Input
          aria-label={t("colorTokens__name")}
          value={row.name}
          onChange={(e) => onChange({ name: e.target.value })}
          spellCheck={false}
          className="w-28 min-w-0 sm:w-36"
        />
        <input
          type="color"
          aria-label={t("colorTokens__pick", { name: row.name })}
          value={parsed ? toHex(parsed) : "#000000"}
          onChange={(e) => onChange({ value: e.target.value })}
          className="size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
        />
        <Input
          aria-label={t("colorTokens__value", { name: row.name })}
          aria-invalid={!parsed}
          aria-describedby={parsed ? undefined : errorId}
          value={row.value}
          onChange={(e) => onChange({ value: e.target.value })}
          spellCheck={false}
          className="min-w-0 flex-1 font-mono sm:w-44 sm:flex-none"
        />
        {onRemove && (
          <Button type="button" variant="ghost" size="icon" aria-label={t("colorTokens__remove", { name: row.name })} onClick={onRemove}>
            <Trash2 />
          </Button>
        )}
      </div>
      {!parsed && (
        <p id={errorId} className="text-xs text-destructive">
          {t("contrastChecker__invalid")}
        </p>
      )}
    </li>
  );
}

export function ColorTokens({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [rows, setRows] = useState(DEFAULTS);
  const [format, setFormat] = useState<ExportFormat>("dtcg");

  useEffect(() => setRows(readSaved()), []);

  function save(next: Row[]) {
    setRows(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next.map(({ name, value }) => ({ name, value }))));
    } catch {
      /* Remembering the colours is a convenience only. */
    }
  }

  const palettes = useMemo(() => buildPalettes(rows), [rows]);
  const themes = useMemo(() => (palettes.length ? buildThemes(palettes) : null), [palettes]);
  const output = themes ? exportTokens(format, palettes, themes) : "";

  function copy(text: string) {
    navigator.clipboard.writeText(text).then(
      () => toast.success(t("colorTokens__copied")),
      () => toast.error(t("colorTokens__copy_failed")),
    );
  }

  function download() {
    const url = URL.createObjectURL(new Blob([output], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = EXPORT_FORMATS.find((f) => f.id === format)!.file;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <ToolModal onClose={onClose} title={t("colorTokens__title")} subtitle={t("colorTokens__subtitle")} icon={SwatchBook}>
      <div className="space-y-4 pb-2">
        <ul className="space-y-2">
          {rows.map((row) => (
            <ColorRow
              key={row.id}
              row={row}
              onChange={(patch) => save(rows.map((r) => (r.id === row.id ? { ...r, ...patch } : r)))}
              onRemove={rows.length > 1 ? () => save(rows.filter((r) => r.id !== row.id)) : undefined}
            />
          ))}
        </ul>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= MAX_COLORS}
          onClick={() => save([...rows, { id: Math.max(...rows.map((r) => r.id)) + 1, name: `color-${rows.length + 1}`, value: "#10b981" }])}
        >
          <Plus />
          {t("colorTokens__add")}
        </Button>

        {themes && (
          <Tabs defaultValue="scales">
            <TabsList>
              <TabsTrigger value="scales">{t("colorTokens__tab_scales")}</TabsTrigger>
              <TabsTrigger value="themes">{t("colorTokens__tab_themes")}</TabsTrigger>
              <TabsTrigger value="export">{t("colorTokens__tab_export")}</TabsTrigger>
            </TabsList>
            <TabsContent value="scales">
              <PaletteScales palettes={palettes} onCopy={copy} />
            </TabsContent>
            <TabsContent value="themes">
              <ThemePreview themes={themes} />
            </TabsContent>
            <TabsContent value="export" className="space-y-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-2">
                  <Label htmlFor="color-token-format">{t("colorTokens__format")}</Label>
                  <Select value={format} onValueChange={(v) => setFormat(v as ExportFormat)}>
                    <SelectTrigger id="color-token-format" className="w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPORT_FORMATS.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button type="button" variant="outline" onClick={() => copy(output)}>
                  <Copy />
                  {t("colorTokens__copy")}
                </Button>
                <Button type="button" onClick={download}>
                  <Download />
                  {t("colorTokens__download")}
                </Button>
              </div>
              <Textarea
                readOnly
                aria-label={t("colorTokens__tab_export")}
                value={output}
                spellCheck={false}
                wrap="off"
                className="field-sizing-fixed h-80 font-mono text-xs"
              />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </ToolModal>
  );
}
