"use client";

import { useState } from "react";
import { EyeOff, ListChecks, Merge, Minus, MoreVertical, Plus, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";
import { colorOf, type RetroBoard, type RetroCard as Card } from "@/lib/retro/types";
import { cn } from "@/lib/utils";
import { CardComposer } from "./card-composer";
import { RetroCardComments } from "./retro-card-comments";

const MAX_MERGED_CARD = 4000;

function preview(text: string | null) {
  const line = text?.split("\n").find((l) => l.trim())?.trim() ?? "";
  return line.length > 48 ? `${line.slice(0, 48)}…` : line;
}

function Votes({
  card,
  board,
  onVote,
}: {
  card: Card;
  board: RetroBoard;
  onVote: (delta: 1 | -1) => void;
}) {
  const { t } = useI18n();
  const { settings } = board;
  const open = board.status === "open";
  const outOfVotes = board.max_votes > 0 && board.my_votes_used >= board.max_votes;
  const canAdd = open && !settings.disable_voting && !outOfVotes && !(settings.one_vote_per_card && card.my_votes > 0);
  const canRemove = open && !settings.disable_voting && card.my_votes > 0;
  // With hidden counts you still see your own votes, so you know what you gave.
  const shown = card.votes ?? card.my_votes;
  const label = card.votes === null ? t("retro__my_votes_count", { n: card.my_votes }) : String(shown);

  if (settings.one_vote_per_card) {
    return (
      <Button
        variant={card.my_votes > 0 ? "secondary" : "ghost"}
        size="sm"
        className="h-7 gap-1.5 px-2 tabular-nums"
        disabled={card.my_votes > 0 ? !canRemove : !canAdd}
        aria-pressed={card.my_votes > 0}
        aria-label={card.my_votes > 0 ? t("retro__unvote") : t("retro__vote")}
        title={!canAdd && card.my_votes === 0 && outOfVotes ? t("retro__out_of_votes") : undefined}
        onClick={() => onVote(card.my_votes > 0 ? -1 : 1)}
      >
        <ThumbsUp className={cn("size-3.5", card.my_votes > 0 && "fill-current")} />
        {label}
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon-sm" disabled={!canRemove} aria-label={t("retro__unvote")} onClick={() => onVote(-1)}>
        <Minus />
      </Button>
      <span className="flex min-w-10 items-center justify-center gap-1 text-xs tabular-nums">
        <ThumbsUp className={cn("size-3.5", card.my_votes > 0 && "fill-current")} />
        {label}
      </span>
      <Button variant="ghost" size="icon-sm" disabled={!canAdd} aria-label={t("retro__vote")} onClick={() => onVote(1)}>
        <Plus />
      </Button>
    </div>
  );
}

export function RetroCard({
  card,
  board,
  color,
  onEdit,
  onDelete,
  onVote,
  siblings,
  onMerge,
  onComment,
  onDeleteComment,
}: {
  card: Card;
  board: RetroBoard;
  color: string;
  onEdit: (patch: { text?: string; column_id?: string }) => Promise<unknown>;
  onDelete: () => void;
  onVote: (delta: 1 | -1) => void;
  /** Cards in the same column, the ones this card can be merged into. */
  siblings: Card[];
  onMerge: (into: Card) => Promise<unknown>;
  onComment: (text: string) => Promise<unknown>;
  onDeleteComment: (commentId: string) => void;
}) {
  const { t, locale } = useI18n();
  const [editing, setEditing] = useState(false);
  const { settings } = board;
  const open = board.status === "open";
  const canEdit = open && card.mine && settings.allow_cards;
  // The host can move anyone's card, e.g. from "To Improve" into "Action Items", even with moving off.
  const canMove = open && board.columns.length > 1 && (board.can_manage || (card.mine && settings.allow_move));
  const actionColumn = canMove
    ? board.columns.find((column) => column.id !== card.column_id && /action/i.test(column.title))
    : undefined;
  const mergeTargets =
    open && !settings.hide_cards && (board.can_manage || card.mine)
      ? siblings.filter((other) => other.id !== card.id && other.text !== null && (board.can_manage || other.mine))
      : [];
  const canMerge = mergeTargets.length > 0;
  const canDelete = open && (card.mine || board.can_manage);

  if (editing && card.text !== null) {
    return (
      <CardComposer
        initial={card.text}
        maxLength={card.merged > 0 ? MAX_MERGED_CARD : undefined}
        submitLabel={t("retro__save")}
        onCancel={() => setEditing(false)}
        onSubmit={async (text) => {
          const done = await onEdit({ text });
          if (done) setEditing(false);
        }}
      />
    );
  }

  return (
    <article
      className={cn("rounded-lg border border-s-4 p-3 shadow-sm", colorOf(color).card)}
      aria-label={card.mine ? t("retro__your_card") : undefined}
    >
      <div className="flex items-start gap-2">
        {card.hidden ? (
          <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
            <EyeOff className="size-4 shrink-0" />
            {t("retro__card_hidden")}
          </p>
        ) : (
          <p className="min-w-0 flex-1 text-sm leading-relaxed break-words whitespace-pre-wrap">{card.text}</p>
        )}
        {(canEdit || canMove || canMerge || canDelete) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="-me-1 -mt-1 shrink-0" aria-label={t("retro__card_actions")}>
                <MoreVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canEdit && <DropdownMenuItem onSelect={() => setEditing(true)}>{t("retro__edit")}</DropdownMenuItem>}
              {actionColumn && (
                <DropdownMenuItem onSelect={() => void onEdit({ column_id: actionColumn.id })}>
                  <ListChecks />
                  {t("retro__move_to_column", { column: actionColumn.title })}
                </DropdownMenuItem>
              )}
              {canMove && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>{t("retro__move_to")}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {board.columns
                      .filter((column) => column.id !== card.column_id)
                      .map((column) => (
                        <DropdownMenuItem key={column.id} onSelect={() => void onEdit({ column_id: column.id })}>
                          <span className={cn("size-2 rounded-full", colorOf(column.color).dot)} />
                          {column.title}
                        </DropdownMenuItem>
                      ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {canMerge && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Merge />
                    {t("retro__merge_into")}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="max-w-72">
                    {mergeTargets.map((other) => (
                      <DropdownMenuItem key={other.id} onSelect={() => void onMerge(other)}>
                        <span className="truncate">{preview(other.text)}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {canDelete && (
                <>
                  {(canEdit || canMove || canMerge) && <DropdownMenuSeparator />}
                  <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                    {t("retro__delete")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {[
            card.mine ? t("retro__yours") : "",
            card.merged > 0 ? t("retro__merged_count", { n: card.merged + 1 }) : "",
            settings.show_dates
              ? new Date(card.created_at).toLocaleString(locale === "th" ? "th-TH" : "en-US", {
                  dateStyle: "short",
                  timeStyle: "short",
                })
              : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {!settings.disable_voting && <Votes card={card} board={board} onVote={onVote} />}
      </div>
      <RetroCardComments card={card} board={board} onComment={onComment} onDeleteComment={onDeleteComment} />
    </article>
  );
}
