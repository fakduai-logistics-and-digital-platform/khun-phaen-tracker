"use client";

import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { getStatusClass, getStatusLabel, isOverdue } from "@/components/workspace/table-view-config";
import { useI18n } from "@/lib/i18n";
import { setWorkspaceRoom } from "@/lib/room";
import { taskPath } from "@/lib/routes";
import type { CompletedTask, TeamGroup, TeamTask } from "@/lib/team/use-team-activity";
import { cn } from "@/lib/utils";
import { setWorkspaceId } from "@/lib/workspace";

export function useRelativeTime() {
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

function openWorkspace(task: TeamTask | CompletedTask) {
  const ws = task.workspace;
  setWorkspaceId(ws.id, ws.name, ws.owner_id, ws.color, ws.icon, ws.short_name);
  setWorkspaceRoom(ws.id, ws.room_code);
}

export function TaskRow({
  task,
  groupKind,
  showStatus,
  relative,
  newTab,
}: {
  task: TeamTask | CompletedTask;
  groupKind: TeamGroup["kind"];
  showStatus: boolean;
  relative: (iso: string) => string;
  /** Open the task page in a new browser tab. */
  newTab?: boolean;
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
        {...(newTab ? { target: "_blank", rel: "noopener" } : {})}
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
