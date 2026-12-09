"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AssigneeMultiSelect } from "@/components/shared/assignee-multi-select";
import { CustomDatePicker } from "@/components/shared/custom-date-picker";
import { PaginationFooter } from "@/components/shared/pagination-footer";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { currentWorkspaceShortName } from "@/lib/stores/workspace";
import type { Assignee, Sprint, Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  PRIORITY_OPTIONS,
  dueDateOf,
  getStatusIcon,
  getStatusLabel,
  isOverdue,
  type PriorityValue,
} from "./table-view-config";

type Id = string | number;

const STATUSES: Task["status"][] = ["pending", "todo", "in-progress", "in-test", "tested", "done"];
const NO_SPRINT = "none";

const CELL = "border-r border-b p-0 align-top";
const CONTROL =
  "h-full min-h-10 w-full max-w-none rounded-none border-0 bg-transparent px-3 shadow-none focus-visible:ring-inset dark:bg-transparent dark:hover:bg-accent/40 hover:bg-accent/40";

function TitleCell({ task, onCommit }: { task: Task; onCommit: (title: string) => void }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const settled = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = field.current;
    if (!editing || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft, editing]);

  function finish(save: boolean) {
    if (settled.current) return;
    settled.current = true;
    const title = draft.trim();
    if (save && title && title !== task.title) onCommit(title);
    setEditing(false);
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          settled.current = false;
          setDraft(task.title);
          setEditing(true);
        }}
        className="block min-h-10 w-full px-3 py-2 text-start text-sm break-words whitespace-pre-wrap hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        {task.title}
      </button>
    );
  }

  return (
    <textarea
      ref={field}
      rows={1}
      value={draft}
      aria-label={t("tableView__column_title")}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        }
      }}
      className="block min-h-10 w-full resize-none bg-background px-3 py-2 text-sm ring-2 ring-primary outline-none ring-inset"
    />
  );
}

function SheetRow({
  task,
  index,
  shortName,
  sprints,
  assignees,
  onTaskUpdate,
  onStatusChange,
  onPriorityChange,
}: {
  task: Task;
  index: number;
  shortName: string | null;
  sprints: Sprint[];
  assignees: Assignee[];
  onTaskUpdate: (detail: { id: Id; updates: Partial<Task> }) => void;
  onStatusChange: (detail: { id: Id; status: Task["status"] }) => void;
  onPriorityChange: (detail: { id: Id; priority: Task["priority"] }) => void;
}) {
  const { t } = useI18n();
  const id = task.id!;
  const due = dueDateOf(task).slice(0, 10);
  const overdue = !!due && isOverdue(due, task.status, task.is_archived);
  const assigneeIds = task.assignee_ids?.length ? task.assignee_ids : (task.assignees ?? []).map((a) => a.id!);
  const code = task.task_number ? `${task.workspace_short_name || shortName || "TASK"}-${task.task_number}` : "";
  const StatusIcon = getStatusIcon(task.status);

  return (
    <tr className="hover:bg-muted/30">
      <td className="border-r border-b bg-muted/40 px-2 py-2 text-center text-xs text-muted-foreground tabular-nums">
        {index}
      </td>
      <td className={CELL}>
        <Select
          value={task.priority ?? "none"}
          onValueChange={(priority) => onPriorityChange({ id, priority: priority as PriorityValue })}
        >
          <SelectTrigger className={CONTROL} aria-label={t("tableView__column_priority")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRIORITY_OPTIONS.map(({ value, label, icon: Icon, colorClass }) => (
              <SelectItem key={value} value={value}>
                <Icon className={colorClass} />
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </td>
      <td className={cn(CELL, "px-3 py-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums")}>{code}</td>
      <td className={CELL}>
        <TitleCell task={task} onCommit={(title) => onTaskUpdate({ id, updates: { title } })} />
      </td>
      <td className={CELL}>
        <Select
          value={task.status}
          disabled={task.is_archived}
          onValueChange={(status) => onStatusChange({ id, status: status as Task["status"] })}
        >
          <SelectTrigger className={CONTROL} aria-label={t("tableView__column_status")}>
            <SelectValue>
              <StatusIcon />
              {getStatusLabel(task.status, t, task.is_archived)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {STATUSES.map((status) => {
              const Icon = getStatusIcon(status);
              return (
                <SelectItem key={status} value={status}>
                  <Icon />
                  {getStatusLabel(status, t)}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </td>
      <td className={CELL}>
        <AssigneeMultiSelect
          assignees={assignees}
          value={assigneeIds}
          onChange={(ids) => onTaskUpdate({ id, updates: { assignee_ids: ids } })}
          className={cn(CONTROL, "justify-between")}
        />
      </td>
      <td className={CELL}>
        <Select
          value={task.sprint_id != null ? String(task.sprint_id) : NO_SPRINT}
          onValueChange={(value) =>
            onTaskUpdate({
              id,
              updates: { sprint_id: value === NO_SPRINT ? null : (sprints.find((s) => String(s.id) === value)?.id ?? value) },
            })
          }
        >
          <SelectTrigger className={CONTROL} aria-label={t("tableView__column_sprint")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_SPRINT}>-</SelectItem>
            {sprints.map((sprint) => (
              <SelectItem key={String(sprint.id)} value={String(sprint.id)}>
                {sprint.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </td>
      <td className={CELL}>
        <div
          className={cn(
            "[&_button]:h-10 [&_button]:rounded-none [&_button]:px-3 [&_button]:text-sm [&_button]:hover:bg-accent/40",
            overdue && "[&_button_span_span]:text-destructive",
          )}
        >
          <CustomDatePicker
            id={`due-${id}`}
            value={due}
            minimal
            placeholder="-"
            onSelect={(due_date) => onTaskUpdate({ id, updates: { due_date } })}
          />
        </div>
      </td>
    </tr>
  );
}

export function SheetView({
  tasks,
  sprints,
  assignees,
  onTaskUpdate,
  onStatusChange,
  onPriorityChange,
}: {
  tasks: Task[];
  sprints: Sprint[];
  assignees: Assignee[];
  onTaskUpdate?: (detail: { id: Id; updates: Partial<Task> }) => void;
  onStatusChange?: (detail: { id: Id; status: Task["status"] }) => void;
  onPriorityChange?: (detail: { id: Id; priority: Task["priority"] }) => void;
}) {
  const { t } = useI18n();
  const shortName = useStore(currentWorkspaceShortName);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Number order keeps rows still while people edit them, unlike the "latest update" order.
  const sorted = useMemo(
    () =>
      tasks
        .filter((task) => task.id !== undefined)
        .sort((a, b) => (a.task_number ?? 0) - (b.task_number ?? 0) || (a.created_at ?? "").localeCompare(b.created_at ?? "")),
    [tasks],
  );
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, totalPages);
  const from = (current - 1) * pageSize;
  const pageTasks = sorted.slice(from, from + pageSize);

  const headers = [
    ["#", "w-12"],
    [t("tableView__column_priority"), "w-36"],
    ["ID", "w-28"],
    [t("tableView__column_title"), "min-w-80"],
    [t("tableView__column_status"), "w-44"],
    [t("tableView__column_assignee"), "w-52"],
    [t("tableView__column_sprint"), "w-44"],
    [t("tableView__column_due_date"), "w-44"],
  ];

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="max-h-[70dvh] overflow-auto">
        <table className="w-full min-w-290 border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              {headers.map(([label, width]) => (
                <th
                  key={label}
                  scope="col"
                  className={cn("border-r border-b px-3 py-2 text-start text-xs font-medium text-muted-foreground", width)}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageTasks.map((task, i) => (
              <SheetRow
                key={String(task.id)}
                task={task}
                index={from + i + 1}
                shortName={shortName}
                sprints={sprints}
                assignees={assignees}
                onTaskUpdate={(detail) => onTaskUpdate?.(detail)}
                onStatusChange={(detail) => onStatusChange?.(detail)}
                onPriorityChange={(detail) => onPriorityChange?.(detail)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <PaginationFooter
        currentPage={current}
        totalPages={totalPages}
        totalTasks={sorted.length}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </div>
  );
}
