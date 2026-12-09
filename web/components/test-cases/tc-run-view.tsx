"use client";

import { useState } from "react";
import Link from "next/link";
import { Bug, ChevronLeft, Play, Trash2 } from "lucide-react";
import { PropertySelect } from "@/components/task-detail/property-select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/lib/i18n";
import { taskPath } from "@/lib/routes";
import { useStore } from "@/lib/store";
import { currentWorkspaceShortName } from "@/lib/stores/workspace";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { tOr } from "@/components/workspace/t-or";
import { TcFailReasonDialog } from "./tc-fail-reason-dialog";
import { TcRunnerDialog } from "./tc-runner-dialog";
import { TcRunRunner } from "./tc-run-runner";
import { TcRunSummary } from "./tc-run-summary";
import { RUN_CASE_STATUSES, RUN_ROW_TONE } from "./tc-options";
import type { Suite, TestRun, TestRunCaseDetail, TestRunDetail } from "./tc-types";

type TcRunViewProps = {
  detail: TestRunDetail | null;
  loading: boolean;
  isAuthorized: boolean;
  updatingCaseId: string | null;
  onBack: () => void;
  onUpdateRunStatus: (status: string) => void;
  onDeleteRun: () => void;
  onUpdateCaseStatus: (caseId: string, status: string, note?: string) => void;
  onViewCase: (entry: TestRunCaseDetail) => void;
  workspaceId: string;
  runs: TestRun[];
  suites: Suite[];
  bugs: Record<string, Task[]>;
  creatingBugId: string | null;
  onCreateBug: (entry: TestRunCaseDetail) => void;
};

const RUN_STATUS_BADGE: Record<string, { key: string; className: string }> = {
  completed: {
    key: "tc__run_status_completed",
    className: "bg-success/15 text-success",
  },
  aborted: {
    key: "tc__run_status_aborted",
    className: "bg-destructive/15 text-destructive",
  },
  running: {
    key: "tc__run_status_running",
    className: "bg-warning/15 text-warning",
  },
};

const STAT_ITEMS = [
  { key: "passed", label: "tcopt__status_passed", className: "text-success" },
  {
    key: "failed",
    label: "tcopt__status_failed",
    className: "text-destructive",
  },
  { key: "blocked", label: "tcopt__status_blocked", className: "text-warning" },
  {
    key: "skipped",
    label: "tcopt__run_skipped",
    className: "text-muted-foreground",
  },
  {
    key: "invalid",
    label: "tcopt__run_invalid",
    className: "text-muted-foreground",
  },
  {
    key: "pending",
    label: "tcopt__run_pending",
    className: "text-muted-foreground",
  },
] as const;

const ROW_GRID = "grid grid-cols-[60px_76px_1fr_140px] items-center gap-3";

const PRIORITY_VARIANT = { high: "destructive", medium: "secondary" } as const;

export function TcRunView({
  detail,
  loading,
  isAuthorized,
  updatingCaseId,
  onBack,
  onUpdateRunStatus,
  onDeleteRun,
  onUpdateCaseStatus,
  onViewCase,
  workspaceId,
  runs,
  suites,
  bugs,
  creatingBugId,
  onCreateBug,
}: TcRunViewProps) {
  const { t } = useI18n();
  const shortName = useStore(currentWorkspaceShortName);
  const [runnerOpen, setRunnerOpen] = useState(false);
  const [tab, setTab] = useState<"cases" | "summary">("cases");
  const [failingEntry, setFailingEntry] = useState<TestRunCaseDetail | null>(
    null,
  );
  const badge = detail
    ? (RUN_STATUS_BADGE[detail.status] ?? RUN_STATUS_BADGE.running)
    : null;
  const stats = detail?.stats;
  const creatorName = detail?.created_by_name || detail?.created_by;

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b px-6 py-4">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("tc__back_to_suites")}
          onClick={onBack}
        >
          <ChevronLeft />
        </Button>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <h2 className="truncate text-base font-semibold">
            {detail?.name ?? t("tc__run_fallback_name")}
          </h2>
          {badge && (
            <Badge
              variant="secondary"
              className={cn("shrink-0", badge.className)}
            >
              {t(badge.key)}
            </Badge>
          )}
        </div>
        {isAuthorized && (
          <>
            {detail?.status === "running" ? (
              <>
                {detail.test_cases.length > 0 && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setRunnerOpen(true)}>
                    <Play />
                    {t("tc__runner_start")}
                  </Button>
                )}
                <TcRunnerDialog runId={detail.id} />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onUpdateRunStatus("completed")}
                >
                  {t("tc__mark_complete")}
                </Button>
              </>
            ) : detail?.status === "completed" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onUpdateRunStatus("running")}
              >
                {t("tc__reopen")}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              title={t("tc__title_delete_run")}
              aria-label={t("tc__title_delete_run")}
              onClick={onDeleteRun}
            >
              <Trash2 />
            </Button>
          </>
        )}
      </div>

      {detail && stats && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b px-6 py-3 text-sm">
          <span className="text-muted-foreground">
            {t("tc__stat_total", { count: stats.total })}
          </span>
          {STAT_ITEMS.map(({ key, label, className }) =>
            stats[key] ? (
              <span key={key} className={className}>
                {stats[key]} {t(label)}
              </span>
            ) : null,
          )}
          {creatorName && (
            <span className="flex items-center gap-2 text-muted-foreground">
              {t("tc__created_by")}
              <Avatar className="size-5">
                {detail.created_by_avatar_url && (
                  <AvatarImage src={detail.created_by_avatar_url} alt="" />
                )}
                <AvatarFallback
                  className="text-xs font-medium text-white"
                  style={{
                    backgroundColor: detail.created_by_color || "#6366f1",
                  }}
                >
                  {creatorName[0].toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="font-medium text-foreground">{creatorName}</span>
            </span>
          )}
          <Progress
            value={
              stats.total ? Math.round((stats.passed / stats.total) * 100) : 0
            }
            className="h-1.5 min-w-20 flex-1 bg-muted [&>div]:bg-success"
          />
        </div>
      )}

      {detail && (
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as "cases" | "summary")}
          className="shrink-0 border-b px-6 py-2"
        >
          <TabsList>
            <TabsTrigger value="cases">{t("tc__tab_cases")}</TabsTrigger>
            <TabsTrigger value="summary">{t("tc__tab_summary")}</TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex h-48 items-center justify-center text-muted-foreground">
            <div className="size-6 animate-spin rounded-full border-2 border-border border-t-primary" />
          </div>
        ) : detail && tab === "summary" ? (
          <TcRunSummary detail={detail} runs={runs} suites={suites} />
        ) : detail ? (
          <>
            <div
              className={cn(
                ROW_GRID,
                "border-b bg-muted/50 px-5 py-2 text-xs font-medium text-muted-foreground",
              )}
            >
              <span>#</span>
              <span />
              <span>{t("tc__test_case")}</span>
              <span>{t("tc__status")}</span>
            </div>
            <div className="divide-y">
              {detail.test_cases.map((entry) => {
                const locked =
                  updatingCaseId === entry.test_case_id ||
                  detail.status === "completed";
                return (
                  <div
                    key={entry.test_case_id}
                    className={cn(
                      ROW_GRID,
                      "border-l-4 py-3 pl-4 pr-5 transition-colors",
                      RUN_ROW_TONE[entry.status] ??
                        "border-l-transparent hover:bg-muted/50",
                    )}
                  >
                    <button
                      type="button"
                      className="text-left font-mono text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
                      title={t("tc__title_view_case")}
                      onClick={() => onViewCase(entry)}
                    >
                      TC-{entry.test_case?.test_no ?? "?"}
                    </button>
                    <Badge
                      variant={
                        PRIORITY_VARIANT[entry.test_case?.priority as "high"] ??
                        "outline"
                      }
                    >
                      {entry.test_case?.priority
                        ? tOr(
                            t,
                            `priority__${entry.test_case.priority}`,
                            entry.test_case.priority,
                          )
                        : "—"}
                    </Badge>
                    <div className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {entry.test_case?.name ?? entry.test_case_id}
                      </span>
                      {entry.status === "failed" && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {(bugs[entry.test_case_id] ?? []).map((bug) => (
                            <Link
                              key={String(bug.id)}
                              href={taskPath(workspaceId, String(bug.id))}
                              className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-xs text-muted-foreground transition-colors hover:text-primary"
                            >
                              <Bug className="size-3" />
                              {bug.task_number
                                ? `${bug.workspace_short_name || shortName || "TASK"}-${bug.task_number}`
                                : t("tc__bug_open")}
                            </Link>
                          ))}
                          {isAuthorized && !(bugs[entry.test_case_id] ?? []).length && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-6 gap-1 px-2 text-xs"
                              disabled={creatingBugId === entry.test_case_id}
                              onClick={() => onCreateBug(entry)}
                            >
                              <Bug className="size-3" />
                              {t("tc__bug_create")}
                            </Button>
                          )}
                        </div>
                      )}
                      {entry.status === "failed" && entry.note && (
                        <span
                          className="mt-0.5 block truncate text-xs text-muted-foreground"
                          title={entry.note}
                        >
                          {entry.note}
                        </span>
                      )}
                    </div>
                    <PropertySelect
                      id={`run-case-status-${entry.test_case_id}`}
                      value={entry.status}
                      options={RUN_CASE_STATUSES}
                      disabled={!isAuthorized || locked}
                      onSelect={(v) => {
                        if (v === "failed") setFailingEntry(entry);
                        else onUpdateCaseStatus(entry.test_case_id, String(v));
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
      </div>

      {runnerOpen && detail && (
        <TcRunRunner
          detail={detail}
          updating={updatingCaseId !== null}
          onClose={() => setRunnerOpen(false)}
          onUpdateCaseStatus={onUpdateCaseStatus}
        />
      )}

      <TcFailReasonDialog
        key={failingEntry?.test_case_id ?? "none"}
        open={!!failingEntry}
        caseLabel={`TC-${failingEntry?.test_case?.test_no ?? "?"}`}
        initialReason={failingEntry?.note ?? ""}
        onCancel={() => setFailingEntry(null)}
        onConfirm={(reason) => {
          if (failingEntry)
            onUpdateCaseStatus(failingEntry.test_case_id, "failed", reason);
          setFailingEntry(null);
        }}
      />
    </div>
  );
}
