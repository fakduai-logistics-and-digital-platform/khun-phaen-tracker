"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LayoutDashboard, LogIn, RefreshCw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api/apis";
import { useAuth } from "@/lib/auth/auth-provider";
import { discordActivityProof } from "@/lib/discord/activity";
import { type DiscordSignInFailure, discordActivitySignIn } from "@/lib/discord/sign-in";
import { useI18n } from "@/lib/i18n";
import { retroBoardPath, retroPath } from "@/lib/routes";

type Identity = { state: "verifying" } | { state: "member" } | { state: "guest"; failure: DiscordSignInFailure };
type RetroState = "checking" | "waiting" | "closed" | "error";
type RetroLookup = { state: RetroState } | { state: "found"; id: string; key: string };

async function findRetro(): Promise<RetroLookup> {
  try {
    const response = await api.retros.joinActivity(await discordActivityProof());
    if (response.status === 404) return { state: "waiting" };
    if (response.status === 409) return { state: "closed" };
    if (response.ok) {
      const { id, key } = await response.json();
      if (typeof id === "string" && typeof key === "string" && id && key) return { state: "found", id, key };
    }
  } catch {
    // The person can check again if the Discord handshake or request fails.
  }
  return { state: "error" };
}

/**
 * What Discord opens first. Every launch proves who is in the Activity with Discord before anything else: a
 * linked account is signed in (replacing any session left from before), anyone else continues as an anonymous
 * Retro guest. From here people go to the normal app or to this Activity's Retro.
 */
export function DiscordActivityHome() {
  const { t } = useI18n();
  const { user, loading, signIn, signOut } = useAuth();
  const [identity, setIdentity] = useState<Identity>({ state: "verifying" });
  const [retro, setRetro] = useState<RetroLookup>({ state: "checking" });
  const started = useRef(false);

  const verify = useCallback(async () => {
    setIdentity({ state: "verifying" });
    const result = await discordActivitySignIn();
    if ("failure" in result) {
      // A session that Discord cannot vouch for this time is not kept.
      await signOut();
      setIdentity({ state: "guest", failure: result.failure });
      return;
    }
    signIn(result.token, result.user);
    setIdentity({ state: "member" });
  }, [signIn, signOut]);

  const lookUpRetro = useCallback(async () => {
    setRetro({ state: "checking" });
    setRetro(await findRetro());
  }, []);

  // Wait for the stored session to be read first, so it cannot overwrite the one Discord just confirmed.
  useEffect(() => {
    if (loading || started.current) return;
    started.current = true;
    void verify();
    void lookUpRetro();
  }, [loading, verify, lookUpRetro]);

  const verifying = identity.state === "verifying";
  const member = identity.state === "member" && !!user;
  const name = user?.profile?.nickname || user?.profile?.first_name || user?.email;

  return (
    <main className="mx-auto flex max-w-lg flex-col gap-4 p-6">
      <Card>
        <CardHeader>
          <CardTitle>Khun Phaen</CardTitle>
          <CardDescription role="status">
            {verifying
              ? t("discordActivity__verifying")
              : member
                ? t("discordActivity__signed_in", { name: name ?? "" })
                : t("discordActivity__guest")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {identity.state === "guest" && (
            <Alert variant={identity.failure === "not_linked" ? "default" : "destructive"}>
              <AlertDescription>{t(`discordLogin__error_${identity.failure}`)}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            {verifying ? (
              <Button disabled>
                <Spinner data-icon="inline-start" />
                {t("discordActivity__verifying_short")}
              </Button>
            ) : member ? (
              <Button asChild>
                <Link href="/dashboard">
                  <LayoutDashboard data-icon="inline-start" />
                  {t("discordActivity__open_app")}
                </Link>
              </Button>
            ) : (
              <Button variant="outline" onClick={() => void verify()}>
                <LogIn data-icon="inline-start" />
                {t("discordActivity__verify_again")}
              </Button>
            )}
          </div>
        </CardContent>

        <Separator />

        <CardHeader>
          <CardTitle className="text-base">{t("retro__title")}</CardTitle>
          <CardDescription role="status">
            {retro.state === "found" ? t("discordActivity__retro_found") : t(`retro__activity_${retro.state}`)}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {retro.state === "found" && verifying ? (
            <Button disabled>{t("retro__activity_retry")}</Button>
          ) : retro.state === "found" ? (
            <Button asChild>
              <Link href={member ? retroBoardPath(retro.id) : retroBoardPath(retro.id, retro.key, "guest")}>
                {member ? t("discordActivity__join_retro") : t("retro__activity_retry")}
              </Link>
            </Button>
          ) : (
            <Button variant="outline" disabled={retro.state === "checking"} onClick={() => void lookUpRetro()}>
              <RefreshCw data-icon="inline-start" />
              {t("discordActivity__check_again")}
            </Button>
          )}
          {member && (
            <Button asChild variant="outline">
              <Link href={retroPath()}>{t("retro__activity_host")}</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
