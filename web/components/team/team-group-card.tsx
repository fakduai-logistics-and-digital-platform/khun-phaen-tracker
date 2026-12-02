"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarClock, CircleCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getStatusClass, getStatusLabel, isOverdue } from "@/components/workspace/table-view-config";
import { getWorkspaceIcon } from "@/lib/dashboard/workspace-options";
import { useI18n } from "@/lib/i18n";
import { setWorkspaceRoom } from "@/lib/room";
import { taskPath } from "@/lib/routes";
import { ACTIVE_STATUSES, type ActiveStatus, type CompletedSummary, type TeamGroup, type TeamTask } from "@/lib/team/use-team-activity";
import { cn } from "@/lib/utils";
import { setWorkspaceId } from "@/lib/workspace";

const TASKS_PER_PAGE = 5;

/** Solid tones of the status hues used across the task views, for the workload bar. */
const STATUS_TONE: Record<ActiveStatus, string> = {
  "in-progress": "bg-blue-500",
  "in-test": "bg-purple-500",
  todo: "bg-amber-500",
  pending: "bg-slate-400 dark:bg-slate-500",
};

function useRelativeTime() {
  const { locale } = useI18n();
  const format = new Intl.RelativeTimeFormat(locale === "th" ? "th-TH" : "en-US", { numeric: "auto" });
  return (iso: string) => {
    const time = new Date(iso).getTime();
    if (Number.isNaN(time)) return "";
    const minutes = Math.round((time - Date.now()) / 60000);
    if (Math.abs(minutes) < 60) return format.format(minutes, "minute");
    const hours = Math.round(minutes / 60);
    if (Math.abs(hours) < 24) return format.format(hours, "hour");
    return format.format(Math.round(hours / 24), "day");
  };
}

function openWorkspace(task: TeamTask) {
  const ws = task.workspace;
  setWorkspaceId(ws.id, ws.name, ws.owner_id, ws.color, ws.icon, ws.short_name);
  setWorkspaceRoom(ws.id, ws.room_code);
}

function GroupMark({ group }: { group: TeamGroup }) {
  if (group.kind === "workspace") {
    const Icon = getWorkspaceIcon(group.workspace.icon);
    const color = group.workspace.color || "#10b981";
    return (
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: `${color}1a`, color }}
      >
        <Icon className="size-4" />
      </span>
    );
  }
  const { assignee } = group;
  return (
    <Avatar className="size-9">
      {assignee?.avatar_url && <AvatarImage src={assignee.avatar_url} alt="" />}
      <AvatarFallback
        className={cn("text-sm font-medium", assignee && "text-white")}
        style={assignee ? { backgroundColor: assignee.color || "#6366f1" } : undefined}
      >
        {assignee ? assignee.name[0]?.toUpperCase() : "?"}
      </AvatarFallback>
    </Avatar>
  );
}

/** One bar for the group's open work, split by status, with the counts spelled out beside it. */
function WorkloadBar({ tasks }: { tasks: TeamTask[] }) {
  const { t } = useI18n();
  const counts = ACTIVE_STATUSES.map((status) => ({
    status,
    count: tasks.filter((task) => task.status === status).length,
  })).filter((c) => c.count > 0);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {counts.map(({ status, count }) => (
          <span key={status} className={STATUS_TONE[status]} style={{ flexGrow: count }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {counts.length === 0 && <li>{t("team__no_open_tasks")}</li>}
        {counts.map(({ status, count }) => (
          <li key={status} className="flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", STATUS_TONE[status])} />
            <span>{getStatusLabel(status, t)}</span>
            <span className="tabular-nums text-foreground">{count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TaskRow({
  task,
  groupKind,
  showStatus,
  relative,
}: {
  task: TeamTask;
  groupKind: TeamGroup["kind"];
  showStatus: boolean;
  relative: (iso: string) => string;
}) {
  const { t } = useI18n();
  const overdue = !!task.dueDate && isOverdue(task.dueDate, task.status);
  const code = task.workspace.short_name && task.taskNumber ? `${task.workspace.short_name}-${task.taskNumber}` : "";
  const context =
    groupKind === "person"
      ? task.workspace.name
      : task.assignees.map((a) => a.name).join(", ") || t("team__unassigned");

  return (
    <li>
      <Link
        href={taskPath(task.workspace.id, task.id)}
        onClick={() => openWorkspace(task)}
        className="flex h-full flex-col gap-1 rounded-md px-2 py-2 transition-colors hover:bg-muted/60 @md:flex-row @md:items-center @md:gap-3"
      >
        {showStatus && (
          <span
            className={cn(
              "w-fit shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium @md:w-24 @md:text-center",
              getStatusClass(task.status),
            )}
          >
            {getStatusLabel(task.status, t)}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-sm">
          {code && <span className="me-2 text-muted-foreground tabular-nums">{code}</span>}
          {task.title || t("team__untitled")}
        </span>
        <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
          <span className="flex max-w-40 items-center gap-1.5">
            {groupKind === "person" && (
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: task.workspace.color || "#10b981" }}
              />
            )}
            <span className="truncate">{context}</span>
          </span>
          {overdue ? (
            <span className="flex items-center gap-1 text-destructive">
              <CalendarClock className="size-3.5" />
              {t("team__overdue")}
            </span>
          ) : (
            task.updatedAt && <span className="tabular-nums">{relative(task.updatedAt)}</span>
          )}
        </span>
      </Link>
    </li>
  );
}

export function TeamGroupCard({
  group,
  tasks,
  showStatus,
  wide,
  completed,
  sprintName,
}: {
  group: TeamGroup;
  /** The group's tasks that pass the current filters, already sorted. */
  tasks: TeamTask[];
  showStatus: boolean;
  /** List layout: the name and the workload bar share one header row when the card is wide enough. */
  wide: boolean;
  /** Done or tested tasks for this person or workspace; left out for the unassigned group. */
  completed?: CompletedSummary;
  /** Workspace view: the current sprint the counts come from, when the workspace has one. */
  sprintName?: string;
}) {
  const { t } = useI18n();
  const relative = useRelativeTime();
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(tasks.length / TASKS_PER_PAGE));
  const current = Math.min(page, totalPages);
  const from = (current - 1) * TASKS_PER_PAGE;
  const pageTasks = tasks.slice(from, from + TASKS_PER_PAGE);

  const title = group.kind === "workspace" ? group.workspace.name : (group.assignee?.name ?? t("team__unassigned"));
  const subtitle =
    group.kind === "workspace"
      ? [
          sprintName && t("team__sprint_label", { name: sprintName }),
          t("team__people_count", {
            count: new Set(group.tasks.flatMap((task) => task.assignees.map((a) => a.user_id || a.name))).size,
          }),
        ]
          .filter(Boolean)
          .join(" · ")
      : t("team__in_workspaces", {
          count: new Set([...group.tasks.map((task) => task.workspace.id), ...(completed?.workspaceIds ?? [])]).size,
        });

  return (
    <Card className="@container gap-0 py-0">
      <CardHeader
        className={cn(
          "flex flex-col gap-4 border-b px-4 py-4",
          wide && "@xl:flex-row @xl:items-center @xl:gap-8",
        )}
      >
        <div className={cn("flex w-full items-center gap-3", wide && "@xl:w-56 @xl:shrink-0")}>
          <GroupMark group={group} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-semibold">{title}</h3>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
          {!(group.kind === "person" && !group.assignee) && (
            <dl className="flex shrink-0 gap-4 text-end">
              <div title={t("team__total_hint")}>
                <dt className="text-xs text-muted-foreground">{t("team__total")}</dt>
                <dd className="text-sm font-semibold tabular-nums">{group.tasks.length + (completed?.count ?? 0)}</dd>
              </div>
              <div title={t("team__completed_hint")}>
                <dt className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
                  <CircleCheck className="size-3.5 text-success" />
                  {t("team__completed")}
                </dt>
                <dd className="text-sm font-semibold tabular-nums">{completed?.count ?? 0}</dd>
              </div>
            </dl>
          )}
        </div>
        <div className="w-full min-w-0">
          <WorkloadBar tasks={group.tasks} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col px-2 py-2">
        {pageTasks.length === 0 && (
          <p className="px-2 py-2 text-sm text-muted-foreground">{t("team__no_tasks_in_filter")}</p>
        )}
        <ul className="flex flex-col">
          {pageTasks.map((task) => (
            <TaskRow
              key={`${task.workspace.id}:${task.id}`}
              task={task}
              groupKind={group.kind}
              showStatus={showStatus}
              relative={relative}
            />
          ))}
        </ul>
        {totalPages > 1 && (
          <div className="mt-1 flex items-center justify-between gap-2 border-t px-2 pt-2">
            <span className="text-xs text-muted-foreground tabular-nums">
              {t("pagination__showing", {
                from: from + 1,
                to: from + pageTasks.length,
                total: tasks.length,
              })}
            </span>
            <nav className="flex items-center gap-1" aria-label={t("team__task_pages", { name: title })}>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={current <= 1}
                onClick={() => setPage(current - 1)}
                aria-label={t("users__go_prev")}
              >
                <ChevronLeft />
              </Button>
              <span className="min-w-10 text-center text-xs tabular-nums">
                {current}/{totalPages}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={current >= totalPages}
                onClick={() => setPage(current + 1)}
                aria-label={t("users__go_next")}
              >
                <ChevronRight />
              </Button>
            </nav>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
