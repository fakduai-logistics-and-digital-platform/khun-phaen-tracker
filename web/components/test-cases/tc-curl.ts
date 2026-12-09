import type { AutomationAction } from "./tc-types";

/** Headers a copied browser request carries that would only break or clutter a replay. */
const DROPPED_HEADERS = /^(accept-encoding|content-length|host|connection|priority|sec-fetch-.*|sec-ch-.*)$/i;
const SENSITIVE_HEADERS = /^(authorization|cookie|x-api-key|x-auth-token|proxy-authorization)$/i;
const DATA_FLAGS = new Set(["-d", "--data", "--data-raw", "--data-binary", "--data-ascii", "--data-urlencode", "--json"]);
const IGNORED_WITH_VALUE = new Set(["-o", "--output", "-m", "--max-time", "--connect-timeout", "-A", "--user-agent", "-e", "--referer", "-w", "--write-out", "--retry"]);

/** Splits a bash-style command line: quotes, `$'...'`, backslash escapes and line continuations. */
export function shellWords(input: string): string[] {
  const words: string[] = [];
  let current = "";
  let started = false;
  let i = 0;
  const text = input.replace(/\\\r?\n/g, " ");
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) {
      if (started) words.push(current);
      current = "";
      started = false;
      i++;
    } else if (c === "'") {
      const end = text.indexOf("'", i + 1);
      current += text.slice(i + 1, end === -1 ? undefined : end);
      started = true;
      i = end === -1 ? text.length : end + 1;
    } else if (c === "$" && text[i + 1] === "'") {
      i += 2;
      while (i < text.length && text[i] !== "'") {
        if (text[i] === "\\" && i + 1 < text.length) {
          const next = text[i + 1];
          const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", "'": "'", "\\": "\\", '"': '"' };
          if (next === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
            current += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
            i += 6;
            continue;
          }
          current += map[next] ?? next;
          i += 2;
        } else {
          current += text[i++];
        }
      }
      started = true;
      i++;
    } else if (c === '"') {
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === "\\" && /["\\$`]/.test(text[i + 1] ?? "")) {
          current += text[i + 1];
          i += 2;
        } else {
          current += text[i++];
        }
      }
      started = true;
      i++;
    } else if (c === "\\" && i + 1 < text.length) {
      current += text[i + 1];
      started = true;
      i += 2;
    } else {
      current += c;
      started = true;
      i++;
    }
  }
  if (started) words.push(current);
  return words;
}

export type ParsedCurl = {
  request: AutomationAction;
  /** Header names that carry credentials and should become `{{secret:...}}`. */
  sensitive: string[];
};

/** Turns a `curl` command (Copy as cURL in browser dev tools) into a request step. */
export function parseCurl(input: string): ParsedCurl | null {
  const words = shellWords(input.trim());
  if (words[0] !== "curl") return null;
  let method = "";
  let url = "";
  const headers: Record<string, string> = {};
  const body: string[] = [];
  const sensitive: string[] = [];
  const setHeader = (name: string, value: string) => {
    if (DROPPED_HEADERS.test(name)) return;
    const existing = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
    headers[existing ?? name] = value;
    if (SENSITIVE_HEADERS.test(name) && !sensitive.includes(name)) sensitive.push(name);
  };

  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    const [flag, inline] = word.startsWith("--") && word.includes("=") ? [word.slice(0, word.indexOf("=")), word.slice(word.indexOf("=") + 1)] : [word, undefined];
    const value = () => inline ?? words[++i] ?? "";
    if (flag === "-X" || flag === "--request") method = value().toUpperCase();
    else if (flag.startsWith("-X") && flag.length > 2) method = flag.slice(2).toUpperCase();
    else if (flag === "-H" || flag === "--header") {
      const header = value();
      const colon = header.indexOf(":");
      if (colon > 0) setHeader(header.slice(0, colon).trim(), header.slice(colon + 1).trim());
    } else if (DATA_FLAGS.has(flag)) {
      body.push(value());
      if (flag === "--json") {
        setHeader("Content-Type", "application/json");
        setHeader("Accept", "application/json");
      }
    } else if (flag === "-b" || flag === "--cookie") setHeader("Cookie", value());
    else if (flag === "-u" || flag === "--user") setHeader("Authorization", `Basic ${btoa(value())}`);
    else if (flag === "--url") url = value();
    else if (IGNORED_WITH_VALUE.has(flag)) value();
    else if (flag === "-I" || flag === "--head") method = "HEAD";
    else if (!flag.startsWith("-") && !url) url = flag;
  }
  if (!url) return null;
  const request: AutomationAction = { type: "request", method: method || (body.length ? "POST" : "GET"), url };
  if (Object.keys(headers).length) request.headers = headers;
  if (body.length) request.body = body.join("&");
  return { request, sensitive };
}
