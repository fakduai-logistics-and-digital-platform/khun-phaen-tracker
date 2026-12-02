"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";
import { colorOf, DEFAULT_COLUMNS, RETRO_COLORS, type RetroColor, type RetroColumn } from "@/lib/retro/types";
import { cn } from "@/lib/utils";

const MAX_COLUMNS = 8;

export function RetroCreateDialog({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (input: { title: string; columns: RetroColumn[]; max_votes: number }) => Promise<boolean>;
}) {
  const { t, locale } = useI18n();
  const defaultTitle = `Retro ${new Date().toLocaleDateString(locale === "th" ? "th-TH" : "en-US", { day: "numeric", month: "short", year: "numeric" })}`;
  const [title, setTitle] = useState(defaultTitle);
  const [columns, setColumns] = useState<RetroColumn[]>(DEFAULT_COLUMNS);
  const [maxVotes, setMaxVotes] = useState("0");
  const [saving, setSaving] = useState(false);
  const votes = Number(maxVotes);
  const valid =
    title.trim().length > 0 &&
    columns.length > 0 &&
    columns.every((c) => c.title.trim()) &&
    Number.isInteger(votes) &&
    votes >= 0 &&
    votes <= 50;

  function reset() {
    setTitle(defaultTitle);
    setColumns(DEFAULT_COLUMNS);
    setMaxVotes("0");
  }

  function patchColumn(index: number, patch: Partial<RetroColumn>) {
    setColumns((list) => list.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  async function submit() {
    if (!valid || saving) return;
    setSaving(true);
    const created = await onCreate({
      title: title.trim(),
      columns: columns.map((c) => ({ ...c, title: c.title.trim() })),
      max_votes: votes,
    });
    setSaving(false);
    if (created) reset();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("retro__create_title")}</DialogTitle>
          <DialogDescription>{t("retro__create_desc")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="retro-title">{t("retro__field_title")}</Label>
            <Input id="retro-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">{t("retro__field_columns")}</legend>
            {columns.map((column, index) => (
              <div key={index} className="flex items-center gap-2">
                <Select value={column.color} onValueChange={(v) => patchColumn(index, { color: v as RetroColor })}>
                  <SelectTrigger className="w-16 shrink-0" aria-label={t("retro__field_color")}>
                    <SelectValue>
                      <span className={cn("size-3 rounded-full", colorOf(column.color).dot)} />
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {RETRO_COLORS.map((color) => (
                      <SelectItem key={color} value={color}>
                        <span className={cn("size-3 rounded-full", colorOf(color).dot)} />
                        {t(`retro__color_${color}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={column.title}
                  maxLength={60}
                  aria-label={t("retro__field_column_title", { n: index + 1 })}
                  onChange={(e) => patchColumn(index, { title: e.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={columns.length === 1}
                  aria-label={t("retro__remove_column", { column: column.title || index + 1 })}
                  onClick={() => setColumns((list) => list.filter((_, i) => i !== index))}
                >
                  <X />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2"
              disabled={columns.length >= MAX_COLUMNS}
              onClick={() => setColumns((list) => [...list, { title: "", color: "slate" }])}
            >
              <Plus className="size-4" />
              {t("retro__add_column")}
            </Button>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="retro-votes">{t("retro__field_max_votes")}</Label>
            <Input
              id="retro-votes"
              type="number"
              min={0}
              max={50}
              value={maxVotes}
              className="w-28"
              onChange={(e) => setMaxVotes(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t("retro__field_max_votes_hint")}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("retro__cancel")}
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              {t("retro__create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
