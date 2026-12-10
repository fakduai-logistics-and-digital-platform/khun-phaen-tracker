"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft, Hash, Info, Key, Lock, ShieldCheck, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import { AesPanel } from "./encoder/aes-panel";
import { HashPanel } from "./encoder/hash-panel";
import { JwtPanel } from "./encoder/jwt-panel";
import { ErrorBanner, Output } from "./encoder/shared";
import { SshPanel } from "./encoder/ssh-panel";
import { RichText } from "./rich-text";
import { ToolModal } from "./tool-modal";

const TABS = [
  { id: "base64", icon: Key },
  { id: "jwt", icon: ShieldCheck },
  { id: "hash", icon: Hash },
  { id: "aes", icon: Lock },
  { id: "ssh", icon: Terminal },
] as const;

type Tab = (typeof TABS)[number]["id"];
type Base64Mode = "encode" | "decode";

function processBase64(input: string, mode: Base64Mode) {
  if (!input.trim()) return { output: "", errorKey: "" };
  try {
    const output =
      mode === "encode" ? btoa(unescape(encodeURIComponent(input))) : decodeURIComponent(escape(atob(input.trim())));
    return { output, errorKey: "" };
  } catch {
    return {
      output: "",
      errorKey: mode === "encode" ? "encoderDecoder__error_encode" : "encoderDecoder__error_decode",
    };
  }
}

function HelpPanel({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4 rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-2 font-medium text-foreground">
          <Key className="size-4" />
          {t("encoderDecoder__tab_base64")}
        </p>
        <ul className="list-disc space-y-1 ps-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <li key={n}>
              <RichText text={t(`encoderDecoder__help_b64_${n}`)} />
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-2 font-medium text-foreground">
          <ShieldCheck className="size-4" />
          {t("encoderDecoder__tab_jwt")}
        </p>
        <ul className="list-disc space-y-1 ps-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <li key={n}>
              <RichText text={t(`encoderDecoder__help_jwt_${n}`)} />
            </li>
          ))}
        </ul>
      </div>
      <Button type="button" variant="outline" size="sm" className="self-end" onClick={onDismiss}>
        {t("encoderDecoder__got_it")}
      </Button>
    </div>
  );
}

export function EncoderDecoder({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<Tab>("base64");
  const [showHelp, setShowHelp] = useState(false);
  const [base64Input, setBase64Input] = useState("");
  const [base64Mode, setBase64Mode] = useState<Base64Mode>("encode");

  const base64 = useMemo(() => processBase64(base64Input, base64Mode), [base64Input, base64Mode]);

  function swapBase64() {
    setBase64Input(base64.output);
    setBase64Mode((m) => (m === "encode" ? "decode" : "encode"));
  }

  return (
    <ToolModal
      onClose={onClose}
      title={t("encoderDecoder__title")}
      subtitle={t("encoderDecoder__subtitle")}
      icon={Key}
      bodyClassName="gap-4"
      onEscapeKeyDown={(e) => {
        if (showHelp) {
          e.preventDefault();
          setShowHelp(false);
        }
      }}
      headerActions={
        <Button
          type="button"
          variant={showHelp ? "secondary" : "ghost"}
          size="icon"
          aria-label={t("encoderDecoder__how_to_use")}
          aria-expanded={showHelp}
          onClick={() => setShowHelp((v) => !v)}
        >
          <Info />
        </Button>
      }
      footer={
        <div className="flex w-full items-center justify-between gap-4 text-sm text-muted-foreground">
          <Badge variant="secondary">{t(`encoderDecoder__footer_${activeTab}`)}</Badge>
          <span>{t(`encoderDecoder__footer_${activeTab}_hint`)}</span>
        </div>
      }
    >
      {showHelp && <HelpPanel onDismiss={() => setShowHelp(false)} />}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as Tab)} className="gap-4">
        <TabsList className="max-w-full justify-start overflow-x-auto">
          {TABS.map(({ id, icon: Icon }) => (
            <TabsTrigger key={id} value={id}>
              <Icon />
              {t(`encoderDecoder__tab_${id}`)}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="base64" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <Tabs value={base64Mode} onValueChange={(v) => setBase64Mode(v as Base64Mode)}>
              <TabsList>
                <TabsTrigger value="encode">{t("encoderDecoder__mode_encode")}</TabsTrigger>
                <TabsTrigger value="decode">{t("encoderDecoder__mode_decode")}</TabsTrigger>
              </TabsList>
            </Tabs>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("encoderDecoder__swap")}
              onClick={swapBase64}
            >
              <ArrowRightLeft />
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="base64-input">
              {base64Mode === "encode" ? t("encoderDecoder__label_plain") : t("encoderDecoder__label_base64")}
            </Label>
            <Textarea
              id="base64-input"
              value={base64Input}
              onChange={(e) => setBase64Input(e.target.value)}
              rows={4}
              spellCheck={false}
              className="font-mono text-sm"
              placeholder={
                base64Mode === "encode"
                  ? t("encoderDecoder__placeholder_encode")
                  : t("encoderDecoder__placeholder_decode")
              }
            />
          </div>

          {base64.errorKey && <ErrorBanner message={t(base64.errorKey)} />}

          <Output
            label={base64Mode === "encode" ? t("encoderDecoder__output_base64") : t("encoderDecoder__output_decoded")}
            value={base64.output}
          />
        </TabsContent>

        {/* forceMount keeps typed values and generated keys while switching tabs. */}
        {[
          { id: "jwt", panel: <JwtPanel /> },
          { id: "hash", panel: <HashPanel /> },
          { id: "aes", panel: <AesPanel /> },
          { id: "ssh", panel: <SshPanel /> },
        ].map(({ id, panel }) => (
          <TabsContent key={id} value={id} forceMount className="flex flex-col gap-4 data-[state=inactive]:hidden">
            {panel}
          </TabsContent>
        ))}
      </Tabs>
    </ToolModal>
  );
}
