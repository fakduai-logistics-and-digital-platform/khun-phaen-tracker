import { api } from "@/lib/api/apis";
import { addTask, getTasks } from "@/lib/db";
import { translate } from "@/lib/i18n";
import type { Task } from "@/lib/types";
import type { TestRunCaseDetail, TestRunDetail } from "./tc-types";

const NO_PROJECT = "อื่นๆ";
const MAIN_WORK = "งานหลัก";

function stepLines(tc: any): string[] {
  const lines: string[] = [];
  for (const [i, s] of (tc.classic_steps ?? []).entries()) {
    lines.push(`${i + 1}. ${s.action ?? ""}${s.data ? ` (${s.data})` : ""}`);
    if (s.expected) lines.push(`   ${translate("tc__bug_expected")}: ${s.expected}`);
  }
  for (const s of tc.gherkin_steps ?? []) lines.push(`${s.keyword} ${s.text}`);
  return lines;
}

function section(label: string, body?: string | null): string {
  return body?.trim() ? `${label}\n${body.trim()}\n\n` : "";
}

export function buildBugNotes(tc: any, run: TestRunDetail, entry: TestRunCaseDetail): string {
  const steps = stepLines(tc);
  return (
    section(translate("tc__bug_found_in"), [run.name, run.operating_system].filter(Boolean).join(" · ")) +
    section(translate("tc__bug_reason"), entry.note) +
    section(translate("tc__bug_preconditions"), tc.preconditions) +
    section(translate("tc__bug_steps"), steps.join("\n")) +
    section(translate("tc__bug_expected"), tc.expected_result)
  ).trimEnd();
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export async function createBugTask(args: {
  run: TestRunDetail;
  entry: TestRunCaseDetail;
  projects: { id?: string | number; name: string }[];
}): Promise<Task> {
  const { run, entry, projects } = args;
  const caseId = entry.test_case?.id ?? entry.test_case_id;
  const res = await api.data.testCases.get(caseId);
  const tc = res.ok ? await res.json() : {};
  const dev = tc.assign_dev && tc.assign_dev !== "unassigned" ? [String(tc.assign_dev)] : undefined;
  const priority = ["high", "medium", "low"].includes(tc.priority) ? tc.priority : "medium";
  return addTask({
    title: `[TC-${entry.test_case?.test_no ?? "?"}] ${entry.test_case?.name ?? ""}`.trim(),
    project: projects.find((p) => String(p.id) === String(tc.project_id))?.name || NO_PROJECT,
    duration_minutes: 0,
    date: today(),
    start_date: today(),
    status: "todo",
    priority,
    task_type: "bug",
    category: MAIN_WORK,
    notes: buildBugNotes(tc, run, entry),
    assignee_ids: dev,
    testcase_id: caseId,
  });
}

export async function loadBugsByCase(caseIds: string[]): Promise<Record<string, Task[]>> {
  const wanted = new Set(caseIds);
  const result = await getTasks({ limit: 1000, includeArchived: true });
  const tasks = Array.isArray(result) ? result : result.tasks;
  const byCase: Record<string, Task[]> = {};
  for (const task of tasks) {
    if (task.task_type !== "bug" || !task.testcase_id || !wanted.has(task.testcase_id)) continue;
    (byCase[task.testcase_id] ??= []).push(task);
  }
  return byCase;
}
