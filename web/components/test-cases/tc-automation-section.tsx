"use client";

import { Check, Copy, Terminal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import type { AutomationAction } from "./tc-types";

export function CopyCommand({ command }: { command: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/40 py-1.5 pl-3 pr-1.5">
      <Terminal className="size-4 shrink-0 text-muted-foreground" />
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs">{command}</code>
      <Button type="button" variant="ghost" size="sm" className="h-7 gap-1.5 px-2" onClick={() => void copy()}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? t("tc__runner_copied") : t("tc__runner_copy")}
      </Button>
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = {
  goto: "tc__auto_goto",
  click: "tc__auto_click",
  fill: "tc__auto_fill",
  select: "tc__auto_select",
  press: "tc__auto_press",
  expect_text: "tc__auto_expect_text",
  expect_url: "tc__auto_expect_url",
  wait: "tc__auto_wait",
};

function subject(action: AutomationAction): string {
  if (action.type === "click") return action.text || action.selector || "";
  if (action.type === "fill" || action.type === "select") return action.selector || "";
  if (action.type === "expect_text") return action.text || "";
  if (action.type === "expect_url") return action.contains || "";
  if (action.type === "goto") return action.url || "";
  if (action.type === "press") return action.key || "";
  return String(action.ms ?? "");
}

export function TcAutomationSection({ testNo, automation }: { testNo: number; automation?: AutomationAction[] }) {
  const { t } = useI18n();
  const steps = automation ?? [];

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{t("tc__automation")}</h3>
        {steps.length > 0 && (
          <span className="text-xs text-muted-foreground">{t("tc__automation_steps", { count: steps.length })}</span>
        )}
      </div>
      {steps.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("tc__automation_none")}</p>
      ) : (
        <ol className="space-y-1 text-sm">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-2">
              <span className="w-5 shrink-0 text-right font-mono text-xs leading-5 text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 break-words">
                {t(ACTION_LABEL[step.type] ?? "tc__auto_click", { value: subject(step) })}
              </span>
            </li>
          ))}
        </ol>
      )}
      <CopyCommand command={`kp-runner record --case TC-${testNo} --url https://`} />
    </section>
  );
}
