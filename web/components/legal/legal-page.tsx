"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AppLogo } from "@/components/brand/app-logo";
import { LanguagePicker } from "@/components/language-picker";
import { ThemeSwitch } from "@/components/theme-switch";
import { useI18n } from "@/lib/i18n";

const UPDATED = "2026-12-05";
const ISSUES_URL = "https://github.com/fakduai-logistics-and-digital-platform/khun-phaen-tracker/issues";

const SECTIONS = {
  privacy: ["privacy_collect", "privacy_use", "privacy_share", "privacy_third", "privacy_keep"],
  terms: ["terms_account", "terms_use", "terms_content", "terms_service", "terms_license", "terms_changes"],
};

/** Public documents: readable without an account, as services such as Discord require of their links. */
export function LegalPage({ doc }: { doc: keyof typeof SECTIONS }) {
  const { t, locale } = useI18n();
  const title = t(`legal__${doc}_title`);
  const updated = new Date(UPDATED).toLocaleDateString(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "long" });

  useEffect(() => {
    document.title = `${title} — Khun Phaen`;
  }, [title]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-6 py-4">
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
            <AppLogo alt="" className="size-7" />
            <span>{t("legal__back")}</span>
          </Link>
          <div className="flex items-center gap-2">
            <LanguagePicker />
            <ThemeSwitch />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-8 px-6 py-10">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">{t("legal__updated", { date: updated })}</p>
          <p className="text-sm leading-7">{t(`legal__${doc}_intro`)}</p>
        </div>

        {SECTIONS[doc].map((id) => (
          <section key={id} className="space-y-2">
            <h2 className="text-lg font-semibold">{t(`legal__${id}_title`)}</h2>
            {t(`legal__${id}_body`)
              .split("\n")
              .map((paragraph) => (
                <p key={paragraph} className="text-sm leading-7">
                  {paragraph}
                </p>
              ))}
          </section>
        ))}

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">{t("legal__contact_title")}</h2>
          <p className="text-sm leading-7">{t("legal__contact_body")}</p>
          <a href={ISSUES_URL} target="_blank" rel="noreferrer" className="text-sm underline underline-offset-4">
            {t("legal__contact_link")}
          </a>
        </section>
      </main>
    </div>
  );
}
