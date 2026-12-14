"use client";

import { Minus, Plus, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n";
import type { RetroBoard, RetroSettings } from "@/lib/retro/types";

const SWITCHES: { key: keyof RetroSettings; group: "board" | "cards" }[] = [
  { key: "hide_cards", group: "board" },
  { key: "disable_voting", group: "board" },
  { key: "hide_vote_count", group: "board" },
  { key: "allow_guests", group: "board" },
  { key: "one_vote_per_card", group: "cards" },
  { key: "allow_cards", group: "cards" },
  { key: "allow_move", group: "cards" },
  { key: "allow_comments", group: "cards" },
  { key: "show_dates", group: "cards" },
];

/** Host switches for the whole board. Changes apply for everyone at once. */
export function RetroFacilitatorPanel({
  board,
  onUpdate,
}: {
  board: RetroBoard;
  onUpdate: (patch: Record<string, unknown>) => Promise<unknown>;
}) {
  const { t } = useI18n();

  function row(key: keyof RetroSettings) {
    const id = `retro-setting-${key}`;
    return (
      <div key={key} className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Label htmlFor={id} className="text-sm font-medium">
            {t(`retro__setting_${key}`)}
          </Label>
          <p className="text-xs text-muted-foreground">{t(`retro__setting_${key}_hint`)}</p>
        </div>
        <Switch
          id={id}
          checked={board.settings[key]}
          onCheckedChange={(checked) => void onUpdate({ settings: { [key]: checked } })}
        />
      </div>
    );
  }

  const votes = board.max_votes;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="gap-2">
          <SlidersHorizontal className="size-4" />
          {t("retro__facilitator")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-4">
        <div>
          <h3 className="text-sm font-semibold">{t("retro__facilitator")}</h3>
          <p className="text-xs text-muted-foreground">{t("retro__facilitator_desc")}</p>
        </div>
        <div className="space-y-3">{SWITCHES.filter((s) => s.group === "board").map((s) => row(s.key))}</div>
        <Separator />
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">{t("retro__field_max_votes")}</p>
            <p className="text-xs text-muted-foreground">{t("retro__field_max_votes_hint")}</p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              disabled={votes <= 0}
              aria-label={t("retro__votes_fewer")}
              onClick={() => void onUpdate({ max_votes: votes - 1 })}
            >
              <Minus />
            </Button>
            <span className="w-8 text-center text-sm tabular-nums">{votes === 0 ? "∞" : votes}</span>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={votes >= 50}
              aria-label={t("retro__votes_more")}
              onClick={() => void onUpdate({ max_votes: votes + 1 })}
            >
              <Plus />
            </Button>
          </div>
        </div>
        <Separator />
        <div className="space-y-3">{SWITCHES.filter((s) => s.group === "cards").map((s) => row(s.key))}</div>
      </PopoverContent>
    </Popover>
  );
}
