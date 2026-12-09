"use client";

import { useMemo } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useI18n } from "@/lib/i18n";
import { tOr } from "@/components/workspace/t-or";
import { summarizeRun, type CaseRef, type Counts } from "./tc-run-stats";
import type { Suite, TestRun, TestRunDetail } from "./tc-types";

type TcRunSummaryProps = {
  detail: TestRunDetail;
  runs: TestRun[];
  suites: Suite[];
};

const SEGMENTS = [
  { key: "passed", className: "bg-success" },
  { key: "failed", className: "bg-destructive" },
  { key: "blocked", className: "bg-warning" },
  { key: "other", className: "bg-muted-foreground/40" },
] as const;

function StackedBar({ counts }: { counts: Counts }) {
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      {SEGMENTS.map(({ key, className }) =>
        counts[key] ? (
          <div key={key} className={className} style={{ width: `${(counts[key] / counts.total) * 100}%` }} />
        ) : null,
      )}
    </div>
  );
}

function BreakdownRow({ label, counts }: { label: string; counts: Counts }) {
  const executed = counts.passed + counts.failed + counts.blocked;
  const rate = executed ? Math.round((counts.passed / executed) * 100) : null;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium">{label}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {counts.passed}/{counts.total}
          {rate !== null && ` · ${rate}%`}
        </span>
      </div>
      <StackedBar counts={counts} />
    </div>
  );
}

function CaseList({ items, tone }: { items: CaseRef[]; tone: string }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {items.map((item) => (
        <li key={item.caseId} className="flex min-w-0 items-baseline gap-2">
          <span className={`shrink-0 font-mono text-xs ${tone}`}>TC-{item.testNo ?? "?"}</span>
          <span className="truncate">{item.name}</span>
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="gap-3 py-4 shadow-none">
      <CardHeader className="px-4">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
      </CardHeader>
      <CardContent className="px-4">{children}</CardContent>
    </Card>
  );
}

export function TcRunSummary({ detail, runs, suites }: TcRunSummaryProps) {
  const { t } = useI18n();
  const summary = useMemo(
    () => summarizeRun(detail, runs, suites, t("tc__summary_no_suite")),
    [detail, runs, suites, t],
  );
  const { overall, passRate, previousPassRate } = summary;
  const delta = passRate !== null && previousPassRate !== null ? passRate - previousPassRate : null;

  return (
    <div className="space-y-4 p-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="gap-1 py-4 shadow-none">
          <CardContent className="space-y-1 px-4">
            <p className="text-sm text-muted-foreground">{t("tc__summary_pass_rate")}</p>
            <p className="text-3xl font-semibold tabular-nums">{passRate === null ? "—" : `${passRate}%`}</p>
            {delta !== null && summary.previousName && (
              <p
                className={`flex items-center gap-1 text-xs ${delta >= 0 ? "text-success" : "text-destructive"}`}
                title={summary.previousName}
              >
                {delta >= 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
                {t("tc__summary_vs_previous", { value: `${delta > 0 ? "+" : ""}${delta}` })}
              </p>
            )}
          </CardContent>
        </Card>
        <Card className="gap-1 py-4 shadow-none">
          <CardContent className="space-y-2 px-4">
            <p className="text-sm text-muted-foreground">{t("tc__summary_progress")}</p>
            <p className="text-3xl font-semibold tabular-nums">{summary.progress}%</p>
            <Progress value={summary.progress} className="h-1.5" />
          </CardContent>
        </Card>
        <Card className="gap-1 py-4 shadow-none">
          <CardContent className="space-y-1 px-4">
            <p className="text-sm text-muted-foreground">{t("tcopt__status_failed")}</p>
            <p className="text-3xl font-semibold tabular-nums text-destructive">{overall.failed}</p>
          </CardContent>
        </Card>
        <Card className="gap-1 py-4 shadow-none">
          <CardContent className="space-y-1 px-4">
            <p className="text-sm text-muted-foreground">{t("tcopt__status_blocked")}</p>
            <p className="text-3xl font-semibold tabular-nums text-warning">{overall.blocked}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Panel title={t("tc__summary_by_suite")}>
          <div className="space-y-4">
            {summary.bySuite.map((group) => (
              <BreakdownRow key={group.id || "none"} label={group.name} counts={group.counts} />
            ))}
          </div>
        </Panel>
        <Panel title={t("tc__summary_by_priority")}>
          <div className="space-y-4">
            {summary.byPriority.map((group) => (
              <BreakdownRow
                key={group.priority}
                label={tOr(t, `priority__${group.priority}`, group.priority)}
                counts={group.counts}
              />
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={t("tc__summary_regressions", { count: summary.regressions.length })}>
          {summary.regressions.length ? (
            <CaseList items={summary.regressions} tone="text-destructive" />
          ) : (
            <p className="text-sm text-muted-foreground">
              {summary.previousName ? t("tc__summary_none") : t("tc__summary_no_previous")}
            </p>
          )}
        </Panel>
        <Panel title={t("tc__summary_fixed", { count: summary.fixes.length })}>
          {summary.fixes.length ? (
            <CaseList items={summary.fixes} tone="text-success" />
          ) : (
            <p className="text-sm text-muted-foreground">
              {summary.previousName ? t("tc__summary_none") : t("tc__summary_no_previous")}
            </p>
          )}
        </Panel>
        <Panel title={t("tc__summary_flaky", { count: summary.flaky.length })}>
          {summary.flaky.length ? (
            <ul className="space-y-1.5 text-sm">
              {summary.flaky.map((item) => (
                <li key={item.caseId} className="flex min-w-0 items-baseline gap-2">
                  <span className="shrink-0 font-mono text-xs text-warning">TC-{item.testNo ?? "?"}</span>
                  <span className="truncate">{item.name}</span>
                  <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                    {t("tc__summary_flips", { flips: item.flips, runs: item.runs })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("tc__summary_none")}</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
