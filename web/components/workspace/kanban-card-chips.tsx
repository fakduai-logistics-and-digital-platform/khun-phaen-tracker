"use client";

import {
  AlertTriangle,
  BookOpen,
  Box,
  Bug,
  CalendarDays,
  FlaskConical,
  Layers,
  ListChecks,
  Palette,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Sparkles,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import type { Task, TaskType } from "@/lib/types";
import { TASK_TYPE_ICON_CLASS } from "@/lib/utils/task-type-style";
import { cn } from "@/lib/utils";
import { dueDateOf, isOverdue } from "./table-view-config";

const TYPE_ICON: Record<TaskType, LucideIcon> = {
  feature: Sparkles,
  bug: Bug,
  optimize: Zap,
  refactor: Wrench,
  docs: BookOpen,
  chore: Layers,
  test: FlaskConical,
  ui: Palette,
};

const PRIORITY: Record<string, { icon: LucideIcon; className: string }> = {
  urgent: { icon: AlertTriangle, className: "text-destructive" },
  high: { icon: SignalHigh, className: "text-warning" },
  medium: { icon: SignalMedium, className: "text-primary" },
  low: { icon: SignalLow, className: "text-muted-foreground" },
};

export function TaskTypeIcon({ type }: { type: TaskType | undefined }) {
  const { t } = useI18n();
  if (!type || !TYPE_ICON[type]) return null;
  const Icon = TYPE_ICON[type];
  const label = t(`taskForm__task_type_${type}`);
  return (
    <span role="img" aria-label={label} title={label}>
      <Icon className={cn("size-3.5", TASK_TYPE_ICON_CLASS[type])} aria-hidden="true" />
    </span>
  );
}

function Chip({ className, ...props }: React.ComponentProps<typeof Badge>) {
  return (
    <Badge
      variant="secondary"
      className={cn("max-w-full gap-1 rounded-md bg-muted font-normal text-muted-foreground", className)}
      {...props}
    />
  );
}

export function KanbanCardChips({ task, enabledColumns }: { task: Task; enabledColumns: Map<string, boolean> }) {
  const { t, locale } = useI18n();
  const priority = enabledColumns.get("priority") && task.priority ? PRIORITY[task.priority] : undefined;
  const category = enabledColumns.get("category") ? task.category : "";
  const project = enabledColumns.get("project") ? task.project : "";
  const due = enabledColumns.get("date") ? dueDateOf(task) : "";
  const checklist = task.checklist ?? [];
  if (!priority && !category && !project && !due && checklist.length === 0) return null;

  const priorityLabel = priority ? t(`priority__${task.priority}`) : "";

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      {priority && (
        <Chip role="img" aria-label={priorityLabel} title={priorityLabel}>
          <priority.icon className={priority.className} aria-hidden="true" />
        </Chip>
      )}
      {category && (
        <Chip>
          <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          <span className="truncate">{category}</span>
        </Chip>
      )}
      {project && (
        <Chip title={project}>
          <Box aria-hidden="true" />
          <span className="truncate">{project}</span>
        </Chip>
      )}
      {checklist.length > 0 && (
        <Chip className="tabular-nums" title={t("kanbanBoard__progress")}>
          <ListChecks aria-hidden="true" />
          {checklist.filter((item) => item.completed).length}/{checklist.length}
        </Chip>
      )}
      {due && (
        <Chip className={cn("tabular-nums", isOverdue(due, task.status, task.is_archived) && "text-destructive")}>
          <CalendarDays aria-hidden="true" />
          {new Date(due).toLocaleDateString(locale, { month: "short", day: "numeric" })}
        </Chip>
      )}
    </div>
  );
}
