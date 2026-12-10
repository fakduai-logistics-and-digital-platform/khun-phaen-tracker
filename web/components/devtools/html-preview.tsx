"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Code2, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { highlightHtml } from "./shiki-html";
import { ToolModal } from "./tool-modal";

const STORAGE_KEY = "html-preview-code";

export function HtmlPreview({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [highlighted, setHighlighted] = useState("");
  const highlightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCode(localStorage.getItem(STORAGE_KEY) ?? "");
  }, []);

  useEffect(() => {
    let cancelled = false;
    highlightHtml(code).then((html) => {
      if (!cancelled) setHighlighted(html);
    });
    return () => {
      cancelled = true;
    };
  }, [code]);

  function handleScroll(e: React.UIEvent<HTMLTextAreaElement>) {
    const el = highlightRef.current;
    if (!el) return;
    el.scrollTop = e.currentTarget.scrollTop;
    el.scrollLeft = e.currentTarget.scrollLeft;
  }

  function handleCodeChange(value: string) {
    setCode(value);
    localStorage.setItem(STORAGE_KEY, value);
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const codeLabel = t("htmlPreview__tab_code");
  const previewLabel = t("htmlPreview__tab_preview");

  return (
    <ToolModal
      onClose={onClose}
      title={t("htmlPreview__title")}
      subtitle={t("htmlPreview__subtitle")}
      icon={Code2}
      headerActions={
        <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => void handleCopy()}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {t("htmlPreview__copy")}
        </Button>
      }
      bodyClassName="md:flex-row gap-4"
      footer={
        <p className="me-auto text-sm text-muted-foreground tabular-nums">
          {code.length} {t("htmlPreview__characters")} · {code ? code.split("\n").length : 0} {t("htmlPreview__lines")}
        </p>
      }
    >
      <div className="flex min-h-48 flex-1 flex-col gap-2">
        <Label htmlFor="html-preview-code">{codeLabel}</Label>
        <div className="relative min-h-0 flex-1 rounded-md border bg-muted/30 font-mono text-base leading-6 md:text-sm">
          <div
            ref={highlightRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden [&_.shiki]:m-0 [&_.shiki]:min-h-full [&_.shiki]:w-max [&_.shiki]:min-w-full [&_.shiki]:bg-transparent! [&_.shiki]:p-3 [&_.shiki]:font-[inherit] [&_.shiki_code]:font-[inherit] [&_.shiki_span]:text-(--shiki-light) dark:[&_.shiki_span]:text-(--shiki-dark)"
            dangerouslySetInnerHTML={{ __html: highlighted }}
          />
          <textarea
            id="html-preview-code"
            value={code}
            onChange={(e) => handleCodeChange(e.target.value)}
            onScroll={handleScroll}
            placeholder={t("htmlPreview__placeholder")}
            spellCheck={false}
            wrap="off"
            className="absolute inset-0 size-full resize-none overflow-auto whitespace-pre bg-transparent p-3 font-[inherit] leading-[inherit] text-transparent caret-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 rounded-md"
          />
        </div>
      </div>
      <div className="flex min-h-48 flex-1 flex-col gap-2">
        <Label>{previewLabel}</Label>
        <iframe
          srcDoc={code}
          title={previewLabel}
          sandbox="allow-scripts"
          className="min-h-0 flex-1 rounded-md border bg-white"
        />
      </div>
    </ToolModal>
  );
}
