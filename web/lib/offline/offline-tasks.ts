import { openDB, type DBSchema } from "idb";
import { api } from "@/lib/api/apis";
import type { Task, TaskType } from "@/lib/types";

/** A task created in guest mode. It lives only in this browser until someone signs in and syncs it. */
export type OfflineTask = {
  id: string;
  title: string;
  status: Task["status"];
  priority: NonNullable<Task["priority"]>;
  task_type: TaskType;
  date: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

export const OFFLINE_STATUSES: Task["status"][] = ["todo", "in-progress", "pending", "in-test", "tested", "done"];
export const OFFLINE_PRIORITIES: OfflineTask["priority"][] = ["urgent", "high", "medium", "low", "none"];
export const OFFLINE_TASK_TYPES: TaskType[] = ["feature", "bug", "optimize", "refactor", "docs", "chore", "test", "ui"];

interface OfflineDB extends DBSchema {
  tasks: { key: string; value: OfflineTask };
}

const database = () =>
  openDB<OfflineDB>("khun-phaen-offline", 1, {
    upgrade(db) {
      db.createObjectStore("tasks", { keyPath: "id" });
    },
  });

const CHANGE_EVENT = "khun-phaen-offline-tasks";

function notifyChange() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Calls `listener` whenever offline tasks change in this tab. */
export function onOfflineTasksChange(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}

export function todayString() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export async function listOfflineTasks(): Promise<OfflineTask[]> {
  const tasks = await (await database()).getAll("tasks");
  return tasks.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function addOfflineTask(
  input: Pick<OfflineTask, "title" | "priority" | "task_type" | "date" | "notes">,
): Promise<OfflineTask> {
  const now = new Date().toISOString();
  const task: OfflineTask = {
    ...input,
    title: input.title.trim(),
    id: crypto.randomUUID(),
    status: "todo",
    created_at: now,
    updated_at: now,
  };
  await (await database()).put("tasks", task);
  notifyChange();
  return task;
}

export async function updateOfflineTask(id: string, patch: Partial<Omit<OfflineTask, "id" | "created_at">>) {
  const db = await database();
  const current = await db.get("tasks", id);
  if (!current) return;
  await db.put("tasks", { ...current, ...patch, updated_at: new Date().toISOString() });
  notifyChange();
}

export async function deleteOfflineTasks(ids: string[]) {
  const tx = (await database()).transaction("tasks", "readwrite");
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
  notifyChange();
}

const BULK_LIMIT = 100;

export type SyncResult = { created: number; failed: number; error?: string };

/**
 * Sends offline tasks to a workspace through the bulk endpoint, 100 at a time, and removes each one from this
 * browser only after the server accepted it. Rows the server rejects, and whole batches that fail, stay local.
 */
export async function syncOfflineTasks(workspaceId: string, tasks: OfflineTask[]): Promise<SyncResult> {
  let created = 0;
  let failed = 0;
  let error: string | undefined;
  for (let start = 0; start < tasks.length; start += BULK_LIMIT) {
    const batch = tasks.slice(start, start + BULK_LIMIT);
    const payload = batch.map((task) => ({
      title: task.title,
      status: task.status,
      priority: task.priority,
      task_type: task.task_type,
      date: task.date,
      start_date: task.date,
      notes: task.notes,
    }));
    try {
      const res = await api.data.tasks.createBulk(workspaceId, payload);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        failed += batch.length;
        error = data.error || `HTTP ${res.status}`;
        break;
      }
      const rejected = new Set<number>(
        (Array.isArray(data.failed) ? data.failed : []).map((row: { index: number }) => row.index),
      );
      const accepted = batch.filter((_, index) => !rejected.has(index)).map((task) => task.id);
      await deleteOfflineTasks(accepted);
      created += accepted.length;
      failed += rejected.size;
    } catch {
      failed += batch.length;
      error = "Network error";
      break;
    }
  }
  const untried = tasks.length - created - failed;
  return { created, failed: failed + untried, error };
}
