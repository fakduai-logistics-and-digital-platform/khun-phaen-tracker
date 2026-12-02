"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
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
import { api } from "@/lib/api/apis";
import { useI18n } from "@/lib/i18n";
import type { RetroBoard } from "@/lib/retro/types";

/** Host-only settings: rename and hand the host role to another member. */
export function RetroSettingsDialog({
  board,
  open,
  onOpenChange,
  onSave,
}: {
  board: RetroBoard;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (patch: Record<string, unknown>) => Promise<unknown>;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState(board.title);
  const [hostId, setHostId] = useState(board.host_id);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(board.title);
    setHostId(board.host_id);
    let cancelled = false;
    void api.retros
      .hosts()
      .then((res) => (res.ok ? res.json() : { data: [] }))
      .then((data) => {
        if (!cancelled) setPeople(data.data ?? []);
      })
      .catch(() => setPeople([]));
    return () => {
      cancelled = true;
    };
  }, [open, board.title, board.host_id]);

  const valid = title.trim().length > 0;
  const hostChoices = people.some((p) => p.id === board.host_id)
    ? people
    : [{ id: board.host_id, name: board.host_name }, ...people];

  async function save() {
    if (!valid || saving) return;
    const patch: Record<string, unknown> = {};
    if (title.trim() !== board.title) patch.title = title.trim();
    if (hostId !== board.host_id) patch.host_id = hostId;
    if (Object.keys(patch).length === 0) return onOpenChange(false);
    setSaving(true);
    const done = await onSave(patch);
    setSaving(false);
    if (done) onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("retro__settings_title")}</DialogTitle>
          <DialogDescription>{t("retro__settings_desc")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="retro-settings-title">{t("retro__field_title")}</Label>
            <Input id="retro-settings-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="retro-settings-host">{t("retro__field_host")}</Label>
            <Select value={hostId} onValueChange={setHostId}>
              <SelectTrigger id="retro-settings-host" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {hostChoices.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("retro__field_host_hint")}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("retro__cancel")}
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              {t("retro__save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
