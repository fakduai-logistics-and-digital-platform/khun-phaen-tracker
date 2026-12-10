import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateTask } from "../db";
import { writable } from "../store";
import type { Task } from "../types";
import { createBulkTaskStatusAction } from "./bulk-task-status";
import { currentWorkspaceId } from "./workspace";

vi.mock("../db", () => ({ updateTask: vi.fn() }));
vi.mock("./workspace", () => ({ currentWorkspaceId: writable<string | null>(null) }));

function task(id: Task["id"], status: Task["status"] = "todo", workspace_id?: string): Task {
  return { id, status, workspace_id, title: String(id), duration_minutes: 0, date: "", category: "", notes: "" };
}

function workspace(initial: Task[]) {
  let tasks = initial;
  let filtered = initial;
  let all = initial;
  let editing = initial[0] ?? null;
  return {
    getTasks: () => tasks,
    setTasks: (value: Task[]) => { tasks = value; },
    getFilteredTasks: () => filtered,
    setFilteredTasks: (value: Task[]) => { filtered = value; },
    getAllTasks: () => all,
    setAllTasks: (value: Task[]) => { all = value; },
    getEditingTask: () => editing,
    setEditingTask: (value: Task | null) => { editing = value; },
    notify: vi.fn(),
    t: vi.fn((key: string) => key),
    trackRealtime: vi.fn(),
  };
}

describe("bulk Kanban status changes", () => {
  beforeEach(() => {
    vi.mocked(updateTask).mockReset();
    currentWorkspaceId.set("board");
  });

  it("keeps successful moves and a concurrent title edit when a later task fails", async () => {
    const initial = [task(1), task("2", "todo", "other"), task(3, "in-test")];
    const deps = workspace(initial);
    vi.mocked(updateTask)
      .mockImplementationOnce(async () => {
        deps.setTasks([{ ...initial[0], title: "Edited meanwhile" }, ...initial.slice(1)]);
        return { ...initial[0], status: "in-test" };
      })
      .mockRejectedValueOnce(new Error("Could not update task"));

    expect(await createBulkTaskStatusAction(deps)(initial, "in-test")).toEqual(["2"]);
    expect(vi.mocked(updateTask).mock.calls).toEqual([
      [1, { status: "in-test", workspace_id: "board" }],
      ["2", { status: "in-test", workspace_id: "other" }],
    ]);
    expect(deps.getTasks()[0]).toMatchObject({ title: "Edited meanwhile", status: "in-test" });
    expect(deps.getTasks()[1].status).toBe("todo");
    expect(deps.getFilteredTasks()[0].status).toBe("in-test");
    expect(deps.getAllTasks()[0].status).toBe("in-test");
    expect(deps.getEditingTask()?.status).toBe("in-test");
    expect(deps.t).toHaveBeenCalledWith("kanbanBoard__bulk_move_partial", { moved: 1, failed: 1 });
  });

  it("keeps the original workspace for legacy tasks if the user switches boards during the move", async () => {
    const initial = [task(1), task(2)];
    const deps = workspace(initial);
    const nextWorkspaceTask = { ...task(1), title: "Other workspace" };
    vi.mocked(updateTask)
      .mockImplementationOnce(async () => {
        currentWorkspaceId.set("next-board");
        deps.setTasks([nextWorkspaceTask]);
        return { ...initial[0], status: "done" };
      })
      .mockResolvedValueOnce({ ...initial[1], status: "done" });

    expect(await createBulkTaskStatusAction(deps)(initial, "done")).toEqual([]);
    expect(updateTask).toHaveBeenNthCalledWith(2, 2, { status: "done", workspace_id: "board" });
    expect(deps.getTasks()).toEqual([nextWorkspaceTask]);
  });
});
