"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatBytes } from "@/lib/design-tools/image-codecs";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Svgo = typeof import("svgo/browser");
let svgoPromise: Promise<Svgo> | null = null;
const loadSvgo = () => (svgoPromise ??= import("svgo/browser"));

const bytes = (text: string) => new Blob([text]).size;

/** Shown through <img> from a blob URL, so scripts inside a pasted SVG never run in the page. */
function SvgPreview({ svg, label }: { svg: string; label: string }) {
  const url = useMemo(() => (svg ? URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })) : ""), [svg]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return (
    <figure className="flex min-w-0 flex-1 flex-col gap-2">
      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
      <div className="flex h-40 items-center justify-center rounded-lg border bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:16px_16px] p-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- a local blob URL, not a remote asset */}
        {url && <img src={url} alt="" className="max-h-full max-w-full" />}
      </div>
    </figure>
  );
}

export function SvgOptimizerPanel() {
  const { t } = useI18n();
  const [input, setInput] = useState("");
  const [name, setName] = useState("image.svg");
  const [multipass, setMultipass] = useState(true);
  const [stripSize, setStripSize] = useState(false);
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!input.trim()) {
      setOutput("");
      setError(null);
      return;
    }
    let cancelled = false;
    void loadSvgo().then(({ optimize }) => {
      if (cancelled) return;
      try {
        const result = optimize(input, {
          multipass,
          plugins: ["preset-default", ...(stripSize ? (["removeDimensions"] as const) : [])],
        });
        setOutput(result.data);
        setError(null);
      } catch (e) {
        setOutput("");
        setError(e instanceof Error ? e.message : String(e));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [input, multipass, stripSize]);

  const before = bytes(input);
  const after = bytes(output);
  const downloadUrl = useMemo(
    () => (output ? URL.createObjectURL(new Blob([output], { type: "image/svg+xml" })) : ""),
    [output],
  );
  useEffect(
    () => () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    },
    [downloadUrl],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
          <FileUp />
          {t("imageOptimizer__svg_open")}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="image/svg+xml,.svg"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              setName(file.name);
              void file.text().then(setInput);
            }
            e.target.value = "";
          }}
        />
        <div className="flex items-center gap-2">
          <Switch id="svg-multipass" checked={multipass} onCheckedChange={setMultipass} />
          <Label htmlFor="svg-multipass">{t("imageOptimizer__svg_multipass")}</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="svg-strip-size" checked={stripSize} onCheckedChange={setStripSize} />
          <Label htmlFor="svg-strip-size">{t("imageOptimizer__svg_strip_size")}</Label>
        </div>
      </div>

      <div className="grid min-h-0 gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="svg-input">{t("imageOptimizer__svg_input")}</Label>
          <Textarea
            id="svg-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={'<svg xmlns="http://www.w3.org/2000/svg" …'}
            spellCheck={false}
            className="h-48 resize-none font-mono text-xs"
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="svg-output">{t("imageOptimizer__svg_output")}</Label>
            {output && (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("imageOptimizer__svg_copy")}
                  title={t("imageOptimizer__svg_copy")}
                  onClick={() =>
                    void navigator.clipboard.writeText(output).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    })
                  }
                >
                  {copied ? <Check /> : <Copy />}
                </Button>
                <Button asChild variant="ghost" size="icon-sm">
                  <a href={downloadUrl} download={name} aria-label={t("imageOptimizer__download", { name })}>
                    <Download />
                  </a>
                </Button>
              </div>
            )}
          </div>
          <Textarea
            id="svg-output"
            value={output}
            readOnly
            spellCheck={false}
            aria-describedby={error ? "svg-error" : undefined}
            className="h-48 resize-none font-mono text-xs"
          />
        </div>
      </div>

      {error && (
        <p id="svg-error" role="alert" className="text-sm text-destructive">
          {t("imageOptimizer__svg_error")} {error}
        </p>
      )}

      {output && (
        <>
          <p className="text-sm tabular-nums" role="status">
            {formatBytes(before)} → {formatBytes(after)}{" "}
            <span className={cn("font-medium", after < before ? "text-success" : "text-warning")}>
              {after < before
                ? t("imageOptimizer__saved", { percent: Math.round((1 - after / before) * 100) })
                : t("imageOptimizer__larger", { percent: Math.round((after / before - 1) * 100) })}
            </span>
          </p>
          <div className="flex flex-col gap-4 sm:flex-row">
            <SvgPreview svg={input} label={t("imageOptimizer__svg_before")} />
            <SvgPreview svg={output} label={t("imageOptimizer__svg_after")} />
          </div>
        </>
      )}
    </div>
  );
}
