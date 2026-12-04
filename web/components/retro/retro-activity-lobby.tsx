"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api/apis";
import { useAuth } from "@/lib/auth/auth-provider";
import { discordActivityProof } from "@/lib/discord/activity";
import { useI18n } from "@/lib/i18n";
import { retroBoardPath, retroPath } from "@/lib/routes";

type JoinState = "checking" | "waiting" | "closed" | "error";

type JoinResult = { id: string; key: string } | { state: Exclude<JoinState, "checking"> };

async function join(): Promise<JoinResult> {
  try {
    const response = await api.retros.joinActivity(await discordActivityProof());
    if (response.status === 404) return { state: "waiting" };
    if (response.status === 409) return { state: "closed" };
    if (response.ok) {
      const { id, key } = await response.json();
      if (typeof id === "string" && typeof key === "string" && id && key) return { id, key };
    }
  } catch {
    // The participant can retry if the Discord handshake or request fails.
  }
  return { state: "error" };
}

export function RetroActivityLobby() {
  const { t } = useI18n();
  const { user, loading } = useAuth();
  const router = useRouter();
  const [state, setState] = useState<JoinState>("checking");
  const [attempt, setAttempt] = useState(0);
  const pending = useRef<{ attempt: number; result: ReturnType<typeof join> } | null>(null);

  useEffect(() => {
    if (pending.current?.attempt !== attempt) pending.current = { attempt, result: join() };
    let active = true;
    void pending.current.result.then((result) => {
      if (!active) return;
      if ("id" in result) router.replace(retroBoardPath(result.id, result.key, "guest"));
      else setState(result.state);
    });
    return () => {
      active = false;
    };
  }, [attempt, router]);

  return (
    <main className="mx-auto max-w-lg p-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("retro__title")}</CardTitle>
          <CardDescription role="status">{t(`retro__activity_${state}`)}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            disabled={state === "checking"}
            onClick={() => {
              setState("checking");
              setAttempt((value) => value + 1);
            }}
          >
            {t("retro__activity_retry")}
          </Button>
          {!loading && (
            <Button asChild variant="outline">
              <Link href={user ? retroPath() : "/login"}>{t("retro__activity_host")}</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
