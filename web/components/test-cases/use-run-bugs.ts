"use client";

import { useCallback, useEffect, useState } from "react";
import type { Task } from "@/lib/types";
import { translate } from "@/lib/i18n";
import { createBugTask, loadBugsByCase } from "./tc-bug";
import { notify } from "./tc-notify";
import type { TestRunCaseDetail, TestRunDetail } from "./tc-types";

export function useRunBugs(run: TestRunDetail | null, projects: { id?: string | number; name: string }[]) {
  const [bugs, setBugs] = useState<Record<string, Task[]>>({});
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const runId = run?.id;
  const caseKey = run?.test_cases.map((c) => c.test_case_id).join(",") ?? "";

  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    loadBugsByCase(caseKey.split(",").filter(Boolean))
      .then((next) => !cancelled && setBugs(next))
      .catch(() => !cancelled && setBugs({}));
    return () => {
      cancelled = true;
    };
  }, [runId, caseKey]);

  const createBug = useCallback(
    async (entry: TestRunCaseDetail) => {
      if (!run) return;
      setCreatingId(entry.test_case_id);
      try {
        const task = await createBugTask({ run, entry, projects });
        setBugs((prev) => ({ ...prev, [entry.test_case_id]: [...(prev[entry.test_case_id] ?? []), task] }));
        notify(translate("tc__bug_created"), "success");
      } catch {
        notify(translate("tc__bug_create_failed"), "error");
      } finally {
        setCreatingId(null);
      }
    },
    [run, projects],
  );

  return { bugs, creatingId, createBug };
}
