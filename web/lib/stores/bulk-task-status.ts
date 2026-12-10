import { updateTask } from "../db";
import { get } from "../store";
import type { Task } from "../types";
import type { TaskActionDeps } from "./taskActions";
import { currentWorkspaceId } from "./workspace";

type StatusActionDeps = Pick<
  TaskActionDeps,
  | "getTasks" | "setTasks"
  | "getFilteredTasks" | "setFilteredTasks"
  | "getAllTasks" | "setAllTasks"
  | "getEditingTask" | "setEditingTask"
  | "notify" | "t" | "trackRealtime"
>;

export function createBulkTaskStatusAction(deps: StatusActionDeps) {
  return async function moveTasks(tasks: Task[], status: Task["status"]): Promise<string[]> {
    const boardWorkspaceId = get(currentWorkspaceId);
    const failedIds: string[] = [];
    let moved = 0;

    for (const task of tasks) {
      if (task.id == null || task.status === status || (task.status === "pending" && status === "todo")) continue;

      try {
        const workspaceId = task.workspace_id || boardWorkspaceId;
        if (!workspaceId) {
          failedIds.push(String(task.id));
          continue;
        }

        const updated = await updateTask(task.id, { status, workspace_id: workspaceId });
        if (get(currentWorkspaceId) === boardWorkspaceId) {
          function applyStatus(current: Task): Task {
            if (String(current.id) !== String(task.id)) return current;
            if (current.workspace_id && current.workspace_id !== workspaceId) return current;
            if (current.updated_at && updated?.updated_at && current.updated_at > updated.updated_at) return current;

            return { ...current, status: updated?.status ?? status, updated_at: updated?.updated_at ?? current.updated_at };
          }
          deps.setTasks(deps.getTasks().map(applyStatus));
          deps.setFilteredTasks(deps.getFilteredTasks().map(applyStatus));
          deps.setAllTasks(deps.getAllTasks().map(applyStatus));
          const editing = deps.getEditingTask();
          if (editing) deps.setEditingTask(applyStatus(editing));
        }
        moved += 1;
      } catch {
        failedIds.push(String(task.id));
      }
    }

    if (moved > 0) deps.trackRealtime("update-task-status");
    if (failedIds.length > 0) {
      deps.notify(deps.t("kanbanBoard__bulk_move_partial", { moved, failed: failedIds.length }), "error");
    } else if (moved > 0) {
      deps.notify(deps.t("kanbanBoard__bulk_move_success", { count: moved }), "success");
    }
    return failedIds;
  };
}
