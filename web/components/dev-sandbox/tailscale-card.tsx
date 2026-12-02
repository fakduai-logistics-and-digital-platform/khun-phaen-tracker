"use client";

import { useState } from "react";
import { ExternalLink, Loader2, Plug, Unplug } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  connect,
  defaultSandboxHostname,
  disconnect,
  forgetMachine,
  sandbox,
  type SandboxTailscale,
} from "@/lib/dev-sandbox/sandbox";
import { useI18n } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { CopyRow } from "./copy-row";

function tailscaleView(state: SandboxTailscale["state"] | undefined) {
  switch (state) {
    case "running":
      return { key: "devSandbox__ts_connected", dot: "bg-success" };
    case "needs-login":
      return { key: "devSandbox__ts_needs_login", dot: "bg-warning" };
    case "needs-machine-auth":
      return { key: "devSandbox__ts_needs_approval", dot: "bg-warning" };
    case "stopped":
    case "logged-out":
      return { key: "devSandbox__ts_disconnected", dot: "bg-muted-foreground" };
    default:
      return { key: "devSandbox__ts_connecting", dot: "bg-warning" };
  }
}

export function TailscaleCard() {
  const { t } = useI18n();
  const { machine, error, tailscale, saved } = useStore(sandbox);
  const [hostname, setHostname] = useState(defaultSandboxHostname);
  const [authKey, setAuthKey] = useState("");
  const remembered = !!saved?.login;
  const view = tailscaleView(tailscale?.state);
  const connected = tailscale?.state === "running";

  function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    const name = remembered ? saved.hostname : hostname.trim();
    if (name) void connect({ hostname: name, authKey });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tailscale</CardTitle>
        <CardDescription>{t("devSandbox__ts_description")}</CardDescription>
        {machine === "on" && (
          <CardAction>
            <Button type="button" variant="outline" size="sm" onClick={disconnect}>
              <Unplug />
              {t("devSandbox__disconnect")}
            </Button>
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {(machine === "off" || machine === "error") && (
          <form onSubmit={handleConnect} className="space-y-4">
            {remembered ? (
              <p className="text-sm text-muted-foreground">
                {t("devSandbox__remembered")} <span className="font-mono text-foreground">{saved.hostname}</span>
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="sandbox-hostname">{t("devSandbox__hostname_label")}</Label>
                  <Input
                    id="sandbox-hostname"
                    value={hostname}
                    onChange={(e) => setHostname(e.target.value.replace(/[^a-zA-Z0-9-]/g, "").toLowerCase())}
                    maxLength={63}
                    required
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sandbox-authkey">{t("devSandbox__authkey_label")}</Label>
                  <Input
                    id="sandbox-authkey"
                    type="password"
                    value={authKey}
                    onChange={(e) => setAuthKey(e.target.value)}
                    placeholder="tskey-auth-…"
                    autoComplete="off"
                  />
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2">{t("devSandbox__authkey_hint")}</p>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={!remembered && !hostname.trim()}>
                <Plug />
                {t("devSandbox__connect")}
              </Button>
              {remembered && (
                <Button type="button" variant="ghost" onClick={forgetMachine}>
                  {t("devSandbox__forget")}
                </Button>
              )}
            </div>
          </form>
        )}

        {machine === "error" && error && (
          <Alert variant="destructive">
            <AlertTitle>{t("devSandbox__error_title")}</AlertTitle>
            <AlertDescription className="font-mono text-xs break-all">{error}</AlertDescription>
          </Alert>
        )}

        {machine === "booting" && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" />
            {t("devSandbox__booting")}
          </p>
        )}

        {machine === "on" && (
          <>
            <p className="flex items-center gap-2 text-sm" role="status">
              <span aria-hidden className={cn("size-2 rounded-full", view.dot)} />
              {t(view.key)}
              {saved && <span className="font-mono text-muted-foreground">{saved.hostname}</span>}
            </p>

            {tailscale?.state === "needs-login" && tailscale.authURL && (
              <Alert>
                <AlertTitle>{t("devSandbox__login_title")}</AlertTitle>
                <AlertDescription className="space-y-3">
                  <p>{t("devSandbox__login_hint")}</p>
                  <Button asChild size="sm">
                    <a href={tailscale.authURL} target="_blank" rel="noreferrer">
                      <ExternalLink />
                      {t("devSandbox__login_button")}
                    </a>
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {tailscale?.state === "needs-machine-auth" && (
              <Alert>
                <AlertDescription>{t("devSandbox__approval_hint")}</AlertDescription>
              </Alert>
            )}

            {tailscale?.error && !connected && (
              <p className="font-mono text-xs break-all text-muted-foreground">{tailscale.error}</p>
            )}

            {connected && saved && (
              <dl className="divide-y rounded-lg border px-4">
                <CopyRow label={t("devSandbox__field_host")} value={tailscale.name || tailscale.address || ""} />
                {tailscale.address && <CopyRow label={t("devSandbox__field_ip")} value={tailscale.address} />}
                <CopyRow label={t("devSandbox__field_password")} value={saved.password} secret />
              </dl>
            )}
          </>
        )}

        <p className="text-xs text-muted-foreground">{t("devSandbox__ts_note")}</p>
      </CardContent>
    </Card>
  );
}
