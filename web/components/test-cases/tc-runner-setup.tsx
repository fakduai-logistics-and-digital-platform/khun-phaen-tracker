"use client";

import Link from "next/link";
import { Download, KeyRound, Bot } from "lucide-react";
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

const RELEASES = "https://github.com/fakduai-logistics-and-digital-platform/khun-phaen-tracker/releases/latest/download";

const DOWNLOADS = [
  { file: "kp-runner-macos-arm64.zip", label: "tc__setup_mac_arm" },
  { file: "kp-runner-macos-x64.zip", label: "tc__setup_mac_intel" },
  { file: "kp-runner-windows-x64.zip", label: "tc__setup_windows" },
] as const;

/** Download the runner and get a runner key: the one-time part of every runner guide. */
export function RunnerInstall() {
  const { t } = useI18n();
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <p>{t("tc__setup_download")}</p>
        <div className="flex flex-wrap gap-2">
          {DOWNLOADS.map(({ file, label }) => (
            <Button key={file} asChild size="sm" variant="outline">
              <a href={`${RELEASES}/${file}`} rel="noopener noreferrer">
                <Download />
                {t(label)}
              </a>
            </Button>
          ))}
        </div>
        <p className="text-muted-foreground">{t("tc__setup_mac_note")}</p>
        <CopyCommand command="xattr -d com.apple.quarantine ./kp-runner" />
        <p className="text-muted-foreground">{t("tc__setup_windows_note")}</p>
      </div>
      <div className="space-y-2">
        <p>{t("tc__setup_key")}</p>
        <Button asChild size="sm" variant="outline">
          <Link href="/profile#api-keys">
            <KeyRound />
            {t("tc__setup_key_link")}
          </Link>
        </Button>
      </div>
    </div>
  );
}

/** Toolbar entry point that explains automation end to end. */
export function TcRunnerGuide() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Bot />
        {t("tc__automation")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("tc__setup_title")}</DialogTitle>
            <DialogDescription>{t("tc__setup_desc")}</DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-4 pl-5 text-sm">
            <li>
              <RunnerInstall />
            </li>
            <li>{t("tc__setup_open")}</li>
            <li>{t("tc__setup_record")}</li>
            <li>{t("tc__setup_api")}</li>
            <li>{t("tc__setup_run")}</li>
          </ol>
        </DialogContent>
      </Dialog>
    </>
  );
}
