"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import { HMAC_ALGS, signJwt, verifyJwt, type HmacAlg } from "./crypto-utils";
import { JwtSecretField } from "./jwt-secret-field";
import { CopyButton, ErrorBanner, OptionSelect, Output } from "./shared";

type JwtResult = {
  header: Record<string, unknown> | null;
  payload: Record<string, unknown> | null;
  errorKey: string;
  notExpired: boolean | null;
};

const KNOWN_CLAIMS = [
  "exp",
  "iat",
  "nbf",
  "sub",
  "iss",
  "aud",
  "jti",
  "role",
  "user_id",
  "email",
  "name",
  "scope",
  "permissions",
];
const TIMESTAMP_CLAIMS = ["exp", "iat", "nbf"];

function decodeSegment(part: string) {
  return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as Record<string, unknown>;
}

function decodeJwt(input: string): JwtResult {
  const empty: JwtResult = { header: null, payload: null, errorKey: "", notExpired: null };
  const token = input.trim();
  if (!token) return empty;

  const parts = token.split(".");
  if (parts.length !== 3) {
    return { ...empty, errorKey: "encoderDecoder__error_jwt_parts" };
  }

  let header: Record<string, unknown>;
  try {
    header = decodeSegment(parts[0]);
  } catch {
    return { ...empty, errorKey: "encoderDecoder__error_jwt_header" };
  }

  let payload: Record<string, unknown>;
  try {
    payload = decodeSegment(parts[1]);
  } catch {
    return { ...empty, header, errorKey: "encoderDecoder__error_jwt_payload" };
  }

  const notExpired = payload?.exp ? (payload.exp as number) * 1000 > Date.now() : null;
  return { header, payload, errorKey: "", notExpired };
}

function formatTimestamp(ts: number, t: (key: string) => string): string {
  const date = new Date(ts * 1000);
  const isExpired = ts * 1000 < Date.now();
  return `${date.toLocaleString()} ${isExpired ? t("encoderDecoder__timestamp_expired") : t("encoderDecoder__timestamp_valid")}`;
}

function JsonSection({ title, value }: { title: string; value: Record<string, unknown> }) {
  const json = JSON.stringify(value, null, 2);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">{title}</p>
        <CopyButton text={json} />
      </div>
      <pre className="overflow-x-auto rounded-md border bg-muted/30 p-3 font-mono text-sm">{json}</pre>
    </div>
  );
}

function SignatureStatus({ token, alg, secret, isBase64 }: { token: string; alg: string; secret: string; isBase64: boolean }) {
  const { t } = useI18n();
  const supported = HMAC_ALGS.includes(alg as HmacAlg);
  const [result, setResult] = useState<{ key: string; valid: boolean } | null>(null);
  const key = JSON.stringify([token, alg, secret, isBase64]);

  useEffect(() => {
    if (!secret || !supported) return;
    let cancelled = false;
    verifyJwt(token, secret, alg as HmacAlg, isBase64)
      .catch(() => false)
      .then((valid) => {
        if (!cancelled) setResult({ key, valid });
      });
    return () => {
      cancelled = true;
    };
  }, [token, alg, secret, isBase64, supported, key]);

  if (!secret) return null;
  if (!supported) return <ErrorBanner message={t("encoderDecoder__signature_unsupported")} />;
  if (result?.key !== key) return null;
  if (!result.valid) return <ErrorBanner message={t("encoderDecoder__signature_invalid")} />;
  return (
    <p role="status" className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm text-success">
      <ShieldCheck className="size-4 shrink-0" />
      {t("encoderDecoder__signature_valid")}
    </p>
  );
}

const SAMPLE_PAYLOAD = '{\n  "sub": "1234567890",\n  "name": "John Doe"\n}';

function JwtSigner({ secret, isBase64 }: { secret: string; isBase64: boolean }) {
  const { t } = useI18n();
  const [alg, setAlg] = useState<HmacAlg>("HS256");
  const [payload, setPayload] = useState(SAMPLE_PAYLOAD);
  const [signed, setSigned] = useState({ token: "", errorKey: "" });

  useEffect(() => {
    let cancelled = false;
    async function sign() {
      if (!secret) return { token: "", errorKey: "" };
      let claims: unknown;
      try {
        claims = JSON.parse(payload);
      } catch {
        return { token: "", errorKey: "encoderDecoder__error_jwt_json" };
      }
      if (!claims || typeof claims !== "object" || Array.isArray(claims)) {
        return { token: "", errorKey: "encoderDecoder__error_jwt_json" };
      }
      try {
        return { token: await signJwt(claims, secret, alg, isBase64), errorKey: "" };
      } catch {
        return { token: "", errorKey: "encoderDecoder__error_jwt_secret" };
      }
    }
    sign().then((next) => {
      if (!cancelled) setSigned(next);
    });
    return () => {
      cancelled = true;
    };
  }, [payload, secret, alg, isBase64]);

  return (
    <>
      <OptionSelect label={t("encoderDecoder__algorithm")} value={alg} options={HMAC_ALGS} onChange={setAlg} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="jwt-payload-input">{t("encoderDecoder__payload")}</Label>
        <Textarea
          id="jwt-payload-input"
          value={payload}
          onChange={(e) => setPayload(e.target.value)}
          rows={5}
          spellCheck={false}
          className="font-mono text-sm"
        />
      </div>
      {signed.errorKey && <ErrorBanner message={t(signed.errorKey)} />}
      <Output label={t("encoderDecoder__jwt_token")} value={signed.token} />
    </>
  );
}

export function JwtPanel() {
  const { t } = useI18n();
  const [mode, setMode] = useState<"decode" | "sign">("decode");
  const [input, setInput] = useState("");
  const [secret, setSecret] = useState("");
  const [isBase64, setIsBase64] = useState(false);
  const jwt = useMemo(() => decodeJwt(input), [input]);

  return (
    <>
      <Tabs value={mode} onValueChange={(v) => setMode(v as "decode" | "sign")}>
        <TabsList>
          <TabsTrigger value="decode">{t("encoderDecoder__jwt_verify")}</TabsTrigger>
          <TabsTrigger value="sign">{t("encoderDecoder__jwt_sign")}</TabsTrigger>
        </TabsList>
      </Tabs>

      {mode === "decode" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="jwt-input">{t("encoderDecoder__jwt_token")}</Label>
          <Textarea
            id="jwt-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={3}
            spellCheck={false}
            className="font-mono text-sm"
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"
          />
        </div>
      )}

      <JwtSecretField secret={secret} isBase64={isBase64} onSecretChange={setSecret} onBase64Change={setIsBase64} />

      {mode === "sign" && <JwtSigner secret={secret} isBase64={isBase64} />}

      {mode === "decode" && (
        <>
          {jwt.errorKey && <ErrorBanner message={t(jwt.errorKey)} />}

          {jwt.header && jwt.payload && (
            <>
              <SignatureStatus token={input.trim()} alg={String(jwt.header.alg)} secret={secret} isBase64={isBase64} />

              {Boolean(jwt.payload.exp) &&
                (jwt.notExpired ? (
                  <p className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm text-success">
                    <ShieldCheck className="size-4 shrink-0" />
                    {t("encoderDecoder__token_valid")}
                  </p>
                ) : (
                  <p className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm text-destructive">
                    <AlertTriangle className="size-4 shrink-0" />
                    {t("encoderDecoder__token_expired")}
                  </p>
                ))}

              <JsonSection title={t("encoderDecoder__header")} value={jwt.header} />
              <JsonSection title={t("encoderDecoder__payload")} value={jwt.payload} />

              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">{t("encoderDecoder__key_claims")}</p>
                {Object.entries(jwt.payload).map(([key, value]) => (
                  <div key={key} className="flex items-start gap-3 rounded-md border bg-muted/30 px-3 py-2">
                    <Badge variant={KNOWN_CLAIMS.includes(key) ? "default" : "outline"} className="w-28">
                      {key}
                    </Badge>
                    <span className="flex-1 break-all font-mono text-sm">
                      {TIMESTAMP_CLAIMS.includes(key) && typeof value === "number"
                        ? formatTimestamp(value, t)
                        : typeof value === "object"
                          ? JSON.stringify(value)
                          : String(value)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
