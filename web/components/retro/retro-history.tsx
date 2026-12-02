"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessagesSquare, Plus } from "lucide-react";
import { PaginationFooter } from "@/components/shared/pagination-footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n";
import { retroBoardPath } from "@/lib/routes";
import type { useRetroList } from "@/lib/retro/use-retro";
import { RetroCreateDialog } from "./retro-create-dialog";

const PAGE_SIZE = 20;

/** Every retro, newest first, with who hosted it and how much it collected. */
export function RetroHistory({
  list,
}: {
  list: ReturnType<typeof useRetroList>;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(locale === "th" ? "th-TH" : "en-US", { dateStyle: "medium" });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <MessagesSquare className="size-6 text-muted-foreground" />
            {t("retro__title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("retro__subtitle")}</p>
        </div>
        <Button className="gap-2 self-start" onClick={() => setCreating(true)}>
          <Plus className="size-4" />
          {t("retro__new")}
        </Button>
      </div>

      {list.retros.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card px-4 py-16 text-center">
          <MessagesSquare className="mx-auto mb-4 size-10 text-muted-foreground" />
          <p className="font-medium">{t("retro__empty_title")}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{t("retro__empty_desc")}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("retro__col_title")}</TableHead>
                <TableHead>{t("retro__col_host")}</TableHead>
                <TableHead>{t("retro__col_date")}</TableHead>
                <TableHead className="text-end">{t("retro__col_cards")}</TableHead>
                <TableHead className="text-end">{t("retro__col_votes")}</TableHead>
                <TableHead>{t("retro__col_status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.retros.map((retro) => (
                <TableRow key={retro.id}>
                  <TableCell className="font-medium">
                    <Link href={retroBoardPath(retro.id, retro.share_key)} className="hover:underline">
                      {retro.title}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{retro.host_name}</TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">{date(retro.created_at)}</TableCell>
                  <TableCell className="text-end tabular-nums">{retro.card_count ?? 0}</TableCell>
                  <TableCell className="text-end tabular-nums">{retro.vote_count ?? 0}</TableCell>
                  <TableCell>
                    <Badge variant={retro.status === "open" ? "secondary" : "outline"}>
                      {retro.status === "open" ? t("retro__status_open") : t("retro__status_closed")}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {list.total > PAGE_SIZE && (
            <PaginationFooter
              currentPage={list.page}
              totalPages={Math.ceil(list.total / PAGE_SIZE)}
              totalTasks={list.total}
              pageSize={PAGE_SIZE}
              onPageChange={list.setPage}
            />
          )}
        </div>
      )}

      <RetroCreateDialog
        open={creating}
        onOpenChange={setCreating}
        onCreate={async (input) => {
          const retro = await list.create(input);
          if (!retro) return false;
          setCreating(false);
          router.push(retroBoardPath(retro.id, retro.share_key));
          return true;
        }}
      />
    </div>
  );
}
