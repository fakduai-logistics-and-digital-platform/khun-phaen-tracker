"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowUpDown, KeyRound, Lock, LockOpen, MoreHorizontal, Search, Settings, Share2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { retroBoardPath, retroPath } from "@/lib/routes";
import { arrangeCards, SORT_MODES, type SortMode } from "@/lib/retro/sort";
import type { RetroBoard, RetroCard } from "@/lib/retro/types";
import type { useRetroBoard } from "@/lib/retro/use-retro";
import { RetroColumn } from "./retro-column";
import { RetroFacilitatorPanel } from "./retro-facilitator-panel";
import { RetroSettingsDialog } from "./retro-settings-dialog";
import { RetroShareDialog } from "./retro-share-dialog";
import { RetroTimer } from "./retro-timer";

type Actions = ReturnType<typeof useRetroBoard>["actions"];

export function RetroBoardView({
  board,
  actions,
  guest = false,
}: {
  board: RetroBoard;
  /** A guest without an account: no history link, no sharing, no host tools. */
  guest?: boolean;
  actions: Actions;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("order");
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirm, setConfirm] = useState<
    null | { kind: "retro" } | { kind: "rotate" } | { kind: "card"; card: RetroCard }
  >(null);
  const open = board.status === "open";

  const arranged = useMemo(() => arrangeCards(board.cards, sort, query, seed), [board.cards, sort, query, seed]);
  const votesLeft = board.max_votes > 0 ? Math.max(0, board.max_votes - board.my_votes_used) : null;
  const created = new Date(board.created_at).toLocaleString(locale === "th" ? "th-TH" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  function changeSort(mode: SortMode) {
    if (mode === "random") setSeed(Math.floor(Math.random() * 2 ** 31));
    setSort(mode);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          {!guest && (
            <Button variant="ghost" size="sm" asChild className="-ms-2 mb-2 gap-1 text-muted-foreground">
              <Link href={retroPath()}>
                <ArrowLeft className="size-4" />
                {t("retro__history")}
              </Link>
            </Button>
          )}
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">
            <span className="min-w-0 break-words">{board.title}</span>
            <Badge variant={open ? "secondary" : "outline"} className="gap-1">
              {open ? <LockOpen className="size-3" /> : <Lock className="size-3" />}
              {open ? t("retro__status_open") : t("retro__status_closed")}
            </Badge>
            {guest && <Badge variant="outline">{t("retro__guest_badge")}</Badge>}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("retro__hosted_by", { name: board.host_name })} · {created}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RetroTimer board={board} onTimer={(step) => actions.update({ timer: step })} />
          {open && !board.settings.disable_voting && (
            <span className="text-sm text-muted-foreground tabular-nums">
              {votesLeft === null
                ? t("retro__votes_unlimited")
                : t("retro__votes_left", { left: votesLeft, max: board.max_votes })}
            </span>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("retro__search")}
              aria-label={t("retro__search")}
              className="w-44 pl-9"
            />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-2">
                <ArrowUpDown className="size-4 text-muted-foreground" />
                {t(`retro__sort_${sort}`)}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={sort} onValueChange={(v) => changeSort(v as SortMode)}>
                {SORT_MODES.map((mode) => (
                  <DropdownMenuRadioItem key={mode} value={mode}>
                    {t(`retro__sort_${mode}`)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {board.share_key && (
            <Button variant="outline" className="gap-2" onClick={() => setShareOpen(true)}>
              <Share2 className="size-4" />
              {t("retro__share")}
            </Button>
          )}
          {board.can_manage && open && <RetroFacilitatorPanel board={board} onUpdate={actions.update} />}
          {board.can_manage && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label={t("retro__host_actions")}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                  <Settings />
                  {t("retro__settings")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void actions.update({ status: open ? "closed" : "open" })}>
                  {open ? <Lock /> : <LockOpen />}
                  {open ? t("retro__close") : t("retro__reopen")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setConfirm({ kind: "rotate" })}>
                  <KeyRound />
                  {t("retro__rotate_key")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirm({ kind: "retro" })}>
                  <Trash2 />
                  {t("retro__delete_retro")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {!open && <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{t("retro__closed_note")}</p>}

      <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-4">
        {board.columns.map((column) => (
          <RetroColumn
            key={column.id}
            column={column}
            board={board}
            cards={arranged.filter((card) => card.column_id === column.id)}
            onAdd={(text) => actions.addCard(column.id, text)}
            onEdit={(card, patch) => actions.editCard(card, patch)}
            onDelete={(card) => setConfirm({ kind: "card", card })}
            onVote={(card, delta) => void actions.vote(card, delta)}
            onMerge={(card, into) => actions.mergeCard(card, into)}
            onComment={(card, text) => actions.addComment(card, text)}
            onDeleteComment={(card, id) => void actions.deleteComment(card, id)}
          />
        ))}
      </div>

      {board.share_key && (
        <RetroShareDialog
          retroId={board.id}
          shareKey={board.share_key}
          guestsAllowed={board.settings.allow_guests}
          open={shareOpen}
          onOpenChange={setShareOpen}
        />
      )}
      {board.can_manage && (
        <RetroSettingsDialog board={board} open={settingsOpen} onOpenChange={setSettingsOpen} onSave={actions.update} />
      )}
      <ConfirmModal
        show={confirm !== null}
        type={confirm?.kind === "rotate" ? "warning" : "danger"}
        title={t(`retro__confirm_${confirm?.kind ?? "card"}_title`)}
        message={t(`retro__confirm_${confirm?.kind ?? "card"}_message`)}
        confirmText={confirm?.kind === "rotate" ? t("retro__rotate_key") : t("retro__delete")}
        cancelText={t("retro__cancel")}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          const target = confirm;
          setConfirm(null);
          if (target?.kind === "card") await actions.deleteCard(target.card);
          if (target?.kind === "rotate") {
            const next = (await actions.update({ rotate_key: true })) as { share_key?: string } | null;
            // Keep this tab on a working link after the old one stops working.
            if (next?.share_key) router.replace(retroBoardPath(board.id, next.share_key));
          }
          if (target?.kind === "retro" && (await actions.remove())) router.push(retroPath());
        }}
      />
    </div>
  );
}
