"use client";

import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Send } from "lucide-react";
import { DiscordIcon } from "@/components/brand/discord-icon";
import { IntegrationCard } from "@/components/profile/integration-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api/apis";
import { useI18n } from "@/lib/i18n";

type DiscordStatus = {
  available: boolean;
  discord_id: string;
  valid_id: boolean;
  verified: boolean;
  enabled: boolean;
  code_pending: boolean;
};

const REASONS = ["invalid_id", "unreachable", "too_many", "wrong_code", "expired"];

/** Opt-in to bot direct messages. Hidden until the server has a bot token. */
export function DiscordIntegration({ savedId }: { savedId: string }) {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<DiscordStatus | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.discord.status();
      if (res.ok) setStatus(await res.json());
    } catch {
      /* The section simply stays hidden when the status cannot load. */
    }
  }, []);

  useEffect(() => {
    setCode("");
    setError("");
    void load();
  }, [load, savedId]);

  async function run(request: () => Promise<Response>) {
    setBusy(true);
    setError("");
    try {
      const res = await request();
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(t(`discordNotify__error_${REASONS.includes(data.reason) ? data.reason : "generic"}`));
      } else {
        setCode("");
        await load();
      }
    } catch {
      setError(t("discordNotify__error_generic"));
    } finally {
      setBusy(false);
    }
  }

  if (!status?.available) return null;

  return (
    <>
      <IntegrationCard
        icon={<DiscordIcon className="size-5" />}
        name="Discord"
        description={
          status.verified ? t("discordNotify__verified", { id: status.discord_id }) : t("discordNotify__card")
        }
        connected={status.verified}
        actionLabel={status.verified ? t("discordNotify__connected_badge") : t("discordNotify__connect")}
        onOpen={() => setOpen(true)}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("discordNotify__title")}</DialogTitle>
            <DialogDescription>{t("discordNotify__subtitle")}</DialogDescription>
          </DialogHeader>

          {!status.valid_id ? (
            <p className="text-sm">{t("discordNotify__need_id")}</p>
          ) : status.verified ? (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm">
                <BadgeCheck className="size-4 text-success" aria-hidden="true" />
                {t("discordNotify__verified", { id: status.discord_id })}
              </p>
              <div className="flex items-center gap-3">
                <Switch
                  id="discord-enabled"
                  checked={status.enabled}
                  disabled={busy}
                  onCheckedChange={(enabled) => void run(() => api.discord.setEnabled(enabled))}
                />
                <Label htmlFor="discord-enabled">{t("discordNotify__enabled")}</Label>
              </div>
            </div>
          ) : (
            <FieldGroup>
              <p className="text-sm">{t("discordNotify__verify_intro", { id: status.discord_id })}</p>
              {status.code_pending && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(() => api.discord.verify(code));
                  }}
                >
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="discord-code">{t("discordNotify__code_label")}</FieldLabel>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        id="discord-code"
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        aria-invalid={error ? true : undefined}
                        className="w-36 font-mono"
                      />
                      <Button type="submit" disabled={busy || code.length !== 6}>
                        {t("discordNotify__confirm")}
                      </Button>
                    </div>
                  </Field>
                </form>
              )}
              <Button
                variant={status.code_pending ? "outline" : "default"}
                className="w-fit"
                disabled={busy}
                onClick={() => void run(() => api.discord.sendCode(locale))}
              >
                {busy ? <Spinner data-icon="inline-start" /> : <Send data-icon="inline-start" />}
                {t(status.code_pending ? "discordNotify__resend_code" : "discordNotify__send_code")}
              </Button>
            </FieldGroup>
          )}

          {error && <FieldError>{error}</FieldError>}
        </DialogContent>
      </Dialog>
    </>
  );
}
