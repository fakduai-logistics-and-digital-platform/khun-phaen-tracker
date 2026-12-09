"use client";

import { useId } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import type { AutomationAction, JsonCheck } from "./tc-types";

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

/** A step being edited; request headers are edited as `Name: value` lines. */
export type DraftStep = { key: string; action: AutomationAction; headersText: string };

export function headersToText(headers?: Record<string, string>) {
  return Object.entries(headers ?? {})
    .map(([name, value]) => `${name}: ${value}`)
    .join("\n");
}

export function textToHeaders(text: string): Record<string, string> | undefined {
  const headers: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const colon = line.indexOf(":");
    if (colon > 0) headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return Object.keys(headers).length ? headers : undefined;
}

type Props = {
  step: DraftStep;
  onChange: (next: DraftStep) => void;
};

export function TcApiStepFields({ step, onChange }: Props) {
  const { t } = useI18n();
  const id = useId();
  const { action } = step;
  const set = (patch: Partial<AutomationAction>) => onChange({ ...step, action: { ...action, ...patch } });

  if (action.type === "request") {
    return (
      <div className="space-y-3">
        <div className="flex gap-2">
          <Select value={action.method ?? "GET"} onValueChange={(method) => set({ method })}>
            <SelectTrigger className="w-28 shrink-0" aria-label={t("tc__api_method")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HTTP_METHODS.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={action.url ?? ""}
            placeholder="https://api.example.com/v1/items"
            aria-label={t("tc__api_url")}
            className="font-mono text-xs"
            onChange={(e) => set({ url: e.target.value })}
          />
        </div>
        <Field>
          <FieldLabel htmlFor={`${id}-headers`}>{t("tc__api_headers")}</FieldLabel>
          <Textarea
            id={`${id}-headers`}
            rows={2}
            value={step.headersText}
            placeholder={"Content-Type: application/json\nAuthorization: Bearer {{var:token}}"}
            className="font-mono text-xs"
            onChange={(e) => onChange({ ...step, headersText: e.target.value })}
          />
        </Field>
        {action.method !== "GET" && action.method !== "HEAD" && (
          <Field>
            <FieldLabel htmlFor={`${id}-body`}>{t("tc__api_body")}</FieldLabel>
            <Textarea
              id={`${id}-body`}
              rows={3}
              value={action.body ?? ""}
              placeholder={'{"email": "qa@example.com", "password": "{{secret:password}}"}'}
              className="font-mono text-xs"
              onChange={(e) => set({ body: e.target.value })}
            />
          </Field>
        )}
      </div>
    );
  }

  if (action.type === "expect_status") {
    return (
      <Field className="w-32">
        <FieldLabel htmlFor={`${id}-status`}>{t("tc__api_status")}</FieldLabel>
        <Input
          id={`${id}-status`}
          type="number"
          min={100}
          max={599}
          value={action.status ?? ""}
          onChange={(e) => set({ status: Number(e.target.value) })}
        />
      </Field>
    );
  }

  if (action.type === "expect_json") {
    const op = action.op ?? "equals";
    return (
      <div className="flex flex-wrap items-end gap-2">
        <Field className="min-w-40 flex-1">
          <FieldLabel htmlFor={`${id}-path`}>{t("tc__api_path")}</FieldLabel>
          <Input
            id={`${id}-path`}
            value={action.path ?? ""}
            placeholder="data.items[0].name"
            className="font-mono text-xs"
            onChange={(e) => set({ path: e.target.value })}
          />
        </Field>
        <Select value={op} onValueChange={(next) => set({ op: next as JsonCheck })}>
          <SelectTrigger className="w-36" aria-label={t("tc__api_check")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="equals">{t("tc__api_op_equals")}</SelectItem>
            <SelectItem value="contains">{t("tc__api_op_contains")}</SelectItem>
            <SelectItem value="exists">{t("tc__api_op_exists")}</SelectItem>
          </SelectContent>
        </Select>
        {op !== "exists" && (
          <Input
            value={action.value ?? ""}
            aria-label={t("tc__api_value")}
            placeholder={t("tc__api_value")}
            className="min-w-32 flex-1"
            onChange={(e) => set({ value: e.target.value })}
          />
        )}
      </div>
    );
  }

  if (action.type === "save") {
    return (
      <div className="flex flex-wrap gap-2">
        <Field className="min-w-40 flex-1">
          <FieldLabel htmlFor={`${id}-save-path`}>{t("tc__api_path")}</FieldLabel>
          <Input
            id={`${id}-save-path`}
            value={action.path ?? ""}
            placeholder="data.token"
            className="font-mono text-xs"
            onChange={(e) => set({ path: e.target.value })}
          />
        </Field>
        <Field className="w-40">
          <FieldLabel htmlFor={`${id}-save-name`}>{t("tc__api_save_as")}</FieldLabel>
          <Input
            id={`${id}-save-name`}
            value={action.name ?? ""}
            placeholder="token"
            className="font-mono text-xs"
            onChange={(e) => set({ name: e.target.value.replace(/[^\w-]/g, "") })}
          />
        </Field>
      </div>
    );
  }

  return null;
}
