"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import { aesDecrypt, aesEncrypt } from "./crypto-utils";
import { ErrorBanner, Output } from "./shared";

type Mode = "encrypt" | "decrypt";

export function AesPanel() {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>("encrypt");
  const [input, setInput] = useState("");
  const [password, setPassword] = useState("");
  const [output, setOutput] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  function reset() {
    setOutput("");
    setFailed(false);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    reset();
    setBusy(true);
    try {
      setOutput(await (mode === "encrypt" ? aesEncrypt : aesDecrypt)(input, password));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Tabs
        value={mode}
        onValueChange={(v) => {
          setMode(v as Mode);
          setInput("");
          reset();
        }}
      >
        <TabsList>
          <TabsTrigger value="encrypt">{t("encoderDecoder__aes_encrypt")}</TabsTrigger>
          <TabsTrigger value="decrypt">{t("encoderDecoder__aes_decrypt")}</TabsTrigger>
        </TabsList>
      </Tabs>
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="aes-input">
            {mode === "encrypt" ? t("encoderDecoder__label_plain") : t("encoderDecoder__aes_ciphertext")}
          </Label>
          <Textarea
            id="aes-input"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              reset();
            }}
            rows={4}
            spellCheck={false}
            className="font-mono text-sm"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="aes-password">{t("encoderDecoder__aes_password")}</Label>
          <Input
            id="aes-password"
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              reset();
            }}
            autoComplete="off"
          />
        </div>
        <Button type="submit" className="self-start" disabled={!input || !password || busy}>
          {mode === "encrypt" ? t("encoderDecoder__aes_encrypt") : t("encoderDecoder__aes_decrypt")}
        </Button>
      </form>
      {failed && <ErrorBanner message={t(`encoderDecoder__error_aes_${mode}`)} />}
      <Output
        label={mode === "encrypt" ? t("encoderDecoder__aes_ciphertext") : t("encoderDecoder__output_decoded")}
        value={output}
      />
    </>
  );
}
