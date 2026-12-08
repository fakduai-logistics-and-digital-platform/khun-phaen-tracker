"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MoreHorizontal } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { KanbanCardChips, TaskTypeIcon } from "./kanban-card-chips";

export interface KanbanCardProps {
  task: Task;
  done: boolean;
  enabledColumns: Map<string, boolean>;
  shortName: string | null;
  onEdit?: (task: Task) => void;
  onDelete?: (id: string | number) => void;
}

type ViewProps = KanbanCardProps & React.ComponentProps<typeof Card>;

/** Presentational card, shared by the sortable item and the drag preview. */
export function KanbanCardView({
  task,
  done,
  enabledColumns,
  shortName,
  onEdit,
  onDelete,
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

      <h4 className={cn("line-clamp-3 text-sm leading-snug font-medium break-words", done && "text-muted-foreground")}>
        {task.title}
      </h4>

      <KanbanCardChips task={task} enabledColumns={enabledColumns} />
    </Card>
  );
}

export function KanbanCard(props: KanbanCardProps) {
  const { task } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: String(task.id),
  });

  return (
    <KanbanCardView
      {...props}
      ref={setNodeRef}
      data-flip-id={String(task.id)}
      data-flip-active={isDragging}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={() => props.onEdit?.(task)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && e.key === "Enter") props.onEdit?.(task);
        else listeners?.onKeyDown?.(e);
      }}
      className={cn(isDragging && "border-dashed border-primary/70 bg-primary/5 shadow-none *:invisible")}
    />
  );
}
