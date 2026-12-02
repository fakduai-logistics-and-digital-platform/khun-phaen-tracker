"use client";

import { useEffect, useState } from "react";
import { Pause, Play, Plus, Square, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useI18n } from "@/lib/i18n";
import type { RetroBoard } from "@/lib/retro/types";
import { cn } from "@/lib/utils";

const PRESETS = [3, 5, 10, 15];

function format(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Milliseconds left on the shared timer, ticking locally and corrected by the server's clock. */
function useRemaining(board: RetroBoard) {
  const { timer } = board;
  const [skew] = useState(() => board.server_now - Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!timer?.ends_at_ms) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [timer?.ends_at_ms]);
  if (!timer) return null;
  if (timer.remaining_ms !== null) return timer.remaining_ms;
  return (timer.ends_at_ms ?? 0) - (now + skew);
}

/** Shared countdown everyone sees; only the host can start, extend, pause or stop it. */
export function RetroTimer({
  board,
  onTimer,
}: {
  board: RetroBoard;
  onTimer: (step: Record<string, unknown>) => Promise<unknown>;
}) {
  const { t } = useI18n();
  const [minutes, setMinutes] = useState("5");
  const remaining = useRemaining(board);
  const timer = board.timer;
  const running = !!timer?.ends_at_ms;
  const paused = timer?.remaining_ms !== null && timer?.remaining_ms !== undefined;
  const done = remaining !== null && remaining <= 0;
  const share = timer && timer.duration_ms > 0 && remaining !== null ? remaining / timer.duration_ms : 1;
  const tone = done || share <= 0.1 ? "text-destructive" : share <= 0.25 ? "text-warning" : "text-foreground";
  const manage = board.can_manage && board.status === "open";

  if (!timer && !manage) return null;

  const clock = timer && remaining !== null && (
    <span
      role="timer"
      aria-live={done ? "assertive" : "off"}
      className={cn("flex items-center gap-1.5 text-sm font-semibold tabular-nums", tone)}
    >
      <Timer className="size-4" />
      {done ? t("retro__timer_done") : format(remaining)}
      {paused && <span className="text-xs font-normal text-muted-foreground">{t("retro__timer_paused")}</span>}
    </span>
  );

  if (!manage) return <div className="flex h-9 items-center rounded-lg border px-3">{clock}</div>;

  return (
    <div className="flex items-center gap-1 rounded-lg border px-2 py-0.5">
      {timer ? (
        <>
          <span className="px-1">{clock}</span>
          <Button variant="ghost" size="icon-sm" aria-label={t("retro__timer_add")} title={t("retro__timer_add")} onClick={() => void onTimer({ action: "add", minutes: 1 })}>
            <Plus />
          </Button>
          {running && !done && (
            <Button variant="ghost" size="icon-sm" aria-label={t("retro__timer_pause")} onClick={() => void onTimer({ action: "pause" })}>
              <Pause />
            </Button>
          )}
          {paused && (
            <Button variant="ghost" size="icon-sm" aria-label={t("retro__timer_resume")} onClick={() => void onTimer({ action: "resume" })}>
              <Play />
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" aria-label={t("retro__timer_stop")} onClick={() => void onTimer({ action: "stop" })}>
            <Square />
          </Button>
        </>
      ) : (
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-2">
              <Timer className="size-4" />
              {t("retro__timer")}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 space-y-3">
            <p className="text-sm font-medium">{t("retro__timer_start_title")}</p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((m) => (
                <Button key={m} variant="outline" size="sm" onClick={() => void onTimer({ action: "start", minutes: m })}>
                  {t("retro__timer_minutes", { n: m })}
                </Button>
              ))}
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const m = Number(minutes);
                if (Number.isInteger(m) && m >= 1 && m <= 120) void onTimer({ action: "start", minutes: m });
              }}
            >
              <Input
                type="number"
                min={1}
                max={120}
                value={minutes}
                aria-label={t("retro__timer_custom")}
                onChange={(e) => setMinutes(e.target.value)}
              />
              <Button type="submit">{t("retro__timer_start")}</Button>
            </form>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
