"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api/apis";
import { useAuth } from "@/lib/auth/auth-provider";
import type { Assignee, Task } from "@/lib/types";
import type { Workspace } from "@/lib/workspace";

export const ACTIVE_STATUSES = ["in-progress", "in-test", "todo", "pending"] as const;
export type ActiveStatus = (typeof ACTIVE_STATUSES)[number];

/** Tasks per workspace request, before the current-sprint filter; the API caps `limit` at 1000. */
const TASKS_PER_WORKSPACE = "1000";

export type TeamTask = {
  id: string;
  title: string;
  taskNumber?: number;
  status: ActiveStatus;
  dueDate?: string;
  updatedAt: string;
  createdAt: string;
  workspace: Workspace;
  assignees: Assignee[];
};

export const CREATED_RANGES = ["all", "today", "yesterday", "3d", "7d", "30d"] as const;
export type CreatedRange = (typeof CREATED_RANGES)[number];

/** Whether a task created at `iso` falls in `range`, counted in local calendar days with today as day one. */
export function createdInRange(iso: string, range: CreatedRange, now = new Date()) {
  if (range === "all") return true;
  const created = new Date(iso);
  if (Number.isNaN(created.getTime())) return false;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = (days: number) => new Date(startOfToday.getTime() - days * 86_400_000);
  if (range === "yesterday") return created >= daysAgo(1) && created < startOfToday;
  const days = { today: 0, "3d": 2, "7d": 6, "30d": 29 }[range];
  return created >= daysAgo(days);
}

export type TeamGroup =
  | { kind: "person"; key: string; assignee: Assignee | null; tasks: TeamTask[] }
  | { kind: "workspace"; key: string; workspace: Workspace; tasks: TeamTask[] };

const STATUS_ORDER: Record<ActiveStatus, number> = { "in-progress": 0, "in-test": 1, todo: 2, pending: 3 };

function isActiveStatus(status: unknown): status is ActiveStatus {
  return ACTIVE_STATUSES.includes(status as ActiveStatus);
}

/** Open work first, then the most recently touched. */
export function compareTasks(a: TeamTask, b: TeamTask) {
  return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.updatedAt.localeCompare(a.updatedAt);
}

/** The same person has one assignee record per workspace; the linked account id ties them together. */
function personKey(assignee: Assignee) {
  return assignee.user_id ? `user:${assignee.user_id}` : `name:${assignee.name.trim().toLowerCase()}`;
}

/** People with open work, plus everyone in `people` so idle teammates still show up. */
export function groupByPerson(tasks: TeamTask[], people: Assignee[] = []): TeamGroup[] {
  const groups = new Map<string, Extract<TeamGroup, { kind: "person" }>>();
  const unassigned: TeamGroup = { kind: "person", key: "unassigned", assignee: null, tasks: [] };
  for (const task of tasks) {
    if (task.assignees.length === 0) unassigned.tasks.push(task);
    for (const assignee of task.assignees) {
      const key = personKey(assignee);
      const group = groups.get(key) ?? { kind: "person", key, assignee, tasks: [] };
      group.tasks.push(task);
      groups.set(key, group);
    }
  }
  for (const assignee of people) {
    const key = personKey(assignee);
    if (!groups.has(key)) groups.set(key, { kind: "person", key, assignee, tasks: [] });
  }
  const list: TeamGroup[] = [...groups.values()].sort((a, b) => b.tasks.length - a.tasks.length);
  return unassigned.tasks.length > 0 ? [...list, unassigned] : list;
}

export function groupByWorkspace(tasks: TeamTask[], workspaces: Workspace[]): TeamGroup[] {
  return workspaces
    .map((workspace): TeamGroup => ({
      kind: "workspace",
      key: workspace.id,
      workspace,
      tasks: tasks.filter((task) => task.workspace.id === workspace.id),
    }))
    .sort((a, b) => b.tasks.length - a.tasks.length);
}

/** Completed work for a person or workspace, from the same scope as the open tasks. */
/** A done or tested task, carrying everything a task row needs. */
export type CompletedTask = Omit<TeamTask, "status"> & { status: Task["status"] };

const COMPLETED_STATUSES: Task["status"][] = ["done", "tested"];

export type CompletedSummary = { count: number; workspaceIds: Set<string>; tasks: CompletedTask[] };

/** Completed tasks per group key, matching the keys from `groupByPerson` / `groupByWorkspace`. */
export function countCompleted(completed: CompletedTask[], by: TeamGroup["kind"]) {
  const summaries = new Map<string, CompletedSummary>();
  const add = (key: string, task: CompletedTask) => {
    const summary = summaries.get(key) ?? { count: 0, workspaceIds: new Set<string>(), tasks: [] };
    summary.count += 1;
    summary.workspaceIds.add(task.workspace.id);
    summary.tasks.push(task);
    summaries.set(key, summary);
  };
  for (const task of completed) {
    if (by === "workspace") add(task.workspace.id, task);
    else for (const key of new Set(task.assignees.map(personKey))) add(key, task);
  }
  return summaries;
}

type SprintDoc = { id?: string; _id?: string; name?: string; status?: string };

/** The workspace's active sprint, the one the app treats as current, or null when it has none. */
async function loadCurrentSprint(ws: Workspace) {
  const res = await api.data.sprints.list(ws.id);
  if (!res.ok) throw new Error(`sprints ${ws.id}: ${res.status}`);
  const data = await res.json();
  const active = ((data.sprints || []) as SprintDoc[]).find((sprint) => sprint.status === "active");
  const id = active?.id ?? active?._id;
  return id ? { id: String(id), name: active?.name || "" } : null;
}

/** Non-archived tasks only; in a workspace with a current sprint, only that sprint's tasks count. */
async function loadWorkspaceTasks(ws: Workspace) {
  const [res, sprint] = await Promise.all([
    api.data.tasks.list(ws.id, {
      status: "active",
      sort_by: "updated_at",
      sort_order: "desc",
      limit: TASKS_PER_WORKSPACE,
    }),
    loadCurrentSprint(ws),
  ]);
  if (!res.ok) throw new Error(`tasks ${ws.id}: ${res.status}`);
  const data = await res.json();
  const docs = (Array.isArray(data.tasks) ? data.tasks : []) as (Partial<Task> & { assignees?: Assignee[] })[];
  const open: TeamTask[] = [];
  const completed: CompletedTask[] = [];
  for (const doc of docs) {
    if (!doc.id || doc.is_archived) continue;
    if (sprint && String(doc.sprint_id ?? "") !== sprint.id) continue;
    const assignees = (doc.assignees ?? []).filter((a) => a && a.name);
    if (COMPLETED_STATUSES.includes(doc.status as Task["status"])) {
      completed.push({
        id: String(doc.id),
        title: doc.title || "",
        taskNumber: typeof doc.task_number === "number" ? doc.task_number : undefined,
        status: doc.status as Task["status"],
        dueDate: doc.due_date || undefined,
        updatedAt: doc.updated_at || "",
        createdAt: doc.created_at || "",
        workspace: ws,
        assignees,
      });
    } else if (isActiveStatus(doc.status)) {
      open.push({
        id: String(doc.id),
        title: doc.title || "",
        taskNumber: typeof doc.task_number === "number" ? doc.task_number : undefined,
        status: doc.status,
        dueDate: doc.due_date || undefined,
        updatedAt: doc.updated_at || "",
        createdAt: doc.created_at || "",
        workspace: ws,
        assignees,
      });
    }
  }
  return { open, completed, sprint, total: typeof data.total === "number" ? data.total : docs.length };
}

/** Open tasks in every workspace the signed-in user owns. */
export function useTeamActivity() {
  const { user, loading: authLoading } = useAuth();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [tasks, setTasks] = useState<TeamTask[]>([]);
  const [completed, setCompleted] = useState<CompletedTask[]>([]);
  const [truncated, setTruncated] = useState<Workspace[]>([]);
  const [currentSprints, setCurrentSprints] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.workspaces.getList();
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load workspaces");
        return;
      }
      const owned = ((data.workspaces || []) as Workspace[]).filter((ws) => ws.owner_id === user.id);
      setWorkspaces(owned);

      const results = await Promise.allSettled(owned.map(loadWorkspaceTasks));
      setFailed(owned.filter((_, i) => results[i].status === "rejected"));
      const loaded = results.flatMap((r, i) => (r.status === "fulfilled" ? [{ ws: owned[i], ...r.value }] : []));
      setTasks(loaded.flatMap((r) => r.open));
      setCompleted(loaded.flatMap((r) => r.completed));
      setCurrentSprints(
        Object.fromEntries(loaded.flatMap((r) => (r.sprint ? [[r.ws.id, r.sprint.name]] : []))),
      );
      setTruncated(loaded.filter((r) => r.total > Number(TASKS_PER_WORKSPACE)).map((r) => r.ws));
    } catch {
      setError("Network error fetching workspaces");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) void refresh();
  }, [authLoading, user, refresh]);

  return { workspaces, tasks, completed, truncated, currentSprints, failed, loading: loading || authLoading, error, refresh };
}
