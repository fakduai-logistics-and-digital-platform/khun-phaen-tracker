import type { AutomationAction } from "./tc-types";

const ACTION_LABEL: Record<string, string> = {
  goto: "tc__auto_goto",
  click: "tc__auto_click",
  fill: "tc__auto_fill",
  select: "tc__auto_select",
  press: "tc__auto_press",
  expect_text: "tc__auto_expect_text",
  expect_url: "tc__auto_expect_url",
  wait: "tc__auto_wait",
  request: "tc__auto_request",
  expect_status: "tc__auto_expect_status",
  expect_json: "tc__auto_expect_json",
  save: "tc__auto_save",
};

type Translate = (key: string, params?: Record<string, string | number>) => string;

function subject(t: Translate, action: AutomationAction): string {
  if (action.type === "click") return action.text || action.selector || "";
  if (action.type === "fill" || action.type === "select") return action.selector || "";
  if (action.type === "expect_text") return action.text || "";
  if (action.type === "expect_url") return action.contains || "";
  if (action.type === "goto") return action.url || "";
  if (action.type === "press") return action.key || "";
  if (action.type === "request") return `${action.method ?? "GET"} ${action.url ?? ""}`;
  if (action.type === "expect_status") return String(action.status ?? "");
  if (action.type === "save") return `${action.path ?? ""} → ${action.name ?? ""}`;
  if (action.type === "expect_json") {
    const op = action.op ?? "equals";
    return t(`tc__auto_json_${op}`, { path: action.path || "$", value: action.value ?? "" });
  }
  return String(action.ms ?? "");
}

export function describeAction(t: Translate, action: AutomationAction) {
  return t(ACTION_LABEL[action.type] ?? "tc__auto_click", { value: subject(t, action) });
}
