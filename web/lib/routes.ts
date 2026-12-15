import { API_BASE_URL } from "@/lib/api/apis";
import { withBase } from "@/lib/base-path";
import { MY_TASKS_WORKSPACE_ID } from "@/lib/stores/workspace";

const MY_TASKS_SLUG = "my-tasks";

/** Query value for a workspace id; the personal "my tasks" workspace gets a readable slug. */
export function workspaceSlug(id: string) {
  return id === MY_TASKS_WORKSPACE_ID ? MY_TASKS_SLUG : id;
}

/** Inverse of `workspaceSlug`, for the `ws` query param. */
export function workspaceIdFromSlug(slug: string) {
  return slug === MY_TASKS_SLUG ? MY_TASKS_WORKSPACE_ID : slug;
}

/**
 * The app is a static export, so ids travel in the query string (`/workspaces/?ws=<id>`) instead of the path.
 * `extra` adds more query params (e.g. `{ task: "..." }`).
 */
function build(path: string, params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  return `${path}/?${query.toString()}`;
}

export function workspacePath(id: string, ...segments: string[]) {
  return build(["/workspaces", ...segments].join("/"), { ws: workspaceSlug(id) });
}

export function taskPath(workspaceId: string, taskId: string | number) {
  return build("/workspaces/task", { ws: workspaceSlug(workspaceId), id: taskId });
}

/**
 * Link to paste into chat apps. Facebook and Discord do not run JavaScript, so a link to the static page only ever
 * shows the generic site card; the Worker's preview page carries the task's title and sends people on to the task.
 * Without an absolute API address (local dev) it is the plain page link.
 */
export function taskShareLink(workspaceId: string, taskId: string | number) {
  if (/^https?:\/\//.test(API_BASE_URL) && workspaceId !== MY_TASKS_WORKSPACE_ID) {
    const query = new URLSearchParams({ ws: workspaceId, id: String(taskId) });
    return `${API_BASE_URL.replace(/\/api\/?$/, "")}/share/task?${query}`;
  }
  return `${window.location.origin}${withBase(taskPath(workspaceId, taskId))}`;
}

export function publicTestCasesPath(workspaceId: string, projectId?: string) {
  return build("/public/test-cases", projectId ? { ws: workspaceId, project: projectId } : { ws: workspaceId });
}

/** Retro history shared by everyone signed in. */
export function retroPath() {
  return "/retro/";
}

/** An explicit guest link uses the guest session even if the visitor is signed in. */
export function retroBoardPath(retroId: string, key?: string, mode?: "guest") {
  return build("/retro/board", { id: retroId, key, mode });
}
