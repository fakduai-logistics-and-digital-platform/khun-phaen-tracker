"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";

export function JwtSecretField({
  secret,
  isBase64,
  onSecretChange,
  onBase64Change,
}: {
  secret: string;
  isBase64: boolean;
  onSecretChange: (value: string) => void;
  onBase64Change: (value: boolean) => void;
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="jwt-secret">{t("encoderDecoder__jwt_secret")}</Label>
      <div className="flex gap-2">
        <Input
          id="jwt-secret"
          type={visible ? "text" : "password"}
          value={secret}
          onChange={(e) => onSecretChange(e.target.value)}
          placeholder={t("encoderDecoder__jwt_secret_placeholder")}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t("encoderDecoder__toggle_secret")}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </Button>
      </div>
      <Label className="font-normal text-muted-foreground">
        <Checkbox checked={isBase64} onCheckedChange={(v) => onBase64Change(v === true)} />
        {t("encoderDecoder__jwt_secret_base64")}
      </Label>
    </div>
  );
}
