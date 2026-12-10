"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Code2, Copy, WandSparkles } from "lucide-react";
import { marked } from "marked";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";
import { formatCode } from "./code-format";
import { CODE_LANGUAGES, highlightCode, type CodeLanguage } from "./shiki-highlight";
import { ToolModal } from "./tool-modal";

const LANGUAGE_KEY = "code-editor-language";
const LANGUAGE_NAMES: Record<CodeLanguage, string> = {
  html: "HTML",
  markdown: "Markdown",
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  go: "Go",
  rust: "Rust",
};
const PREVIEW_STYLE =
  "<style>body{font-family:system-ui,sans-serif;line-height:1.6;margin:16px;color:#111}pre{background:#f4f4f5;padding:12px;border-radius:6px;overflow:auto}code{font-family:ui-monospace,monospace}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px 8px}img{max-width:100%}</style>";

/** HTML keeps the key it had before the editor took more languages, so saved code survives. */
function storageKey(lang: CodeLanguage) {
  return lang === "html" ? "html-preview-code" : `code-editor-code-${lang}`;
}

function isCodeLanguage(value: string | null): value is CodeLanguage {
  return CODE_LANGUAGES.includes(value as CodeLanguage);
}

export function CodeEditor({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [lang, setLang] = useState<CodeLanguage>("html");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [highlighted, setHighlighted] = useState("");
  const [formatting, setFormatting] = useState(false);
  const [formatError, setFormatError] = useState("");
  const highlightRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    const initial = isCodeLanguage(saved) ? saved : "html";
    setLang(initial);
    setCode(localStorage.getItem(storageKey(initial)) ?? "");
  }, []);

  useEffect(() => {
    let cancelled = false;
    highlightCode(code, lang).then((html) => {
      if (!cancelled) setHighlighted(html);
    });
    return () => {
      cancelled = true;
    };
  }, [code, lang]);

  const lineCount = code.split("\n").length;
  const hasPreview = lang === "html" || lang === "markdown";
  const previewDoc = useMemo(() => {
    if (lang === "html") return code;
    if (lang === "markdown") return PREVIEW_STYLE + (marked.parse(code, { gfm: true, async: false }) as string);
    return "";
  }, [code, lang]);

  function handleScroll(e: React.UIEvent<HTMLTextAreaElement>) {
    const { scrollTop, scrollLeft } = e.currentTarget;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = scrollTop;
      highlightRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) gutterRef.current.scrollTop = scrollTop;
  }

  async function handleFormat() {
    setFormatting(true);
    setFormatError("");
    try {
      handleCodeChange(await formatCode(code, lang));
    } catch (error) {
      setFormatError(error instanceof Error ? error.message.split("\n")[0] : String(error));
    } finally {
      setFormatting(false);
    }
  }

  function handleLanguageChange(next: CodeLanguage) {
    setFormatError("");
    setLang(next);
    setCode(localStorage.getItem(storageKey(next)) ?? "");
    localStorage.setItem(LANGUAGE_KEY, next);
  }

  function handleCodeChange(value: string) {
    setFormatError("");
    setCode(value);
    localStorage.setItem(storageKey(lang), value);
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const previewLabel = t("htmlPreview__tab_preview");

  return (
    <ToolModal
      onClose={onClose}
      title={t("htmlPreview__title")}
      subtitle={t("htmlPreview__subtitle")}
      icon={Code2}
      headerActions={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={!code.trim() || formatting}
            onClick={() => void handleFormat()}
          >
            <WandSparkles className="size-4" />
            {t("htmlPreview__format")}
          </Button>
          <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => void handleCopy()}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {t("htmlPreview__copy")}
          </Button>
        </>
      }
      bodyClassName="md:flex-row gap-4"
      footer={
        <div className="me-auto flex min-w-0 flex-col gap-1 text-sm">
          {formatError && (
            <p role="alert" className="truncate text-destructive">
              {t("htmlPreview__format_error")}: {formatError}
            </p>
          )}
          <p className="text-muted-foreground tabular-nums">
            {code.length} {t("htmlPreview__characters")} · {code ? lineCount : 0} {t("htmlPreview__lines")}
          </p>
        </div>
      }
    >
      <div className="flex min-h-48 flex-1 flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="code-editor-input">{t("htmlPreview__tab_code")}</Label>
          <Select value={lang} onValueChange={(v) => handleLanguageChange(v as CodeLanguage)}>
            <SelectTrigger size="sm" className="w-36" aria-label={t("htmlPreview__language")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CODE_LANGUAGES.map((l) => (
                <SelectItem key={l} value={l}>
                  {LANGUAGE_NAMES[l]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-h-0 flex-1 overflow-hidden rounded-md border bg-muted/30 font-mono text-base leading-6 focus-within:ring-[3px] focus-within:ring-ring/50 md:text-sm">
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="shrink-0 select-none overflow-hidden border-e pt-3 pb-8 pe-3 ps-3 text-end text-muted-foreground tabular-nums"
          >
            {Array.from({ length: lineCount }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <div
              ref={highlightRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden [&_.shiki]:m-0 [&_.shiki]:min-h-full [&_.shiki]:w-max [&_.shiki]:min-w-full [&_.shiki]:bg-transparent! [&_.shiki]:p-3 [&_.shiki]:font-[inherit] [&_.shiki_code]:font-[inherit] [&_.shiki_span]:text-(--shiki-light) dark:[&_.shiki_span]:text-(--shiki-dark)"
              dangerouslySetInnerHTML={{ __html: highlighted }}
            />
            <textarea
              id="code-editor-input"
              value={code}
              onChange={(e) => handleCodeChange(e.target.value)}
              onScroll={handleScroll}
              placeholder={t("htmlPreview__placeholder")}
              spellCheck={false}
              wrap="off"
              className="absolute inset-0 size-full resize-none overflow-auto whitespace-pre bg-transparent p-3 font-[inherit] leading-[inherit] text-transparent caret-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
        </div>
      </div>
      {hasPreview && (
        <div className="flex min-h-48 flex-1 flex-col gap-2">
          <div className="flex h-8 items-center">
            <Label>{previewLabel}</Label>
          </div>
          <iframe
            srcDoc={previewDoc}
            title={previewLabel}
            sandbox={lang === "html" ? "allow-scripts" : ""}
            className="min-h-0 flex-1 rounded-md border bg-white"
          />
        </div>
      )}
    </ToolModal>
  );
}
