"use client";

import { useMemo } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { type CompletedTask, type TeamGroup, type TeamTask, compareTasks } from "@/lib/team/use-team-activity";
import { TaskRow, useRelativeTime } from "./team-task-row";

/** Every task of one person or workspace, open ones first, each opening its own page in a new tab. */
export function TeamTasksDialog({
  open,
  onOpenChange,
  title,
  group,
  completedTasks,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  group: TeamGroup;
  completedTasks: CompletedTask[];
}) {
  const { t } = useI18n();
  const relative = useRelativeTime();
  const rows = useMemo(() => {
    const finished = [...completedTasks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return [...[...group.tasks].sort(compareTasks), ...finished] as (TeamTask | CompletedTask)[];
  }, [group.tasks, completedTasks]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>{t("team__all_tasks_title", { name: title })}</DialogTitle>
          <DialogDescription>
            {t("team__all_tasks_summary", { open: group.tasks.length, done: completedTasks.length })}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          {rows.length === 0 ? (
            <p className="px-2 py-2 text-sm text-muted-foreground">{t("team__no_open_tasks")}</p>
          ) : (
            <ul className="flex flex-col @container">
              {rows.map((task) => (
                <TaskRow
                  key={`${task.workspace.id}:${task.id}`}
                  task={task}
                  groupKind={group.kind}
                  showStatus
                  relative={relative}
                  newTab
                />
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
