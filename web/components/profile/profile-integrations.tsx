"use client";

import { DiscordIntegration } from "@/components/profile/discord-integration";
import { WorkzyIntegration } from "@/components/profile/workzy-integration";
import { useI18n } from "@/lib/i18n";

/** Linked services. Each card hides itself until the server offers it, and the section with them. */
export function ProfileIntegrations({ discordId }: { discordId: string }) {
  const { t } = useI18n();
  return (
    <section className="hidden rounded-xl border bg-card p-6 shadow-sm has-[[data-slot=card]]:block sm:p-8">
      <h2 className="text-lg font-semibold">{t("profile__integrations_title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("profile__integrations_subtitle")}</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <WorkzyIntegration />
        <DiscordIntegration savedId={discordId} />
      </div>
    </section>
  );
}
