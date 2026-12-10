"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { ErrorBanner, OptionSelect, Output } from "./shared";
import { generateSshKey, SSH_KEY_TYPES, type SshKeyType } from "./ssh-key";

function download(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function SshPanel() {
  const { t } = useI18n();
  const [type, setType] = useState<SshKeyType>("ed25519");
  const [comment, setComment] = useState("");
  const [pair, setPair] = useState<(Awaited<ReturnType<typeof generateSshKey>> & { filename: string }) | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleGenerate(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailed(false);
    setPair(null);
    try {
      const keys = await generateSshKey(type, comment.trim());
      setPair({ ...keys, filename: `id_${type.split("-")[0]}` });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form onSubmit={(e) => void handleGenerate(e)} className="flex flex-wrap items-center gap-2">
        <OptionSelect label={t("encoderDecoder__algorithm")} value={type} options={SSH_KEY_TYPES} onChange={setType} />
        <Input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          aria-label={t("encoderDecoder__ssh_comment")}
          placeholder={t("encoderDecoder__ssh_comment")}
          className="min-w-48 flex-1"
        />
        <Button type="submit" disabled={busy}>
          {t("encoderDecoder__ssh_generate")}
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">{t("encoderDecoder__ssh_note")}</p>
      {failed && <ErrorBanner message={t("encoderDecoder__error_ssh")} />}
      {pair && (
        <>
          <Output label={t("encoderDecoder__ssh_public")} value={pair.publicKey} />
          <Output label={t("encoderDecoder__ssh_private")} value={pair.privateKey} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => download(`${pair.filename}.pub`, `${pair.publicKey}\n`)}>
              <Download />
              {pair.filename}.pub
            </Button>
            <Button type="button" variant="outline" onClick={() => download(pair.filename, pair.privateKey)}>
              <Download />
              {pair.filename}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
