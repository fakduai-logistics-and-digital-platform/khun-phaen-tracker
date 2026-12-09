"use client";

import { Terminal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { CopyCommand } from "./tc-automation-section";
import { RunnerInstall } from "./tc-runner-setup";

export function TcRunnerDialog({ runId }: { runId: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Terminal />
        {t("tc__runner_run_local")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("tc__runner_dialog_title")}</DialogTitle>
            <DialogDescription>{t("tc__runner_dialog_desc")}</DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-3 pl-5 text-sm">
            <li>
              <RunnerInstall />
            </li>
            <li className="space-y-2">
              <p>{t("tc__runner_step_run")}</p>
              <CopyCommand command={`kp-runner run --run ${runId}`} />
            </li>
            <li>{t("tc__runner_step_results")}</li>
          </ol>
        </DialogContent>
      </Dialog>
    </>
  );
}
