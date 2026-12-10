"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MoreHorizontal } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";
import type { Sprint, Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { KanbanCardChips, TaskTypeIcon } from "./kanban-card-chips";
import { KanbanCardTitleInput } from "./kanban-card-title";
import { TaskContextContent } from "./task-row-menu";

interface CardSelection {
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}

export interface KanbanCardProps {
  task: Task;
  done: boolean;
  enabledColumns: Map<string, boolean>;
  shortName: string | null;
  onEdit?: (task: Task) => void;
  onDelete?: (id: string | number) => void;
  onDuplicate?: (task: Task) => void;
  onRename?: (task: Task, title: string) => void;
  onStatusChange?: (task: Task, status: Task["status"]) => void;
  /** Moves the card one column left (-1) or right (1). */
  onShift?: (task: Task, direction: -1 | 1) => void;
  sprints?: Sprint[];
  onMoveToSprint?: (task: Task, sprintId: string | number | null) => void;
  selection?: CardSelection;
}

type ViewProps = Pick<KanbanCardProps, "task" | "done" | "enabledColumns" | "shortName" | "onEdit" | "onDelete" | "selection"> &
  React.ComponentProps<typeof Card> & {
    renaming?: boolean;
    onRenameCommit?: (title: string) => void;
    onRenameCancel?: () => void;
  };

/** Presentational card, shared by the sortable item and the drag preview. */
export function KanbanCardView({
  task,
  done,
  enabledColumns,
  shortName,
  onEdit,
  onDelete,
  renaming,
  onRenameCommit,
  onRenameCancel,
  selection,
  className,
  ...props
}: ViewProps) {
  const { t } = useI18n();
  const taskId = task.task_number ? `${task.workspace_short_name || shortName || "TASK"}-${task.task_number}` : "";
  const assignee = enabledColumns.get("assignee") ? task.assignees?.[0] : undefined;
  const summary = task.notes?.split("\n").find((line) => line.trim())?.trim();

  return (
    <Card
      {...props}
      className={cn(
        "min-w-0 cursor-pointer gap-1.5 rounded-lg p-3 shadow-none transition-[border-color,box-shadow] outline-none hover:border-ring/40 hover:shadow-sm focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className,
      )}
    >
      <div className="flex items-start gap-1.5">
        {selection && (
          <Checkbox
            checked={selection.checked}
            disabled={selection.disabled}
            onCheckedChange={selection.onToggle}
            onClick={(event) => event.stopPropagation()}
            aria-label={t("kanbanBoard__select_task", { title: task.title })}
            className="relative mt-0.5 mr-1 size-5 before:absolute before:-inset-2.5 before:content-['']"
          />
        )}
        <div className="mt-1 empty:hidden">
          <TaskTypeIcon type={task.task_type} />
        </div>
        <div className="min-w-0 flex-1">
          {renaming ? (
            <KanbanCardTitleInput
              title={task.title}
              onCommit={(title) => onRenameCommit?.(title)}
              onCancel={() => onRenameCancel?.()}
            />
          ) : (
            <h4 className={cn("line-clamp-3 text-sm font-semibold wrap-break-word", done && "text-muted-foreground")}>
              {task.title}
            </h4>
          )}
        </div>
        {!selection && (onEdit || onDelete) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="-mt-1 -mr-1 text-muted-foreground any-pointer-coarse:size-10"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label={t("kanbanBoard__task_actions", { title: task.title })}
              >
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {onEdit && <DropdownMenuItem onSelect={() => onEdit(task)}>{t("kanbanBoard__edit")}</DropdownMenuItem>}
              {onDelete && (
                <DropdownMenuItem variant="destructive" onSelect={() => onDelete(task.id!)}>
                  {t("kanbanBoard__delete")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {summary && <p className="truncate text-xs leading-relaxed text-muted-foreground">{summary}</p>}

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 empty:hidden">
        <KanbanCardChips task={task} enabledColumns={enabledColumns} />
        {(taskId || assignee) && (
          <div className="ml-auto flex min-w-0 items-center gap-1.5">
            {taskId && (
              <span className="truncate text-xs text-muted-foreground tabular-nums" title={taskId}>
                {taskId}
              </span>
            )}
            {assignee && (
              <Avatar className="size-5 shrink-0" role="img" aria-label={assignee.name} title={assignee.name}>
                <AvatarFallback className="text-xs" aria-hidden="true">
                  {assignee.name?.[0]?.toUpperCase() || "?"}
                </AvatarFallback>
              </Avatar>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export function KanbanCard(props: KanbanCardProps) {
  const { task, shortName, sprints = [], onStatusChange, onShift, onRename, onDuplicate, onMoveToSprint, selection } = props;
  const [renaming, setRenaming] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: String(task.id),
    disabled: renaming || Boolean(selection),
  });

  function stopRenaming() {
    setRenaming(false);
    window.setTimeout(() => document.querySelector<HTMLElement>(`[data-flip-id="${String(task.id)}"]`)?.focus(), 0);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    if (e.target !== e.currentTarget) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key === "Enter") onStatusChange?.(task, "done");
    else if (mod && e.key === "]") onShift?.(task, 1);
    else if (mod && e.key === "[") onShift?.(task, -1);
    else if (e.key === "F2" && onRename) setRenaming(true);
    else if (e.key === "Enter") props.onEdit?.(task);
    else listeners?.onKeyDown?.(e);
    if (mod || e.key === "F2") e.preventDefault();
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={Boolean(selection)}>
        <KanbanCardView
          task={task}
          done={props.done}
          enabledColumns={props.enabledColumns}
          shortName={shortName}
          onEdit={props.onEdit}
          onDelete={props.onDelete}
          renaming={renaming && !selection}
          selection={selection}
          onRenameCommit={(title) => {
            stopRenaming();
            onRename?.(task, title);
          }}
          onRenameCancel={stopRenaming}
          ref={setNodeRef}
          data-flip-id={String(task.id)}
          data-flip-active={isDragging}
          style={{ transform: CSS.Transform.toString(transform), transition }}
          {...(!selection && attributes)}
          {...(!selection && listeners)}
          onClick={selection ? selection.onToggle : () => props.onEdit?.(task)}
          onKeyDown={selection ? undefined : handleKeyDown}
          className={cn(
            selection?.checked && "border-primary/60 bg-primary/5",
            isDragging && "border-dashed border-primary/70 bg-primary/5 shadow-none *:invisible",
          )}
        />
      </ContextMenuTrigger>
      <TaskContextContent
        task={task}
        shortName={shortName}
        onEdit={(item) => props.onEdit?.(item)}
        onRename={onRename ? () => setRenaming(true) : undefined}
        onCloseAutoFocus={(e) => {
          if (renaming) e.preventDefault();
        }}
        onStatusChange={onStatusChange}
        onDuplicate={(item) => onDuplicate?.(item)}
        sprints={sprints}
        onMoveToSprint={(item, sprintId) => onMoveToSprint?.(item, sprintId)}
        onDelete={() => props.onDelete?.(task.id!)}
      />
    </ContextMenu>
  );
}
