"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

export function LegalFooter() {
  const { t } = useI18n();

  return (
    <footer className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
      <Link href="/privacy-policy/" className="transition-colors hover:text-foreground">
        {t("login__link_privacy")}
      </Link>
      <Link href="/terms-of-service/" className="transition-colors hover:text-foreground">
        {t("login__link_terms")}
      </Link>
      <a
        href="https://fakduai.com/"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 transition-colors hover:text-foreground"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://fakduai.com/favicon.ico"
          alt=""
          className="size-4 rounded-sm bg-muted object-contain p-0.5"
        />
        {t("login__powered_by")} Fakduai
      </a>
    </footer>
  );
}
