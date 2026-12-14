"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "@/lib/auth/auth-provider";
import { discordActivitySignIn } from "@/lib/discord/sign-in";
import { useI18n } from "@/lib/i18n";

// Signing out returns here; only the first visit signs in without being asked.
let attempted = false;

/** Replaces the password form inside Discord, where the sign-in challenge cannot load. */
export function DiscordSignIn() {
  const { t } = useI18n();
  const { signIn } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const start = useCallback(async () => {
    setBusy(true);
    setError("");
    const result = await discordActivitySignIn();
    setBusy(false);
    if ("failure" in result) {
      setError(result.failure);
      return;
    }
    signIn(result.token, result.user);
    router.push("/dashboard");
  }, [router, signIn]);

  useEffect(() => {
    if (attempted) return;
    attempted = true;
    void start();
  }, [start]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{t("login__title")}</CardTitle>
        <CardDescription>{t("discordLogin__subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{t(`discordLogin__error_${error}`)}</AlertDescription>
          </Alert>
        )}
        <Button className="w-full" disabled={busy} onClick={() => void start()}>
          {busy ? <Spinner data-icon="inline-start" /> : <LogIn data-icon="inline-start" />}
          {t("discordLogin__button")}
        </Button>
      </CardContent>
    </Card>
  );
}
