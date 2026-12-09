"use client";

import { ArrowDown, ArrowUp, ClipboardPaste, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api/apis";
import { useI18n } from "@/lib/i18n";
import { notify } from "./tc-notify";
import { TcApiStepFields, headersToText, textToHeaders, type DraftStep } from "./tc-api-step-fields";
import { parseCurl } from "./tc-curl";
import { describeAction } from "./tc-automation-labels";
import type { ApiActionType, AutomationAction } from "./tc-types";

const API_TYPES: ApiActionType[] = ["request", "expect_status", "expect_json", "save"];
const SENSITIVE = /^(authorization|cookie|x-api-key|x-auth-token|proxy-authorization)$/i;

let nextKey = 0;
const draft = (action: AutomationAction): DraftStep => ({
  key: `s${nextKey++}`,
  action,
  headersText: headersToText(action.headers),
});

const blank: Record<ApiActionType, AutomationAction> = {
  request: { type: "request", method: "GET", url: "" },
  expect_status: { type: "expect_status", status: 200 },
  expect_json: { type: "expect_json", path: "", op: "equals", value: "" },
  save: { type: "save", path: "", name: "" },
};

function toAction({ action, headersText }: DraftStep): AutomationAction {
  if (action.type !== "request") return action;
  const { headers: _old, body, ...rest } = action;
  const headers = textToHeaders(headersText);
  return {
    ...rest,
    ...(headers ? { headers } : {}),
    ...(body?.trim() && rest.method !== "GET" && rest.method !== "HEAD" ? { body } : {}),
  };
}

function problem(action: AutomationAction): string | null {
  if (action.type === "request" && !/^https?:\/\//i.test((action.url ?? "").trim()) && !action.url?.startsWith("{{"))
    return "tc__api_err_url";
  if (action.type === "expect_status" && !(Number(action.status) >= 100 && Number(action.status) <= 599))
    return "tc__api_err_status";
  if (action.type === "save" && (!action.name || !action.path?.trim())) return "tc__api_err_save";
  return null;
}

type Props = {
  open: boolean;
  caseId: string;
  automation: AutomationAction[];
  onClose: () => void;
  onSaved: (steps: AutomationAction[]) => void;
};

export function TcApiEditor({ open, caseId, automation, onClose, onSaved }: Props) {
  const { t } = useI18n();
  const [steps, setSteps] = useState<DraftStep[]>(() => automation.map(draft));
  const [curl, setCurl] = useState("");
  const [curlError, setCurlError] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const update = (index: number, next: DraftStep) => setSteps((list) => list.map((s, i) => (i === index ? next : s)));
  const move = (index: number, delta: number) =>
    setSteps((list) => {
      const copy = [...list];
      const [item] = copy.splice(index, 1);
      copy.splice(index + delta, 0, item);
      return copy;
    });
  const add = (...actions: AutomationAction[]) => setSteps((list) => [...list, ...actions.map(draft)]);

  function addFromCurl() {
    const parsed = parseCurl(curl);
    if (!parsed) {
      setCurlError(t("tc__api_curl_invalid"));
      return;
    }
    add(parsed.request, { type: "expect_status", status: 200 });
    setCurl("");
    setCurlError("");
  }

  const exposed = steps.some(
    (s) =>
      s.action.type === "request" &&
      Object.entries(textToHeaders(s.headersText) ?? {}).some(([name, value]) => SENSITIVE.test(name) && !value.includes("{{")),
  );

  async function save() {
    const actions = steps.map(toAction);
    const bad = actions.findIndex((a) => problem(a));
    if (bad >= 0) {
      setError(t("tc__api_err_step", { n: bad + 1, problem: t(problem(actions[bad]) ?? "") }));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await api.data.testCases.updateAutomation(caseId, actions);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || t("tc__api_save_failed"));
        return;
      }
      onSaved(actions);
      notify(t("tc__api_saved"), "success");
      onClose();
    } catch {
      setError(t("tc__api_save_failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("tc__api_editor_title")}</DialogTitle>
          <DialogDescription>{t("tc__api_editor_desc")}</DialogDescription>
        </DialogHeader>

        <Field data-invalid={!!curlError}>
          <FieldLabel htmlFor="tc-api-curl">{t("tc__api_curl_label")}</FieldLabel>
          <Textarea
            id="tc-api-curl"
            rows={3}
            value={curl}
            placeholder="curl 'https://api.example.com/v1/login' -H 'content-type: application/json' --data-raw '{...}'"
            className="font-mono text-xs"
            onChange={(e) => setCurl(e.target.value)}
          />
          <FieldDescription>{t("tc__api_curl_hint")}</FieldDescription>
          {curlError && <FieldError>{curlError}</FieldError>}
          <div>
            <Button type="button" size="sm" variant="outline" disabled={!curl.trim()} onClick={addFromCurl}>
              <ClipboardPaste />
              {t("tc__api_curl_add")}
            </Button>
          </div>
        </Field>

        {exposed && (
          <Alert>
            <ShieldAlert />
            <AlertTitle>{t("tc__api_secret_title")}</AlertTitle>
            <AlertDescription>{t("tc__api_secret_desc")}</AlertDescription>
          </Alert>
        )}

        <ol className="space-y-3">
          {steps.map((step, index) => {
            const isApi = API_TYPES.includes(step.action.type as ApiActionType);
            return (
              <li key={step.key} className="space-y-3 rounded-lg border p-3">
                <div className="flex items-center gap-2">
                  <span className="w-5 text-right font-mono text-xs text-muted-foreground">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {isApi ? t(`tc__api_type_${step.action.type}`) : describeAction(t, step.action)}
                  </span>
                  <Button type="button" variant="ghost" size="icon" className="size-7" disabled={index === 0} aria-label={t("tc__api_move_up")} onClick={() => move(index, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="size-7" disabled={index === steps.length - 1} aria-label={t("tc__api_move_down")} onClick={() => move(index, 1)}>
                    <ArrowDown />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={t("tc__api_remove")} onClick={() => setSteps((list) => list.filter((_, i) => i !== index))}>
                    <Trash2 />
                  </Button>
                </div>
                {isApi && <TcApiStepFields step={step} onChange={(next) => update(index, next)} />}
              </li>
            );
          })}
        </ol>
        {steps.length === 0 && <p className="text-sm text-muted-foreground">{t("tc__api_empty")}</p>}

        <div className="flex flex-wrap gap-2">
          {API_TYPES.map((type) => (
            <Button key={type} type="button" size="sm" variant="outline" onClick={() => add({ ...blank[type] })}>
              <Plus />
              {t(`tc__api_type_${type}`)}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t("tc__api_vars_hint")}</p>

        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("tc__api_cancel")}
          </Button>
          <Button type="button" disabled={saving} onClick={() => void save()}>
            {saving && <Spinner />}
            {t("tc__api_save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
