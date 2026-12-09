import type { Suite, TestRun, TestRunCaseDetail, TestRunDetail } from "./tc-types";

export type Counts = {
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  pending: number;
  other: number;
};

export type CaseRef = { caseId: string; testNo: number | null; name: string };
export type FlakyRef = CaseRef & { flips: number; runs: number };

export type RunSummary = {
  overall: Counts;
  passRate: number | null;
  progress: number;
  previousName: string | null;
  previousPassRate: number | null;
  regressions: CaseRef[];
  fixes: CaseRef[];
  bySuite: { id: string; name: string; counts: Counts }[];
  byPriority: { priority: string; counts: Counts }[];
  flaky: FlakyRef[];
};

const PRIORITY_ORDER = ["high", "medium", "low"];
const BAD = new Set(["failed", "blocked"]);

function emptyCounts(): Counts {
  return { total: 0, passed: 0, failed: 0, blocked: 0, pending: 0, other: 0 };
}

function tally(counts: Counts, status: string) {
  counts.total++;
  if (status === "passed") counts.passed++;
  else if (status === "failed") counts.failed++;
  else if (status === "blocked") counts.blocked++;
  else if (status === "pending" || !status) counts.pending++;
  else counts.other++;
}

export function passRateOf(counts: Counts): number | null {
  const executed = counts.passed + counts.failed + counts.blocked;
  return executed ? Math.round((counts.passed / executed) * 100) : null;
}

function ref(entry: TestRunCaseDetail): CaseRef {
  return {
    caseId: entry.test_case_id,
    testNo: entry.test_case?.test_no ?? null,
    name: entry.test_case?.name ?? entry.test_case_id,
  };
}

function groupCounts(entries: TestRunCaseDetail[], keyOf: (e: TestRunCaseDetail) => string) {
  const groups = new Map<string, Counts>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const counts = groups.get(key) ?? emptyCounts();
    tally(counts, entry.status);
    groups.set(key, counts);
  }
  return groups;
}

function byDate(a: TestRun, b: TestRun) {
  return (a.created_at ?? "").localeCompare(b.created_at ?? "");
}

export function summarizeRun(
  detail: TestRunDetail,
  runs: TestRun[],
  suites: Suite[],
  fallbackSuiteName: string,
): RunSummary {
  const entries = detail.test_cases;
  const overall = emptyCounts();
  for (const entry of entries) tally(overall, entry.status);

  const suiteNames = new Map(suites.map((s) => [s.id, s.title]));
  const bySuite = [...groupCounts(entries, (e) => e.test_case?.suite_id || "")].map(([id, counts]) => ({
    id,
    name: suiteNames.get(id) ?? fallbackSuiteName,
    counts,
  }));
  bySuite.sort((a, b) => b.counts.failed - a.counts.failed || b.counts.total - a.counts.total);

  const priorityGroups = groupCounts(entries, (e) => e.test_case?.priority || "medium");
  const byPriority = PRIORITY_ORDER.filter((p) => priorityGroups.has(p)).map((priority) => ({
    priority,
    counts: priorityGroups.get(priority)!,
  }));

  const ordered = [...runs].sort(byDate);
  const current = ordered.find((r) => r._id === detail.id);
  const previous = [...ordered]
    .reverse()
    .find((r) => r._id !== detail.id && (!current || byDate(r, current) < 0) && r.test_cases.length > 0);
  const previousStatus = new Map(previous?.test_cases.map((c) => [c.test_case_id, c.status]));
  const previousCounts = emptyCounts();
  previous?.test_cases.forEach((c) => tally(previousCounts, c.status));

  const regressions: CaseRef[] = [];
  const fixes: CaseRef[] = [];
  for (const entry of entries) {
    const before = previousStatus.get(entry.test_case_id);
    if (!before) continue;
    if (before === "passed" && BAD.has(entry.status)) regressions.push(ref(entry));
    else if (BAD.has(before) && entry.status === "passed") fixes.push(ref(entry));
  }

  const history = ordered.filter((r) => r._id !== detail.id);
  const flaky: FlakyRef[] = [];
  for (const entry of entries) {
    const results = history
      .map((r) => r.test_cases.find((c) => c.test_case_id === entry.test_case_id)?.status)
      .concat(entry.status)
      .filter((s): s is string => s === "passed" || s === "failed");
    const flips = results.reduce((n, s, i) => (i > 0 && s !== results[i - 1] ? n + 1 : n), 0);
    if (flips >= 2) flaky.push({ ...ref(entry), flips, runs: results.length });
  }
  flaky.sort((a, b) => b.flips - a.flips);

  return {
    overall,
    passRate: passRateOf(overall),
    progress: overall.total ? Math.round(((overall.total - overall.pending) / overall.total) * 100) : 0,
    previousName: previous?.name ?? null,
    previousPassRate: previous ? passRateOf(previousCounts) : null,
    regressions,
    fixes,
    bySuite,
    byPriority,
    flaky: flaky.slice(0, 8),
  };
}
