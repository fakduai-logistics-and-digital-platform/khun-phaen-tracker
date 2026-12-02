"use client";

import { useEffect } from "react";
import { LanguagePicker } from "@/components/language-picker";
import { ServicesCard } from "@/components/dev-sandbox/services-card";
import { TailscaleCard } from "@/components/dev-sandbox/tailscale-card";
import { AuthenticatedLayout } from "@/components/layout/authenticated-layout";
import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { PaletteSwitch } from "@/components/palette-switch";
import { Search as HeaderSearch } from "@/components/search";
import { ThemeSwitch } from "@/components/theme-switch";
import { initSandbox } from "@/lib/dev-sandbox/sandbox";
import { useI18n } from "@/lib/i18n";

export default function DevSandboxPage() {
  const { t } = useI18n();

  useEffect(() => {
    document.title = t("devSandbox__meta_title");
  }, [t]);

  useEffect(() => {
    initSandbox();
  }, []);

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
      <Main id="content" className="space-y-6">
        <header>
          <h1 className="text-2xl font-semibold">{t("devSandbox__title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("devSandbox__subtitle")}</p>
        </header>
        <TailscaleCard />
        <ServicesCard />
      </Main>
    </AuthenticatedLayout>
  );
}
