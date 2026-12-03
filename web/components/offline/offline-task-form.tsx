"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import {
  OFFLINE_PRIORITIES,
  OFFLINE_TASK_TYPES,
  addOfflineTask,
  todayString,
  type OfflineTask,
} from "@/lib/offline/offline-tasks";
import type { TaskType } from "@/lib/types";

export function OfflineTaskForm() {
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<OfflineTask["priority"]>("none");
  const [taskType, setTaskType] = useState<TaskType>("feature");
  const [date, setDate] = useState(todayString);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function addTask(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError("");
    try {
      await addOfflineTask({ title, priority, task_type: taskType, date: date || todayString(), notes });
      setTitle("");
      setNotes("");
    } catch {
      setError(t("offline__save_error"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={addTask} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="offline-title">{t("taskForm__task_title_label")}</Label>
        <Input
          id="offline-title"
          required
          maxLength={500}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("taskForm__task_title_placeholder")}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="offline-type">{t("taskForm__task_type_label")}</Label>
          <Select value={taskType} onValueChange={(v) => setTaskType(v as TaskType)}>
            <SelectTrigger id="offline-type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OFFLINE_TASK_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {t(`taskForm__task_type_${type}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="offline-priority">{t("taskForm__priority_label")}</Label>
          <Select value={priority} onValueChange={(v) => setPriority(v as OfflineTask["priority"])}>
            <SelectTrigger id="offline-priority" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OFFLINE_PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {t(`offline__priority_${p}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="offline-date">{t("taskForm__date_label")}</Label>
          <Input id="offline-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="offline-notes">{t("taskForm__notes_label")}</Label>
        <Textarea
          id="offline-notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t("taskForm__notes_placeholder")}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={saving || !title.trim()}>
        <Plus />
        {t("offline__add_task")}
      </Button>
    </form>
  );
}
