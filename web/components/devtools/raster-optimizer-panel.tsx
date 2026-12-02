"use client";

import { useEffect, useRef, useState } from "react";
import { Download, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import {
  MIME,
  OUTPUT_FORMATS,
  formatBytes,
  outputName,
  processImage,
  sameFormat,
  type OutputFormat,
} from "@/lib/design-tools/image-codecs";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Target = OutputFormat | "same";
type Item = {
  id: string;
  file: File;
  status: "working" | "done" | "error";
  error?: string;
  url?: string;
  name?: string;
  size?: number;
  width?: number;
  height?: number;
};

const WIDTHS = ["original", "3840", "1920", "1280", "800"];

export function RasterOptimizerPanel() {
  const { t } = useI18n();
  const [target, setTarget] = useState<Target>("webp");
  const [quality, setQuality] = useState(75);
  const [width, setWidth] = useState("original");
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function run(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/") && f.type !== "image/svg+xml");
    const added = images.map((file) => ({ id: crypto.randomUUID(), file, status: "working" as const }));
    setItems((prev) => [...added, ...prev]);
    for (const item of added) {
      const format = target === "same" ? sameFormat(item.file) : target;
      const result = await processImage({
        file: item.file,
        format,
        quality,
        maxWidth: width === "original" ? null : Number(width),
      });
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== item.id) return it;
          if (!result.ok) return { ...it, status: "error", error: result.error };
          const url = URL.createObjectURL(new Blob([result.buffer], { type: MIME[format] }));
          urls.current.push(url);
          return {
            ...it,
            status: "done",
            url,
            name: outputName(it.file.name, format),
            size: result.buffer.byteLength,
            width: result.width,
            height: result.height,
          };
        }),
      );
    }
  }

  function downloadAll() {
    for (const item of items) {
      if (item.status !== "done" || !item.url || !item.name) continue;
      const a = document.createElement("a");
      a.href = item.url;
      a.download = item.name;
      a.click();
    }
  }

  const done = items.filter((i) => i.status === "done");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-2">
          <Label htmlFor="raster-format">{t("imageOptimizer__format")}</Label>
          <Select value={target} onValueChange={(v) => setTarget(v as Target)}>
            <SelectTrigger id="raster-format" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="same">{t("imageOptimizer__format_same")}</SelectItem>
              {OUTPUT_FORMATS.map((f) => (
                <SelectItem key={f} value={f}>
                  {f.toUpperCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-56 space-y-2">
          <Label htmlFor="raster-quality" className="flex justify-between">
            <span>{t("imageOptimizer__quality")}</span>
            <span className="font-mono text-muted-foreground tabular-nums">{target === "png" ? "—" : quality}</span>
          </Label>
          <Slider
            id="raster-quality"
            min={10}
            max={100}
            step={1}
            value={[quality]}
            onValueChange={([v]) => setQuality(v)}
            disabled={target === "png"}
            aria-label={t("imageOptimizer__quality")}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="raster-width">{t("imageOptimizer__max_width")}</Label>
          <Select value={width} onValueChange={setWidth}>
            <SelectTrigger id="raster-width" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WIDTHS.map((w) => (
                <SelectItem key={w} value={w}>
                  {w === "original" ? t("imageOptimizer__width_original") : `${w}px`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {done.length > 1 && (
          <Button type="button" variant="outline" className="ms-auto" onClick={downloadAll}>
            <Download />
            {t("imageOptimizer__download_all", { count: done.length })}
          </Button>
        )}
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void run([...e.dataTransfer.files]);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-sm text-muted-foreground transition-colors hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
          dragging && "border-primary bg-primary/5",
        )}
      >
        <ImagePlus className="size-6" aria-hidden />
        <span>{t("imageOptimizer__drop")}</span>
        <span className="text-xs">{t("imageOptimizer__drop_hint")}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/gif,image/bmp"
        multiple
        className="hidden"
        onChange={(e) => {
          void run([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />

      {items.length > 0 && (
        <ul className="divide-y rounded-lg border" aria-live="polite">
          {items.map((item) => {
            const saved = item.size !== undefined ? 1 - item.size / item.file.size : 0;
            return (
              <li key={item.id} className="flex items-center gap-3 px-3 py-2">
                <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40">
                  {item.url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local blob URL, not a remote asset
                    <img src={item.url} alt="" className="size-full object-cover" />
                  ) : item.status === "working" ? (
                    <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.name ?? item.file.name}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {item.status === "working" && t("imageOptimizer__working")}
                    {item.status === "error" && <span className="text-destructive">{item.error}</span>}
                    {item.status === "done" &&
                      `${formatBytes(item.file.size)} → ${formatBytes(item.size!)} · ${item.width}×${item.height}`}
                  </p>
                </div>
                {item.status === "done" && (
                  <span
                    className={cn("text-sm font-medium tabular-nums", saved > 0 ? "text-success" : "text-warning")}
                  >
                    {saved > 0
                      ? t("imageOptimizer__saved", { percent: Math.round(saved * 100) })
                      : t("imageOptimizer__larger", { percent: Math.round(-saved * 100) })}
                  </span>
                )}
                {item.status === "done" && item.url && (
                  <Button asChild variant="ghost" size="icon-sm">
                    <a href={item.url} download={item.name} aria-label={t("imageOptimizer__download", { name: item.name! })}>
                      <Download />
                    </a>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("imageOptimizer__remove")}
                  onClick={() => setItems((prev) => prev.filter((it) => it.id !== item.id))}
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
