"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";

const MAX_CARD = 1000;

/** Writes or edits a card. Ctrl/Cmd+Enter saves, Escape cancels. */
export function CardComposer({
  initial = "",
  maxLength = MAX_CARD,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: string;
  /** Merged cards may hold more text than a single card. */
  maxLength?: number;
  submitLabel: string;
  onSubmit: (text: string) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  // The composer only appears after someone clicks "+" or Edit, so moving focus into it is expected.
  useEffect(() => box.current?.focus(), []);
  const trimmed = text.trim();

  async function save() {
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSubmit(trimmed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-lg border bg-card p-2 shadow-sm">
      <Textarea
        ref={box}
        value={text}
        maxLength={maxLength}
        rows={3}
        placeholder={t("retro__card_placeholder")}
        aria-label={t("retro__card_placeholder")}
        className="resize-none border-0 p-1 shadow-none focus-visible:ring-0"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
        }}
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{t("retro__anonymous_hint")}</span>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {t("retro__cancel")}
          </Button>
          <Button size="sm" disabled={!trimmed || saving} onClick={() => void save()}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
