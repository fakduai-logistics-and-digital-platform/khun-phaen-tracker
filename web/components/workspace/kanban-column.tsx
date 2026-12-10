"use client";

import { useId } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  BadgeCheck,
  ChevronsLeft,
  ChevronsRight,
  Circle,
  CircleCheck,
  CircleDotDashed,
  Contrast,
  Plus,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type ColumnStatus = "todo" | "in-progress" | "in-test" | "tested" | "done";

export const KANBAN_COLUMN_STYLE: Record<ColumnStatus, { labelKey: string; icon: LucideIcon; iconClass: string }> = {
  todo: { labelKey: "kanbanBoard__column_todo", icon: Circle, iconClass: "text-muted-foreground" },
  "in-progress": { labelKey: "kanbanBoard__column_in_progress", icon: Contrast, iconClass: "text-warning" },
  "in-test": { labelKey: "kanbanBoard__column_in_test", icon: CircleDotDashed, iconClass: "text-primary" },
  tested: { labelKey: "kanbanBoard__column_tested", icon: BadgeCheck, iconClass: "text-teal-500" },
  done: { labelKey: "kanbanBoard__column_done", icon: CircleCheck, iconClass: "text-success" },
};

export function KanbanColumn({
  status,
  count,
  collapsed,
  onToggleCollapse,
  onAdd,
  children,
}: {
  status: ColumnStatus;
  count: number;
  collapsed: boolean;
  onToggleCollapse: (status: ColumnStatus) => void;
  onAdd?: (status: ColumnStatus) => void;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const contentId = useId();
  const countId = `${contentId}-count`;
  const { labelKey, icon: Icon, iconClass } = KANBAN_COLUMN_STYLE[status];
  const label = t(labelKey);
  const statusIcon = <Icon className={cn("size-4 shrink-0", iconClass)} aria-hidden="true" />;
  const countBadge = (
    <Badge variant="secondary" className="min-w-5 px-1.5 text-muted-foreground tabular-nums">
      {count}
    </Badge>
  );

  return (
    <section
      ref={collapsed ? setNodeRef : undefined}
      aria-label={label}
      className={cn(
        "flex flex-col rounded-xl border border-transparent bg-muted/60 transition-colors",
        collapsed ? "shrink-0 md:w-11" : "md:min-w-56 md:flex-1",
        isOver && "border-primary/40 bg-primary/5",
      )}
    >
      <div className={cn("flex min-h-12 items-center", collapsed ? "flex-1" : "gap-2 px-3")}>
        {!collapsed && (
          <>
            {statusIcon}
            <h3 className="truncate text-sm font-semibold">{label}</h3>
            {countBadge}
          </>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          className={cn(
            "text-muted-foreground transition-colors",
            collapsed
              ? "h-auto w-full justify-start self-stretch rounded-xl px-3 md:flex-col md:px-0 md:py-3"
              : "ml-auto md:size-7",
          )}
          onClick={() => onToggleCollapse(status)}
          aria-label={t(collapsed ? "kanbanBoard__expand_column" : "kanbanBoard__collapse_column", { column: label })}
          aria-expanded={!collapsed}
          aria-controls={contentId}
          aria-describedby={collapsed ? countId : undefined}
          data-kanban-toggle={status}
        >
          {collapsed ? (
            <>
              {statusIcon}
              <span className="min-w-0 truncate font-semibold text-foreground md:overflow-visible md:[writing-mode:vertical-rl]">
                {label}
              </span>
              {countBadge}
              <ChevronsRight className="ml-auto md:order-first md:ml-0" aria-hidden="true" />
              <span id={countId} className="sr-only">
                {t("overview__tasks_count", { count })}
              </span>
            </>
          ) : (
            <ChevronsLeft aria-hidden="true" />
          )}
        </Button>
      </div>

      <div
        ref={collapsed ? undefined : setNodeRef}
        id={contentId}
        hidden={collapsed}
        className={cn(!collapsed && "flex min-h-28 flex-1 flex-col gap-2 px-2 pb-2")}
      >
        {!collapsed && children}
        {!collapsed && onAdd && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn("h-10 justify-start text-muted-foreground md:h-8", count === 0 && "border border-dashed")}
            onClick={() => onAdd(status)}
            aria-label={t("kanbanBoard__add_to_column", { column: label })}
          >
            <Plus aria-hidden="true" />
            {t("kanbanBoard__new_task")}
          </Button>
        )}
        {!collapsed && !onAdd && count === 0 && (
          <p className="px-2 py-2 text-sm text-muted-foreground">{t("kanbanBoard__empty")}</p>
        )}
      </div>
    </section>
  );
}
