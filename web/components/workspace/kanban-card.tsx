"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MoreHorizontal } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
}

type ViewProps = Pick<KanbanCardProps, "task" | "done" | "enabledColumns" | "shortName" | "onEdit" | "onDelete"> &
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
  className,
  ...props
}: ViewProps) {
  const { t } = useI18n();
  const taskId = task.task_number ? `${task.workspace_short_name || shortName || "TASK"}-${task.task_number}` : "";
  const assignee = enabledColumns.get("assignee") ? task.assignees?.[0] : undefined;

  return (
    <Card
      {...props}
      className={cn("group cursor-pointer gap-2 rounded-lg p-3 transition-shadow hover:shadow-card-hover", className)}
    >
      <div className="flex h-5 items-center gap-1.5">
        <TaskTypeIcon type={task.task_type} />
        <span className="truncate text-xs font-medium text-muted-foreground tabular-nums">{taskId}</span>
        <div className="ml-auto flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label={t("kanbanBoard__edit")}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <DropdownMenuItem onSelect={() => onEdit?.(task)}>{t("kanbanBoard__edit")}</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete?.(task.id!)}>
                {t("kanbanBoard__delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {assignee && (
            <Avatar className="size-5" title={assignee.name}>
              <AvatarFallback className="text-xs">{assignee.name?.[0]?.toUpperCase() || "?"}</AvatarFallback>
            </Avatar>
          )}
        </div>
      </div>

      {renaming ? (
        <KanbanCardTitleInput title={task.title} onCommit={(v) => onRenameCommit?.(v)} onCancel={() => onRenameCancel?.()} />
      ) : (
        <h4 className={cn("line-clamp-3 text-sm leading-snug font-medium break-words", done && "text-muted-foreground")}>
          {task.title}
        </h4>
      )}

      <KanbanCardChips task={task} enabledColumns={enabledColumns} />
    </Card>
  );
}

export function KanbanCard(props: KanbanCardProps) {
  const { task, shortName, sprints = [], onStatusChange, onShift, onRename, onDuplicate, onMoveToSprint } = props;
  const [renaming, setRenaming] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: String(task.id),
    disabled: renaming,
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
      <ContextMenuTrigger asChild>
        <KanbanCardView
          task={task}
          done={props.done}
          enabledColumns={props.enabledColumns}
          shortName={shortName}
          onEdit={props.onEdit}
          onDelete={props.onDelete}
          renaming={renaming}
          onRenameCommit={(title) => {
            stopRenaming();
            onRename?.(task, title);
          }}
          onRenameCancel={stopRenaming}
          ref={setNodeRef}
          data-flip-id={String(task.id)}
          data-flip-active={isDragging}
          style={{ transform: CSS.Transform.toString(transform), transition }}
          {...attributes}
          {...listeners}
          onClick={() => props.onEdit?.(task)}
          onKeyDown={handleKeyDown}
          className={cn(isDragging && "border-dashed border-primary/70 bg-primary/5 shadow-none *:invisible")}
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
