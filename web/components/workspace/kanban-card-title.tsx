"use client";

import { useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";

/** In-place title editor: Enter or blur saves, Escape cancels. Keys and pointer events stay off the drag handle. */
export function KanbanCardTitleInput({
  title,
  onCommit,
  onCancel,
}: {
  title: string;
  onCommit: (title: string) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const settled = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  function settle(next: string | null) {
    if (settled.current) return;
    settled.current = true;
    const trimmed = next?.trim();
    if (trimmed && trimmed !== title) onCommit(trimmed);
    else onCancel();
  }

  return (
    <Input
      ref={input}
      defaultValue={title}
      aria-label={t("kanbanBoard__title_input")}
      className="h-7 px-2 text-sm font-medium"
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") settle(e.currentTarget.value);
        else if (e.key === "Escape") settle(null);
      }}
      onBlur={(e) => settle(e.currentTarget.value)}
    />
  );
}
