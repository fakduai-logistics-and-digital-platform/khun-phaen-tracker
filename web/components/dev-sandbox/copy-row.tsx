"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

/** A label and a value in a <dl>, with a copy button; a secret value stays masked until shown. */
export function CopyRow({ label, value, secret = false }: { label: string; value: string; secret?: boolean }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(!secret);
  return (
    <div className="flex items-center gap-3 py-2">
      <dt className="w-24 shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 truncate font-mono text-sm" title={shown ? value : undefined}>
        {shown ? value : "•".repeat(12)}
      </dd>
      {secret && (
        <Button type="button" variant="ghost" size="sm" onClick={() => setShown((v) => !v)}>
          {shown ? t("devSandbox__hide") : t("devSandbox__show")}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t("devSandbox__copy_label", { label })}
        title={t("devSandbox__copy_label", { label })}
        onClick={() =>
          void navigator.clipboard.writeText(value).then(() => toast.success(t("devSandbox__copied", { label })))
        }
      >
        <Copy size={14} />
      </Button>
    </div>
  );
}
