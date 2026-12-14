"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { colorOf, type RetroBoard, type RetroCard as Card } from "@/lib/retro/types";
import { cn } from "@/lib/utils";
import { CardComposer } from "./card-composer";
import { RetroCard } from "./retro-card";

type Column = RetroBoard["columns"][number];

export function RetroColumn({
  column,
  board,
  cards,
  onAdd,
  onEdit,
  onDelete,
  onVote,
  onMerge,
  onComment,
  onDeleteComment,
}: {
  column: Column;
  board: RetroBoard;
  /** Cards of this column after search and sort. */
  cards: Card[];
  onAdd: (text: string) => Promise<unknown>;
  onEdit: (card: Card, patch: { text?: string; column_id?: string }) => Promise<unknown>;
  onDelete: (card: Card) => void;
  onVote: (card: Card, delta: 1 | -1) => void;
  onMerge: (card: Card, into: Card) => Promise<unknown>;
  onComment: (card: Card, text: string) => Promise<unknown>;
  onDeleteComment: (card: Card, commentId: string) => void;
}) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const canAdd = board.status === "open" && board.settings.allow_cards;

  return (
    <section className="flex w-72 shrink-0 flex-col gap-3 md:w-auto md:min-w-64 md:flex-1" aria-label={column.title}>
      <header className="flex items-center gap-2">
        <span className={cn("size-2.5 shrink-0 rounded-full", colorOf(column.color).dot)} />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{column.title}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{cards.length}</span>
      </header>
      {canAdd &&
        (adding ? (
          <CardComposer
            submitLabel={t("retro__add")}
            onCancel={() => setAdding(false)}
            onSubmit={async (text) => {
              const done = await onAdd(text);
              if (done) setAdding(false);
            }}
          />
        ) : (
          <Button
            variant="outline"
            className="w-full border-dashed text-muted-foreground"
            onClick={() => setAdding(true)}
            aria-label={t("retro__add_to", { column: column.title })}
          >
            <Plus className="size-4" />
          </Button>
        ))}
      <div className="flex flex-col gap-2">
        {cards.map((card) => (
          <RetroCard
            key={card.id}
            card={card}
            board={board}
            color={column.color}
            onEdit={(patch) => onEdit(card, patch)}
            onDelete={() => onDelete(card)}
            onVote={(delta) => onVote(card, delta)}
            siblings={cards}
            onMerge={(into) => onMerge(card, into)}
            onComment={(text) => onComment(card, text)}
            onDeleteComment={(id) => onDeleteComment(card, id)}
          />
        ))}
      </div>
    </section>
  );
}
