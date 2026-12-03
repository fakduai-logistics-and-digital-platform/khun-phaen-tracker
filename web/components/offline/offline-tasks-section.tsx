"use client";

import { useState } from "react";
import Link from "next/link";
import { CloudUpload, HardDrive, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { deleteOfflineTasks, type SyncResult } from "@/lib/offline/offline-tasks";
import type { Workspace } from "@/lib/workspace";
import { OfflineSyncDialog } from "./offline-sync-dialog";
import { useOfflineTasks } from "./offline-task-list";

const PREVIEW = 5;

/** Tasks created in guest mode in this browser, shown after sign-in so they can be synced or discarded. */
export function OfflineTasksSection({
  workspaces,
  onSynced,
}: {
  workspaces: Workspace[];
  onSynced: (result: SyncResult, workspace?: Workspace) => void;
}) {
  const { t } = useI18n();
  const tasks = useOfflineTasks();
  const [syncOpen, setSyncOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  if (!tasks || tasks.length === 0) return null;

  return (
    <section aria-labelledby="offline-section-title">
      <Card className="border-dashed">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <CardTitle id="offline-section-title" className="flex items-center gap-2">
              <HardDrive className="size-4 text-muted-foreground" aria-hidden />
              {t("offline__section_title", { count: tasks.length })}
            </CardTitle>
            <CardDescription>{t("offline__section_desc")}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2 sm:shrink-0">
            <Button type="button" size="sm" onClick={() => setSyncOpen(true)}>
              <CloudUpload />
              {t("offline__sync_button")}
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/offline">
                <Pencil />
                {t("offline__edit_button")}
              </Link>
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDiscard(true)}>
              <Trash2 />
              {t("offline__discard_button")}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="space-y-1 text-sm">
            {tasks.slice(0, PREVIEW).map((task) => (
              <li key={task.id} className="flex items-center justify-between gap-3">
                <span className="truncate">{task.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{task.date}</span>
              </li>
            ))}
          </ul>
          {tasks.length > PREVIEW && (
            <p className="mt-2 text-xs text-muted-foreground">
              {t("offline__section_more", { count: tasks.length - PREVIEW })}
            </p>
          )}
        </CardContent>
      </Card>

      <OfflineSyncDialog
        open={syncOpen}
        onOpenChange={setSyncOpen}
        tasks={tasks}
        workspaces={workspaces}
        onSynced={onSynced}
      />

      <Dialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("offline__discard_title")}</DialogTitle>
            <DialogDescription>{t("offline__discard_desc", { count: tasks.length })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmDiscard(false)}>
              {t("offline__cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                void deleteOfflineTasks(tasks.map((task) => task.id));
                setConfirmDiscard(false);
              }}
            >
              {t("offline__discard_confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
