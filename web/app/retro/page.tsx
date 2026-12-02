"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LanguagePicker } from "@/components/language-picker";
import { AuthenticatedLayout } from "@/components/layout/authenticated-layout";
import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { PaletteSwitch } from "@/components/palette-switch";
import { RetroHistory } from "@/components/retro/retro-history";
import { Search as HeaderSearch } from "@/components/search";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { ThemeSwitch } from "@/components/theme-switch";
import { useI18n } from "@/lib/i18n";
import { retroBoardPath } from "@/lib/routes";
import { useRetroList } from "@/lib/retro/use-retro";

function Problem({ message }: { message: string }) {
  return <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">{message}</p>;
}

function History() {
  const { t } = useI18n();
  const list = useRetroList();
  useEffect(() => {
    document.title = t("retro__meta_title");
  }, [t]);
  if (list.state === "error") return <Problem message={t("retro__load_error")} />;
  if (list.state === "loading") return <WorkspaceLoading />;
  return <RetroHistory list={list} />;
}

/** Old `/retro?id=` links now open the board on its own page. */
function RetroContent() {
  const retroId = useSearchParams().get("id");
  const router = useRouter();
  useEffect(() => {
    if (retroId) router.replace(retroBoardPath(retroId));
  }, [retroId, router]);
  return retroId ? <WorkspaceLoading /> : <History />;
}

/** Retros are shared by everyone in the system, not tied to a workspace. */
export default function RetroPage() {
  return (
    <AuthenticatedLayout>
      <Header>
        <HeaderSearch />
        <div className="ms-auto flex items-center gap-2">
          <LanguagePicker />
          <PaletteSwitch />
          <ThemeSwitch />
        </div>
      </Header>
      <Main id="content" fluid className="pb-24">
        <Suspense fallback={<WorkspaceLoading />}>
          <RetroContent />
        </Suspense>
      </Main>
    </AuthenticatedLayout>
  );
}
