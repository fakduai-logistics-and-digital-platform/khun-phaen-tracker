"use client";

import { useState } from "react";
import { MessageSquare, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import type { RetroBoard, RetroCard } from "@/lib/retro/types";

const MAX_COMMENT = 500;

/** Anonymous comment thread under a retro card: a toggle with the count, the list and a reply box. */
export function RetroCardComments({
  card,
  board,
  onComment,
  onDeleteComment,
}: {
  card: RetroCard;
  board: RetroBoard;
  onComment: (text: string) => Promise<unknown>;
  onDeleteComment: (commentId: string) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const open = board.status === "open";
  const canComment = open && board.settings.allow_comments && !card.hidden;
  const count = card.comments.length;
  if (card.hidden || (!canComment && count === 0)) return null;

  const trimmed = text.trim();
  async function send() {
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      if (await onComment(trimmed)) setText("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-2 border-t border-current/10 pt-2">
      <Button
        variant="ghost"
        size="sm"
        className="h-7 gap-1.5 px-2 text-muted-foreground tabular-nums"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <MessageSquare className="size-3.5" />
        {count > 0 ? t("retro__comments_count", { n: count }) : t("retro__comment")}
      </Button>
      {expanded && (
        <div className="mt-2 flex flex-col gap-2">
          {count > 0 && (
            <ul className="flex flex-col gap-1.5" aria-label={t("retro__comments")}>
              {card.comments.map((comment) => (
                <li key={comment.id} className="group flex items-start gap-2 rounded-md bg-background/60 px-2 py-1.5 text-sm">
                  <p className="min-w-0 flex-1 break-words whitespace-pre-wrap">
                    {comment.text}
                    {comment.mine && <span className="ms-1.5 text-xs text-muted-foreground">· {t("retro__yours")}</span>}
                  </p>
                  {open && (comment.mine || board.can_manage) && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="-me-1 size-6 shrink-0 text-muted-foreground"
                      aria-label={t("retro__delete_comment")}
                      onClick={() => onDeleteComment(comment.id)}
                    >
                      <X />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canComment && (
            <div className="flex flex-col gap-1.5">
              <Textarea
                value={text}
                maxLength={MAX_COMMENT}
                rows={2}
                placeholder={t("retro__comment_placeholder")}
                aria-label={t("retro__comment_placeholder")}
                className="min-h-14 resize-none bg-background text-sm"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <Button size="sm" className="self-end" disabled={!trimmed || saving} onClick={() => void send()}>
                {t("retro__send_comment")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
