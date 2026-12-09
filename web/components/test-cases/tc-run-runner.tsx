"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, CheckCircle2, ChevronLeft, ChevronRight, MinusCircle, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/api/apis";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { TcFailReasonDialog } from "./tc-fail-reason-dialog";
import { mapBackendToFrontend, type TestCase, type TestRunDetail } from "./tc-types";

type TcRunRunnerProps = {
  detail: TestRunDetail;
  updating: boolean;
  onClose: () => void;
  onUpdateCaseStatus: (caseId: string, status: string, note?: string) => void;
};

const EDITABLE_TARGET = /^(INPUT|TEXTAREA|SELECT)$/;

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border bg-muted px-1.5 font-mono text-xs text-muted-foreground">{children}</kbd>;
}

function CaseBody({ testCase }: { testCase: TestCase }) {
  const { t } = useI18n();
  const gherkin = testCase.step_format === "gherkin" ? (testCase.gherkin_steps ?? []) : [];
  const classic = testCase.step_format === "gherkin" ? [] : (testCase.classic_steps ?? testCase.steps ?? []);
  return (
    <div className="space-y-4 text-sm">
      {testCase.description && <p className="whitespace-pre-wrap text-muted-foreground">{testCase.description}</p>}
      {testCase.preconditions && (
        <section className="space-y-1">
          <h3 className="font-medium">{t("tc__bug_preconditions")}</h3>
          <p className="whitespace-pre-wrap text-muted-foreground">{testCase.preconditions}</p>
        </section>
      )}
      {(classic.length > 0 || gherkin.length > 0) && (
        <section className="space-y-2">
          <h3 className="font-medium">{t("tc__runner_steps")}</h3>
          <ol className="space-y-3">
            {classic.map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="w-5 shrink-0 text-right font-mono text-xs leading-5 text-muted-foreground">
                  {i + 1}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="whitespace-pre-wrap font-medium">{step.action}</p>
                  {step.data && <p className="whitespace-pre-wrap text-muted-foreground">{step.data}</p>}
                  {step.expected && (
                    <p className="whitespace-pre-wrap text-success">
                      {t("tc__bug_expected")}: {step.expected}
                    </p>
                  )}
                </div>
              </li>
            ))}
            {gherkin.map((step, i) => (
              <li key={`g${i}`} className="flex gap-3">
                <span className="w-12 shrink-0 text-right font-medium capitalize">{step.keyword}</span>
                <span className="min-w-0 whitespace-pre-wrap">{step.text}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {testCase.expected_result && (
        <section className="space-y-1">
          <h3 className="font-medium">{t("tc__bug_expected")}</h3>
          <p className="whitespace-pre-wrap text-success">{testCase.expected_result}</p>
        </section>
      )}
    </div>
  );
}

export function TcRunRunner({ detail, updating, onClose, onUpdateCaseStatus }: TcRunRunnerProps) {
  const { t } = useI18n();
  const entries = detail.test_cases;
  const [index, setIndex] = useState(() => {
    const firstPending = entries.findIndex((c) => c.status === "pending");
    return firstPending === -1 ? 0 : firstPending;
  });
  const [failing, setFailing] = useState(false);
  const [loaded, setLoaded] = useState<Record<string, TestCase | null>>({});
  const requested = useRef(new Set<string>());

  const entry = entries[index];
  const caseId = entry?.test_case?.id ?? entry?.test_case_id;
  const testCase = caseId ? loaded[caseId] : undefined;
  const done = entries.filter((c) => c.status !== "pending").length;

  useEffect(() => {
    for (const target of [entries[index], entries[index + 1]]) {
      const id = target?.test_case?.id ?? target?.test_case_id;
      if (!id || requested.current.has(id)) continue;
      requested.current.add(id);
      api.data.testCases
        .get(id)
        .then(async (res) => (res.ok ? mapBackendToFrontend(await res.json()) : null))
        .catch(() => null)
        .then((tc) => setLoaded((prev) => ({ ...prev, [id]: tc })));
    }
  }, [entries, index]);

  const go = useCallback(
    (delta: number) => setIndex((i) => Math.min(entries.length - 1, Math.max(0, i + delta))),
    [entries.length],
  );

  const record = useCallback(
    (status: string, note?: string) => {
      if (!entry || updating) return;
      onUpdateCaseStatus(entry.test_case_id, status, note);
      if (index === entries.length - 1) onClose();
      else go(1);
    },
    [entry, entries.length, go, index, onClose, onUpdateCaseStatus, updating],
  );

  useEffect(() => {
    if (failing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (target && (EDITABLE_TARGET.test(target.tagName) || target.isContentEditable)) return;
      const key = event.key.toLowerCase();
      if (key === "p") record("passed");
      else if (key === "f") setFailing(true);
      else if (key === "b") record("blocked");
      else if (key === "s") record("skipped");
      else if (key === "arrowright" || key === "j") go(1);
      else if (key === "arrowleft" || key === "k") go(-1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [failing, go, record]);

  if (!entry) return null;

  const actions = [
    { status: "passed", key: "P", icon: CheckCircle2, label: "tcopt__status_passed", tone: "text-success" },
    { status: "failed", key: "F", icon: XCircle, label: "tcopt__status_failed", tone: "text-destructive" },
    { status: "blocked", key: "B", icon: Ban, label: "tcopt__status_blocked", tone: "text-warning" },
    { status: "skipped", key: "S", icon: MinusCircle, label: "tcopt__run_skipped", tone: "text-muted-foreground" },
  ];

  return (
    <>
      <Dialog open onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="flex max-h-[90dvh] flex-col gap-4 sm:max-w-2xl">
          <DialogHeader className="space-y-2 pr-6">
            <DialogDescription className="flex items-center gap-2">
              <span className="tabular-nums">
                {index + 1} / {entries.length}
              </span>
              <span>·</span>
              <span className="truncate">{detail.name}</span>
            </DialogDescription>
            <DialogTitle className="flex items-start gap-2 text-base leading-snug">
              <span className="shrink-0 font-mono text-muted-foreground">TC-{entry.test_case?.test_no ?? "?"}</span>
              <span className="min-w-0">{entry.test_case?.name ?? entry.test_case_id}</span>
            </DialogTitle>
            <Progress value={(done / entries.length) * 100} className="h-1.5" />
          </DialogHeader>

          <div className="min-h-32 flex-1 overflow-y-auto overscroll-contain pr-1">
            {entry.status !== "pending" && (
              <Badge variant="secondary" className="mb-3">
                {t(`tcopt__${entry.status === "skipped" || entry.status === "invalid" ? "run_" : "status_"}${entry.status}`)}
              </Badge>
            )}
            {testCase ? (
              <CaseBody testCase={testCase} />
            ) : testCase === null ? (
              <p className="text-sm text-muted-foreground">{t("tc__runner_load_failed")}</p>
            ) : (
              <div className="flex h-24 items-center justify-center">
                <div className="size-5 animate-spin rounded-full border-2 border-border border-t-primary" />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("tc__runner_prev")}
                disabled={index === 0}
                onClick={() => go(-1)}
              >
                <ChevronLeft />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("tc__runner_next")}
                disabled={index === entries.length - 1}
                onClick={() => go(1)}
              >
                <ChevronRight />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {actions.map(({ status, key, icon: Icon, label, tone }) => (
                <Button
                  key={status}
                  type="button"
                  variant="outline"
                  disabled={updating}
                  className={cn(entry.status === status && "bg-muted")}
                  onClick={() => (status === "failed" ? setFailing(true) : record(status))}
                >
                  <Icon className={tone} />
                  {t(label)}
                  <Kbd>{key}</Kbd>
                </Button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <TcFailReasonDialog
        key={`${entry.test_case_id}-${failing}`}
        open={failing}
        caseLabel={`TC-${entry.test_case?.test_no ?? "?"}`}
        initialReason={entry.note ?? ""}
        onCancel={() => setFailing(false)}
        onConfirm={(reason) => {
          setFailing(false);
          record("failed", reason);
        }}
      />
    </>
  );
}
