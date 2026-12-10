"use client";

import type { Assignee, Project, Sprint, Task } from "@/lib/types";
import { CalendarView } from "./calendar-view";
import { GanttView } from "./gantt-view";
import { KanbanBoard, type KanbanBoardProps } from "./kanban-board";
import { SheetView } from "./sheet-view";
import { TableView } from "./table-view";
import { TaskList } from "./task-list";
import { TaskViewPlaceholder } from "./task-view-placeholder";
import { WorkloadView } from "./workload-view";

type Id = string | number;
const FADE_IN = "animate-in fade-in duration-200";

export interface WorkspaceViewsProps {
  workspaceId?: string;
  loadingData: boolean;
  filteredTasks: Task[];
  tasks: Task[];
  currentView: string;
  sprints: Sprint[];
  currentPage: number;
  totalPages: number;
  totalTasks: number;
  pageSize: number;
  allTasks: Task[];
  sprintManagerTasks: Task[];
  assignees: Assignee[];
  projects?: Project[];
  onTaskUpdate?: (detail: { id: Id; updates: Partial<Task> }) => void;
  onStatusChange?: (detail: { id: Id; status: Task["status"] }) => void;
  onMoveTasks?: KanbanBoardProps["onMoveTasks"];
  onPriorityChange?: (detail: { id: Id; priority: Task["priority"] }) => void;
  onEdit?: (task: Task) => void;
  onAddTask?: (status: Task["status"]) => void;
  onDelete?: (id: Id) => void;
  onDuplicate?: (task: Task) => void;
  onDragState?: (detail: { dragging: boolean }) => void;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  onDeleteSelected?: (ids: Id[]) => void;
  onChecklistToggle?: (detail: { taskId: Id; checklistItemId: string }) => void;
  onExportQR?: (ids: Id[]) => void;
  onSelectAssignee?: (detail: { assigneeId: Id | "all" | null }) => void;
}

export function WorkspaceViews({
  workspaceId,
  loadingData,
  filteredTasks,
  tasks,
  currentView,
  sprints,
  currentPage,
  totalPages,
  totalTasks,
  pageSize,
  allTasks,
  sprintManagerTasks,
  assignees,
  projects,
  onTaskUpdate,
  onStatusChange,
  onMoveTasks,
  onPriorityChange,
  onEdit,
  onAddTask,
  onDelete,
  onDuplicate,
  onDragState,
  onPageChange,
  onPageSizeChange,
  onDeleteSelected,
  onChecklistToggle,
  onExportQR,
  onSelectAssignee,
}: WorkspaceViewsProps) {
  const paging = { currentPage, totalPages, totalTasks, pageSize, onPageChange, onPageSizeChange };

  return (
    <div className="mt-8">
      {loadingData && filteredTasks.length === 0 ? (
        <TaskViewPlaceholder loading />
      ) : (currentView === "table" || currentView === "sheet" ? allTasks.length === 0 : filteredTasks.length === 0) ? (
        <TaskViewPlaceholder loading={false} />
      ) : currentView === "kanban" ? (
        <div className={FADE_IN}>
          <KanbanBoard
            key={workspaceId}
            tasks={tasks}
            {...paging}
            onMove={({ id, newStatus }) => onStatusChange?.({ id, status: newStatus })}
            onMoveTasks={onMoveTasks}
            onEdit={onEdit}
            onAdd={onAddTask}
            onDelete={onDelete}
            onDuplicate={onDuplicate}
            onTaskUpdate={onTaskUpdate}
            sprints={sprints}
            onDragState={onDragState}
          />
        </div>
      ) : currentView === "list" ? (
        <div className={FADE_IN}>
          <TaskList
            tasks={tasks}
            sprints={sprints}
            {...paging}
            onEdit={onEdit}
            onDelete={onDelete}
            onStatusChange={onStatusChange}
          />
        </div>
      ) : currentView === "calendar" ? (
        <div className={FADE_IN}>
          <CalendarView tasks={filteredTasks} onSelectTask={onEdit} />
        </div>
      ) : currentView === "table" ? (
        <div className={FADE_IN}>
          <TableView
            tasks={allTasks}
            sprints={sprints}
            onEdit={onEdit}
            onDelete={onDelete}
            onDuplicate={onDuplicate}
            onDeleteSelected={onDeleteSelected}
            onStatusChange={onStatusChange}
            onPriorityChange={onPriorityChange}
            assignees={assignees}
            projects={projects}
            onTaskUpdate={onTaskUpdate}
            onChecklistToggle={onChecklistToggle}
            onExportQR={onExportQR}
          />
        </div>
      ) : currentView === "sheet" ? (
        <div className={FADE_IN}>
          <SheetView
            tasks={allTasks}
            sprints={sprints}
            assignees={assignees}
            onTaskUpdate={onTaskUpdate}
            onStatusChange={onStatusChange}
            onPriorityChange={onPriorityChange}
          />
        </div>
      ) : currentView === "gantt" ? (
        <GanttView tasks={filteredTasks} sprints={sprints} onEdit={onEdit} />
      ) : currentView === "workload" ? (
        <WorkloadView tasks={sprintManagerTasks} assignees={assignees} onSelectAssignee={onSelectAssignee} />
      ) : null}
    </div>
  );
}
