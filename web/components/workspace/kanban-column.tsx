"use client";

import { useDroppable } from "@dnd-kit/core";
import { BadgeCheck, Circle, CircleCheck, CircleDotDashed, Contrast, Plus, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type ColumnStatus = "todo" | "in-progress" | "in-test" | "tested" | "done";

const COLUMN_STYLE: Record<ColumnStatus, { labelKey: string; icon: LucideIcon; iconClass: string }> = {
  todo: { labelKey: "kanbanBoard__column_todo", icon: Circle, iconClass: "text-muted-foreground" },
  "in-progress": { labelKey: "kanbanBoard__column_in_progress", icon: Contrast, iconClass: "text-warning" },
  "in-test": { labelKey: "kanbanBoard__column_in_test", icon: CircleDotDashed, iconClass: "text-primary" },
  tested: { labelKey: "kanbanBoard__column_tested", icon: BadgeCheck, iconClass: "text-teal-500" },
  done: { labelKey: "kanbanBoard__column_done", icon: CircleCheck, iconClass: "text-success" },
};

export function KanbanColumn({
  status,
  count,
  onAdd,
  children,
}: {
  status: ColumnStatus;
  count: number;
  onAdd?: (status: ColumnStatus) => void;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const { labelKey, icon: Icon, iconClass } = COLUMN_STYLE[status];
  const label = t(labelKey);

  return (
    <section
      aria-label={label}
      className={cn("flex flex-col rounded-xl bg-muted/40 md:max-w-80 md:min-w-60 md:flex-1", isOver && "bg-muted/70")}
    >
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <Icon className={cn("size-4 shrink-0", iconClass)} aria-hidden="true" />
        <h3 className="truncate text-sm font-semibold">{label}</h3>
        <Badge variant="secondary" className="min-w-5 rounded-full px-1.5 tabular-nums">
          {count}
        </Badge>
        {onAdd && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto size-6 text-muted-foreground"
            onClick={() => onAdd(status)}
            aria-label={t("kanbanBoard__add_to_column", { column: label })}
          >
            <Plus />
          </Button>
        )}
      </div>

      <div ref={setNodeRef} className="flex min-h-40 flex-1 flex-col gap-2 px-2 pb-2">
        {children}
        {count === 0 && (
          <p className="flex min-h-16 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
            {t("kanbanBoard__empty")}
          </p>
        )}
        {onAdd && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-start text-muted-foreground"
            onClick={() => onAdd(status)}
          >
            <Plus />
            {t("kanbanBoard__new_task")}
          </Button>
        )}
      </div>
    </section>
  );
}
