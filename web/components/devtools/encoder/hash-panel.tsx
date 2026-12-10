"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import { digestHex, HASH_NAMES } from "./crypto-utils";
import { Output } from "./shared";

export function HashPanel() {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [secret, setSecret] = useState("");
  const [digests, setDigests] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all(HASH_NAMES.map((name) => (text ? digestHex(text, name, secret) : ""))).then((next) => {
      if (!cancelled) setDigests(next);
    });
    return () => {
      cancelled = true;
    };
  }, [text, secret]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="hash-input">{t("encoderDecoder__label_plain")}</Label>
        <Textarea
          id="hash-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          spellCheck={false}
          className="font-mono text-sm"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="hash-secret">{t("encoderDecoder__hmac_secret")}</Label>
        <Input
          id="hash-secret"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
        />
      </div>
      {HASH_NAMES.map((name, i) => (
        <Output key={name} label={secret ? `HMAC-${name}` : name} value={digests[i] ?? ""} />
      ))}
    </>
  );
}
