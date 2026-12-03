"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";
import {
  OFFLINE_STATUSES,
  deleteOfflineTasks,
  listOfflineTasks,
  onOfflineTasksChange,
  updateOfflineTask,
  type OfflineTask,
} from "@/lib/offline/offline-tasks";
import type { Task } from "@/lib/types";

/** Offline tasks in this browser, reloaded whenever they change; `null` while loading. */
export function useOfflineTasks() {
  const [tasks, setTasks] = useState<OfflineTask[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      listOfflineTasks()
        .then((list) => !cancelled && setTasks(list))
        .catch(() => !cancelled && setTasks([]));
    void load();
    const stop = onOfflineTasksChange(() => void load());
    return () => {
      cancelled = true;
      stop();
    };
  }, []);
  return tasks;
}

export function OfflineTaskList({ tasks }: { tasks: OfflineTask[] }) {
  const { t } = useI18n();
  if (tasks.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">{t("offline__empty")}</p>;
  }
  return (
    <ul className="divide-y rounded-lg border">
      {tasks.map((task) => (
        <li key={task.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-medium break-words">{task.title}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="outline">{t(`taskForm__task_type_${task.task_type}`)}</Badge>
              {task.priority !== "none" && <Badge variant="secondary">{t(`offline__priority_${task.priority}`)}</Badge>}
              <span className="tabular-nums">{task.date}</span>
            </div>
            {task.notes && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{task.notes}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={task.status}
              onValueChange={(v) => void updateOfflineTask(task.id, { status: v as Task["status"] })}
            >
              <SelectTrigger size="sm" className="w-36" aria-label={t("taskForm__status_label")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OFFLINE_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`taskForm__status_${s.replace("-", "_")}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("offline__delete_task", { title: task.title })}
              onClick={() => void deleteOfflineTasks([task.id])}
            >
              <Trash2 />
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
