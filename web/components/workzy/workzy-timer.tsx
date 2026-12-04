"use client";

import { Check, ExternalLink, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useI18n } from "@/lib/i18n";
import { useWorkzyTime } from "./use-workzy-time";

const WORKZY_CHECK_OUT_URL = "https://workzy-app.pages.dev/employee";

function clock(iso: string, locale: string) {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function timerText(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

/** Today's Workzy time in the page header, with details available on demand. */
export function WorkzyTimer() {
  const { t, locale } = useI18n();
  const progress = useWorkzyTime();
  if (!progress) return null;

  const duration = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor(seconds / 60) % 60;
    const s = seconds % 60;
    return h > 0 ? t("workzy__dur_hms", { h, m, s }) : t("workzy__dur_ms", { m, s });
  };
  const worked = t("workzy__worked", {
    time: duration(progress.workedSeconds),
  });
  const target = progress.kind === "target";
  const done = progress.kind === "done" || (target && progress.remainingSeconds === 0);
  const seconds = target && !done ? progress.remainingSeconds : progress.workedSeconds;
  const status =
    progress.kind === "done"
      ? t("workzy__checked_out")
      : done
        ? t("workzy__done")
        : target
          ? t("workzy__remaining", { time: duration(seconds) })
          : worked;
  const label = `${t("workzy__details_title")} · ${status}`;

  const rows: [string, string][] = [
    [t("workzy__label_check_in"), clock(progress.checkIn, locale)],
    ...(progress.checkOut
      ? ([[t("workzy__label_check_out"), clock(progress.checkOut, locale)]] as [string, string][])
      : []),
    ...(target && progress.leaveAt && !done
      ? ([[t("workzy__label_leave"), clock(progress.leaveAt, locale)]] as [string, string][])
      : []),
    [t("workzy__label_worked"), duration(progress.workedSeconds)],
    ...(target && !done
      ? ([[t("workzy__label_remaining"), duration(progress.remainingSeconds)]] as [string, string][])
      : []),
  ];

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground sm:w-auto sm:px-2"
          aria-label={label}
          title={label}
        >
          {done ? <Check aria-hidden="true" /> : <Timer aria-hidden="true" />}
          <span className="hidden text-sm font-medium tabular-nums sm:inline" aria-hidden="true">
            {timerText(seconds)}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("workzy__details_title")}</DialogTitle>
          <DialogDescription>{progress.kind === "open" ? t("workzy__no_target") : status}</DialogDescription>
        </DialogHeader>
        {target && <Progress value={progress.percent} className="h-2" aria-label={worked} />}
        <dl className="divide-y text-sm tabular-nums">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between py-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        {done && !progress.checkOut && (
          <Button asChild>
            <a href={WORKZY_CHECK_OUT_URL} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              {t("workzy__check_out_action")}
            </a>
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
