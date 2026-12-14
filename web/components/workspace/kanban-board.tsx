"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  DragOverlay,
  closestCorners,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Columns3, ListChecks } from "lucide-react";
import { PaginationFooter } from "@/components/shared/pagination-footer";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { columnSettings } from "@/lib/stores/columnSettings";
import { currentWorkspaceShortName } from "@/lib/stores/workspace";
import type { Sprint, Task } from "@/lib/types";
import { KanbanCard, KanbanCardView } from "./kanban-card";
import { KanbanColumn, KANBAN_COLUMN_STYLE, type ColumnStatus } from "./kanban-column";
import { useFlipLayout } from "./use-flip-layout";

type Columns = Record<ColumnStatus, Task[]>;

const COLUMN_ORDER: ColumnStatus[] = ["todo", "in-progress", "done", "in-test", "tested"];
const COMPLETED_COLUMNS: ColumnStatus[] = ["done", "tested"];
const COLLAPSED_KEY = "kanban-collapsed-columns";

function groupTasks(tasks: Task[]): Columns {
  const hasId = (t: Task) => t.id !== undefined && t.id !== null;
  return {
    todo: tasks.filter((t) => (t.status === "todo" || t.status === "pending") && hasId(t)),
    "in-progress": tasks.filter((t) => t.status === "in-progress" && hasId(t)),
    "in-test": tasks.filter((t) => t.status === "in-test" && hasId(t)),
    tested: tasks.filter((t) => t.status === "tested" && hasId(t)),
    done: tasks.filter((t) => t.status === "done" && hasId(t)),
  };
}

export interface KanbanBoardProps {
  tasks?: Task[];
  currentPage?: number;
  totalPages?: number;
  totalTasks?: number;
  pageSize?: number;
  onMove?: (detail: { id: string | number; newStatus: Task["status"] }) => void;
  onMoveTasks?: (tasks: Task[], status: Task["status"]) => Promise<string[]>;
  onEdit?: (task: Task) => void;
  onAdd?: (status: Task["status"]) => void;
  onDelete?: (id: string | number) => void;
  onDuplicate?: (task: Task) => void;
  onTaskUpdate?: (detail: { id: string | number; updates: Partial<Task> }) => void;
  sprints?: Sprint[];
  onDragState?: (detail: { dragging: boolean }) => void;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
}

export function KanbanBoard({
  tasks = [],
  currentPage = 1,
  totalPages = 1,
  totalTasks = 0,
  pageSize = 20,
  onMove,
  onMoveTasks,
  onEdit,
  onAdd,
  onDelete,
  onDuplicate,
  onTaskUpdate,
  sprints,
  onDragState,
  onPageChange,
  onPageSizeChange,
}: KanbanBoardProps) {
  const { t } = useI18n();
  const settings = useStore(columnSettings);
  const shortName = useStore(currentWorkspaceShortName);
  const enabledColumns = new Map(settings.map((s) => [s.id, s.enabled]));
  const [columns, setColumns] = useState<Columns>(() => groupTasks(tasks));
  const draggingRef = useRef(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const skipFlipRef = useRef(false);
  useFlipLayout(rootRef, skipFlipRef, [columns]);

  useEffect(() => {
    if (!draggingRef.current) setColumns(groupTasks(tasks));
  }, [tasks]);

  // A stable id keeps dnd-kit's generated aria-describedby the same on the server and the client.
  const dndId = useId();
  const [collapsed, setCollapsed] = useState<ColumnStatus[]>([]);
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const [moving, setMoving] = useState(false);
  const selectionButton = useRef<HTMLButtonElement>(null);
  const visibleTasks = useMemo(
    () => COLUMN_ORDER.flatMap((status) => (collapsed.includes(status) ? [] : columns[status])),
    [collapsed, columns],
  );
  const selectedTasks = selection ? visibleTasks.filter((task) => selection.has(String(task.id))) : [];

  useEffect(() => {
    setSelection((current) => {
      if (!current) return current;
      const visibleIds = new Set(visibleTasks.map((task) => String(task.id)));
      const next = new Set([...current].filter((id) => visibleIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [visibleTasks]);

  function toggleTaskSelection(id: string) {
    if (moving) return;
    setSelection((current) => {
      if (!current) return current;
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function canMoveTo(status: ColumnStatus) {
    return selectedTasks.some((task) => (task.status === "pending" ? "todo" : task.status) !== status);
  }

  async function moveSelection(status: ColumnStatus) {
    if (!onMoveTasks || moving || !canMoveTo(status)) return;
    setMoving(true);
    try {
      const failed = await onMoveTasks(selectedTasks, status);
      setSelection((current) => {
        const remaining = new Set(failed.filter((id) => current?.has(id)));
        return remaining.size > 0 ? remaining : null;
      });
    } finally {
      setMoving(false);
      selectionButton.current?.focus();
    }
  }

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
      if (Array.isArray(saved)) setCollapsed(COLUMN_ORDER.filter((status) => saved.includes(status)));
    } catch {
      // The board remains usable when storage is unavailable.
    }
  }, []);

  function updateCollapsed(statuses: ColumnStatus[]) {
    setCollapsed(statuses);
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(statuses));
    } catch {
      // Keep the preference for this visit.
    }
  }

  function toggleCollapse(status: ColumnStatus) {
    updateCollapsed(collapsed.includes(status) ? collapsed.filter((s) => s !== status) : [...collapsed, status]);
  }

  const completedCollapsed = COMPLETED_COLUMNS.every((status) => collapsed.includes(status));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
    }),
  );

  const findColumn = (id: string | number, from: Columns): ColumnStatus | undefined => {
    if ((COLUMN_ORDER as string[]).includes(String(id))) return String(id) as ColumnStatus;
    return COLUMN_ORDER.find((status) => from[status].some((task) => String(task.id) === String(id)));
  };

  // A collapsed column is too narrow to win on corner distance, so the pointer being over it decides.
  const detectCollision: CollisionDetection = (args) => {
    const overCollapsed = pointerWithin(args).filter((hit) => collapsed.includes(hit.id as ColumnStatus));
    if (overCollapsed.length > 0) return overCollapsed;
    const nearest = closestCorners(args);
    return args.pointerCoordinates ? nearest.filter((hit) => !collapsed.includes(hit.id as ColumnStatus)) : nearest;
  };

  function handleDragStart({ active }: DragStartEvent) {
    draggingRef.current = true;
    setActiveId(String(active.id));
    onDragState?.({ dragging: true });
  }

  function handleDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    setColumns((prev) => {
      const from = findColumn(active.id, prev);
      const to = findColumn(over.id, prev);
      // Keep the active sortable mounted until the drop is committed.
      if (!from || !to || from === to || collapsed.includes(to)) return prev;

      const moving = prev[from].find((task) => String(task.id) === String(active.id));
      if (!moving) return prev;
      const overIndex = prev[to].findIndex((task) => String(task.id) === String(over.id));
      const insertAt = overIndex >= 0 ? overIndex : prev[to].length;

      return {
        ...prev,
        [from]: prev[from].filter((task) => String(task.id) !== String(active.id)),
        [to]: [...prev[to].slice(0, insertAt), moving, ...prev[to].slice(insertAt)],
      };
    });
  }

  function finishDrag() {
    draggingRef.current = false;
    setActiveId(null);
    onDragState?.({ dragging: false });
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    const droppedId = active.id;
    let finalColumn = findColumn(droppedId, columns);

    if (over && finalColumn) {
      const overColumn = findColumn(over.id, columns);
      if (overColumn && collapsed.includes(overColumn)) {
        finalColumn = overColumn;
      } else if (overColumn === finalColumn && String(over.id) !== String(droppedId)) {
        const oldIndex = columns[finalColumn].findIndex((task) => String(task.id) === String(droppedId));
        const newIndex = columns[finalColumn].findIndex((task) => String(task.id) === String(over.id));
        if (oldIndex >= 0 && newIndex >= 0) {
          const column = finalColumn;
          const next = arrayMove(columns[finalColumn], oldIndex, newIndex);
          skipFlipRef.current = true;
          setColumns((prev) => ({ ...prev, [column]: next }));
        }
      }
    } else {
      finalColumn = undefined;
    }

    if (finalColumn) {
      const original = tasks.find((task) => task.id !== undefined && String(task.id) === String(droppedId));
      if (original && original.status !== finalColumn) {
        onMove?.({ id: original.id!, newStatus: finalColumn });
      }
    } else {
      setColumns(groupTasks(tasks));
    }
    finishDrag();
  }

  function handleDragCancel() {
    setColumns(groupTasks(tasks));
    finishDrag();
  }

  function moveTask(task: Task, status: Task["status"]) {
    onMove?.({ id: task.id!, newStatus: status });
    window.setTimeout(() => {
      const selector = collapsed.includes(status as ColumnStatus)
        ? `[data-kanban-toggle="${CSS.escape(status)}"]`
        : `[data-flip-id="${CSS.escape(String(task.id))}"]`;
      rootRef.current?.querySelector<HTMLElement>(selector)?.focus();
    }, 150);
  }

  function shiftTask(task: Task, direction: -1 | 1) {
    const from = task.status === "pending" ? "todo" : task.status;
    const target = COLUMN_ORDER[COLUMN_ORDER.indexOf(from as ColumnStatus) + direction];
    if (target) moveTask(task, target);
  }

  const activeTask = activeId
    ? COLUMN_ORDER.flatMap((status) => columns[status]).find((task) => String(task.id) === activeId)
    : undefined;

  return (
    <div ref={rootRef} className="relative flex flex-col">
      <div className="flex flex-wrap items-center justify-end gap-2 px-1 pb-1">
        {onMoveTasks && (
          <>
            <Button
              ref={selectionButton}
              type="button"
              variant={selection ? "secondary" : "outline"}
              size="sm"
              className="h-10 md:h-8"
              disabled={activeId !== null}
              aria-disabled={moving || undefined}
              aria-pressed={selection !== null}
              onClick={() => {
                if (!moving) setSelection((current) => current ? null : new Set());
              }}
            >
              <ListChecks aria-hidden="true" />
              {t("kanbanBoard__select_tasks")}
            </Button>
            {selection && (
              <>
                <span role="status" className="text-sm text-muted-foreground">
                  {moving ? t("kanbanBoard__bulk_moving") : t("tableQuery__selected_count", { count: selectedTasks.length })}
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" size="sm" className="h-10 md:h-8" disabled={moving || !selectedTasks.length}>
                      {t("taskMenu__move_to_status")}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {COLUMN_ORDER.map((status) => (
                      <DropdownMenuItem
                        key={status}
                        className="min-h-10 md:min-h-8"
                        disabled={!canMoveTo(status)}
                        onSelect={() => void moveSelection(status)}
                      >
                        {t(KANBAN_COLUMN_STYLE[status].labelKey)}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm" className="h-10 md:h-8" disabled={activeId !== null}>
              <Columns3 aria-hidden="true" />
              {t("kanbanBoard__columns")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              className="min-h-10 md:min-h-8"
              disabled={completedCollapsed}
              onSelect={() => updateCollapsed([...new Set([...collapsed, ...COMPLETED_COLUMNS])])}
            >
              {t("kanbanBoard__collapse_completed")}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="min-h-10 md:min-h-8"
              disabled={collapsed.length === 0}
              onSelect={() => updateCollapsed([])}
            >
              {t("kanbanBoard__expand_all")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={detectCollision}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="flex flex-col gap-2.5 overflow-x-auto px-1 pt-1 pb-4 md:min-h-80 md:flex-row">
          {COLUMN_ORDER.map((status) => (
            <KanbanColumn
              key={status}
              status={status}
              count={columns[status].length}
              collapsed={collapsed.includes(status)}
              onToggleCollapse={toggleCollapse}
              onAdd={onAdd}
            >
              <SortableContext
                items={columns[status].map((task) => String(task.id))}
                strategy={verticalListSortingStrategy}
              >
                {columns[status].map((task) => (
                  <KanbanCard
                    key={String(task.id)}
                    task={task}
                    done={status === "done"}
                    enabledColumns={enabledColumns}
                    shortName={shortName}
                    selection={selection ? {
                      checked: selection.has(String(task.id)),
                      disabled: moving,
                      onToggle: () => toggleTaskSelection(String(task.id)),
                    } : undefined}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onDuplicate={onDuplicate}
                    onRename={onTaskUpdate && ((item, title) => onTaskUpdate({ id: item.id!, updates: { title } }))}
                    onStatusChange={moveTask}
                    onShift={shiftTask}
                    sprints={sprints}
                    onMoveToSprint={
                      onTaskUpdate && ((item, sprintId) => onTaskUpdate({ id: item.id!, updates: { sprint_id: sprintId } }))
                    }
                  />
                ))}
              </SortableContext>
            </KanbanColumn>
          ))}
        </div>
        <DragOverlay>
          {activeTask && (
            <KanbanCardView
              task={activeTask}
              done={activeTask.status === "done"}
              enabledColumns={enabledColumns}
              shortName={shortName}
              className="rotate-2 cursor-grabbing bg-card shadow-xl"
            />
          )}
        </DragOverlay>
      </DndContext>

      {totalTasks > 0 && (
        <PaginationFooter
          currentPage={currentPage}
          totalPages={totalPages}
          totalTasks={totalTasks}
          pageSize={pageSize}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      )}
    </div>
  );
}
