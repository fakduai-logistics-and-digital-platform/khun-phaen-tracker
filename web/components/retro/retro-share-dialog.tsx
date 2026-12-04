"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PAGES_SITE_URL, withBase } from "@/lib/base-path";
import { inDiscord } from "@/lib/discord/activity";
import { retroBoardPath } from "@/lib/routes";
import { useI18n } from "@/lib/i18n";

/** Link and QR code to this board, using guest access when the host allows it. */
export function RetroShareDialog({
  retroId,
  shareKey,
  guestsAllowed,
  open,
  onOpenChange,
}: {
  retroId: string;
  shareKey: string;
  guestsAllowed: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const path = guestsAllowed ? retroBoardPath(retroId, shareKey, "guest") : retroBoardPath(retroId);
  const url =
    typeof window === "undefined"
      ? ""
      : inDiscord
        ? new URL(path.slice(1), PAGES_SITE_URL).href
        : new URL(withBase(path), window.location.origin).href;

  useEffect(() => {
    if (!open || !url) return;
    let cancelled = false;
    QRCode.toDataURL(url, { width: 200, margin: 1 })
      .then((data) => {
        if (!cancelled) setQr(data);
      })
      .catch(() => setQr(""));
    return () => {
      cancelled = true;
    };
  }, [open, url]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* Clipboard access can be denied; the URL stays selectable in the field. */
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("retro__share_title")}</DialogTitle>
          <DialogDescription>
            {guestsAllowed ? t("retro__share_desc") : t("retro__share_desc_members")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input readOnly value={url} aria-label={t("retro__share_url")} onFocus={(e) => e.currentTarget.select()} />
          <Button onClick={() => void copy()} className="shrink-0 gap-2">
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? t("retro__copied") : t("retro__copy_url")}
          </Button>
        </div>
        {qr && (
          <div className="flex flex-col items-center gap-2">
            <p className="text-sm text-muted-foreground">{t("retro__share_qr")}</p>
            <img src={qr} alt={t("retro__share_qr_alt")} className="size-48 rounded-md border bg-white p-2" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
