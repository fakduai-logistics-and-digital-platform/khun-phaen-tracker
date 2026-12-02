"use client";

import Link from "next/link";
import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { AppLogo } from "@/components/brand/app-logo";
import { LanguagePicker } from "@/components/language-picker";
import { RetroBoardView } from "@/components/retro/retro-board-view";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { ThemeSwitch } from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/auth-provider";
import { useI18n } from "@/lib/i18n";
import { type RetroAccess, useRetroBoard } from "@/lib/retro/use-retro";

function Notice({ message, signIn }: { message: string; signIn?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border bg-card p-6 text-center">
      <p className="text-sm text-muted-foreground">{message}</p>
      {signIn && (
        <Button asChild className="mt-4">
          <Link href="/login">{t("retro__sign_in")}</Link>
        </Button>
      )}
    </div>
  );
}

function Board({ retroId, access }: { retroId: string; access: RetroAccess }) {
  const { t } = useI18n();
  const { board, state, actions } = useRetroBoard(retroId, access);
  useEffect(() => {
    if (board) document.title = `${board.title} | ${t("retro__title")}`;
  }, [board, t]);
  if (state === "missing") return <Notice message={t("retro__not_found")} />;
  if (state === "denied") return <Notice message={t("retro__link_invalid")} signIn />;
  if (state === "error") return <Notice message={t("retro__load_error")} />;
  if (!board) return <WorkspaceLoading />;
  return <RetroBoardView board={board} actions={actions} guest={access.mode === "guest"} />;
}

function BoardPage() {
  const { t } = useI18n();
  const params = useSearchParams();
  const { user, loading } = useAuth();
  const retroId = params.get("id");
  const key = params.get("key");

  if (!retroId) return <Notice message={t("retro__not_found")} />;
  if (loading) return <WorkspaceLoading />;
  // Signed-in people use their account so their cards stay theirs across devices; others join with the link.
  if (user) return <Board key={`member:${retroId}`} retroId={retroId} access={{ mode: "member" }} />;
  if (key) return <Board key={`guest:${retroId}`} retroId={retroId} access={{ mode: "guest", key }} />;
  return <Notice message={t("retro__link_invalid")} signIn />;
}

/** A retro board on its own page, open to members and to guests holding the share link. */
export default function RetroBoardPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
          <Link href={user ? "/retro/" : "/login"} className="flex items-center gap-2 text-sm font-semibold">
            <AppLogo className="size-7" />
            Khun Phaen
          </Link>
          {!user && <span className="text-sm text-muted-foreground">· {t("retro__guest_badge")}</span>}
          <div className="ms-auto flex items-center gap-2">
            <LanguagePicker />
            <ThemeSwitch />
          </div>
        </div>
      </header>
      <main id="content" className="px-4 py-6 sm:px-6">
        <Suspense fallback={<WorkspaceLoading />}>
          <BoardPage />
        </Suspense>
      </main>
    </div>
  );
}
