"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, HardDrive } from "lucide-react";
import { LanguagePicker } from "@/components/language-picker";
import { OfflineTaskForm } from "@/components/offline/offline-task-form";
import { OfflineTaskList, useOfflineTasks } from "@/components/offline/offline-task-list";
import { PaletteSwitch } from "@/components/palette-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/lib/auth/auth-provider";
import { withBase } from "@/lib/base-path";
import { useI18n } from "@/lib/i18n";

/** Guest mode: create tasks without an account when sign-in is unavailable. Everything stays in this browser. */
export default function OfflinePage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const tasks = useOfflineTasks();

  useEffect(() => {
    document.title = t("offline__meta_title");
  }, [t]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-4 sm:px-6">
        <header className="flex items-center justify-between py-2">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={withBase("/logo-dark.svg")} alt="" className="size-8 rounded-md" />
            <span className="font-semibold">{t("login__brand_name")}</span>
          </div>
          <div className="flex items-center gap-2">
            <PaletteSwitch />
            <ThemeSwitch />
            <LanguagePicker />
          </div>
        </header>

        <main className="space-y-6 pb-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold">{t("offline__title")}</h1>
              <p className="text-sm text-muted-foreground">{t("offline__subtitle")}</p>
            </div>
            <Button asChild variant="outline">
              <Link href={user ? "/dashboard" : "/login"}>
                <ArrowLeft />
                {user ? t("offline__back_dashboard") : t("offline__back_login")}
              </Link>
            </Button>
          </div>

          <Alert>
            <HardDrive />
            <AlertTitle>{t("offline__notice_title")}</AlertTitle>
            <AlertDescription>{t("offline__notice_body")}</AlertDescription>
          </Alert>

          <Card>
            <CardHeader>
              <CardTitle>{t("offline__new_task")}</CardTitle>
            </CardHeader>
            <CardContent>
              <OfflineTaskForm />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("offline__list_title", { count: tasks?.length ?? 0 })}</CardTitle>
              <CardDescription>{t("offline__list_hint")}</CardDescription>
            </CardHeader>
            <CardContent>{tasks && <OfflineTaskList tasks={tasks} />}</CardContent>
          </Card>
        </main>
      </div>
    </div>
  );
}
