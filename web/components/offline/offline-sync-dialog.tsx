"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api/apis";
import { useI18n } from "@/lib/i18n";
import { syncOfflineTasks, type OfflineTask, type SyncResult } from "@/lib/offline/offline-tasks";
import type { Workspace } from "@/lib/workspace";

const NEW_WORKSPACE = "__new__";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: OfflineTask[];
  workspaces: Workspace[];
  /** Called after a sync attempt; `workspace` is set when one was created for it. */
  onSynced: (result: SyncResult, workspace?: Workspace) => void;
};

export function OfflineSyncDialog({ open, onOpenChange, tasks, workspaces, onSynced }: Props) {
  const { t } = useI18n();
  const [target, setTarget] = useState(NEW_WORKSPACE);
  const [name, setName] = useState("");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");

  const selected = tasks.filter((task) => !excluded.has(task.id));
  const allSelected = selected.length === tasks.length;

  function toggle(id: string, checked: boolean) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (checked) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function sync() {
    setSyncing(true);
    setError("");
    try {
      let workspaceId = target;
      let created: Workspace | undefined;
      if (target === NEW_WORKSPACE) {
        const res = await api.workspaces.create(name.trim() || t("offline__default_workspace_name"));
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.workspace) {
          setError(data.error || t("offline__sync_workspace_error"));
          return;
        }
        created = data.workspace as Workspace;
        workspaceId = created.id;
      }
      const result = await syncOfflineTasks(workspaceId, selected);
      onSynced(result, created);
      if (result.failed === 0) {
        onOpenChange(false);
        setExcluded(new Set());
      } else {
        setError(t("offline__sync_partial", { created: result.created, failed: result.failed, error: result.error ?? "" }));
        if (created) setTarget(created.id);
      }
    } catch {
      setError(t("offline__sync_network_error"));
    } finally {
      setSyncing(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !syncing && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("offline__sync_title")}</DialogTitle>
          <DialogDescription>{t("offline__sync_desc")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="offline-sync-target">{t("offline__sync_target")}</Label>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger id="offline-sync-target" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW_WORKSPACE}>{t("offline__sync_new_workspace")}</SelectItem>
                {workspaces.map((ws) => (
                  <SelectItem key={ws.id} value={ws.id}>
                    {ws.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {target === NEW_WORKSPACE && (
            <div className="space-y-2">
              <Label htmlFor="offline-sync-name">{t("offline__sync_workspace_name")}</Label>
              <Input
                id="offline-sync-name"
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("offline__default_workspace_name")}
              />
            </div>
          )}

          <fieldset className="space-y-2">
            <div className="flex items-center justify-between">
              <legend className="text-sm font-medium">
                {t("offline__sync_tasks", { selected: selected.length, total: tasks.length })}
              </legend>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setExcluded(allSelected ? new Set(tasks.map((task) => task.id)) : new Set())}
              >
                {allSelected ? t("offline__select_none") : t("offline__select_all")}
              </Button>
            </div>
            <ul className="max-h-60 divide-y overflow-y-auto rounded-md border">
              {tasks.map((task) => (
                <li key={task.id} className="flex items-center gap-3 px-3 py-2">
                  <Checkbox
                    id={`offline-sync-${task.id}`}
                    checked={!excluded.has(task.id)}
                    onCheckedChange={(checked) => toggle(task.id, checked === true)}
                  />
                  <Label htmlFor={`offline-sync-${task.id}`} className="min-w-0 flex-1 truncate font-normal">
                    {task.title}
                  </Label>
                </li>
              ))}
            </ul>
          </fieldset>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={syncing} onClick={() => onOpenChange(false)}>
            {t("offline__cancel")}
          </Button>
          <Button type="button" disabled={syncing || selected.length === 0} onClick={() => void sync()}>
            {syncing && <Spinner data-icon="inline-start" />}
            {t("offline__sync_submit", { count: selected.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
