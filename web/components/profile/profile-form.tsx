"use client";

import { AtSign, Fingerprint, Lock, Mail, Save, User as UserIcon } from "lucide-react";
import { DiscordIcon } from "@/components/brand/discord-icon";
import { POSITION_OPTIONS } from "@/components/profile/position-options";
import { SearchableSelect } from "@/components/shared/searchable-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";

export type ProfileFormValues = {
  firstName: string;
  lastName: string;
  nickname: string;
  position: string;
  discordId: string;
  password: string;
  confirmPassword: string;
};

type ProfileFormProps = {
  email: string;
  values: ProfileFormValues;
  loading: boolean;
  error: string;
  saveSuccess: boolean;
  onChange: <K extends keyof ProfileFormValues>(key: K, value: ProfileFormValues[K]) => void;
  onSubmit: () => void;
};

const LABEL = "mb-1.5 block text-xs font-bold uppercase tracking-wider text-muted-foreground";
const ICON =
  "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary";
const FIELD = "h-10 pl-10";

export function ProfileForm({ email, values, loading, error, saveSuccess, onChange, onSubmit }: ProfileFormProps) {
  const { t } = useI18n();

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="space-y-6 p-6"
      >
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive"
          >
            {error}
          </div>
        )}
        {saveSuccess && (
          <div
            role="status"
            className="rounded-xl border border-success/30 bg-success/10 p-3 text-sm font-medium text-success"
          >
            {t("profileModal__save_success")}
          </div>
        )}

        <div>
          <Label htmlFor="email" className={`${LABEL} flex items-center gap-1.5`}>
            <Mail size={12} />
            {t("profileModal__email_readonly")}
          </Label>
          <div className="relative">
            <Input id="email" type="email" value={email} disabled className="h-10 pr-10" />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              <Lock size={14} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="firstName" className={LABEL}>
              {t("users__form_first_name")}
            </Label>
            <div className="group relative">
              <div className={ICON}>
                <UserIcon size={16} />
              </div>
              <Input
                id="firstName"
                value={values.firstName}
                onChange={(e) => onChange("firstName", e.target.value)}
                placeholder={t("profileModal__first_name_placeholder")}
                className={FIELD}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="lastName" className={LABEL}>
              {t("users__form_last_name")}
            </Label>
            <div className="group relative">
              <div className={ICON}>
                <UserIcon size={16} />
              </div>
              <Input
                id="lastName"
                value={values.lastName}
                onChange={(e) => onChange("lastName", e.target.value)}
                placeholder={t("profileModal__last_name_placeholder")}
                className={FIELD}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="nickname" className={LABEL}>
              {t("users__form_nickname")}
            </Label>
            <div className="group relative">
              <div className={ICON}>
                <AtSign size={16} />
              </div>
              <Input
                id="nickname"
                value={values.nickname}
                onChange={(e) => onChange("nickname", e.target.value)}
                placeholder={t("profileModal__nickname_placeholder")}
                className={FIELD}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="position" className={LABEL}>
              {t("users__form_position")}
            </Label>
            <div className="group relative">
              <div className={`${ICON} z-10`}>
                <Fingerprint size={16} />
              </div>
              <SearchableSelect
                id="position"
                value={values.position}
                onValueChange={(value) => onChange("position", String(value ?? ""))}
                options={POSITION_OPTIONS}
                placeholder={t("profileModal__position_placeholder")}
                showSearch={false}
                customClass="pl-10"
              />
            </div>
          </div>
        </div>

        <div>
          <Label htmlFor="discordId" className={LABEL}>
            {t("users__form_discord_id")}
          </Label>
          <div className="group relative">
            <div className={ICON}>
              <DiscordIcon />
            </div>
            <Input
              id="discordId"
              value={values.discordId}
              onChange={(e) => onChange("discordId", e.target.value)}
              placeholder={t("profileModal__discord_id_placeholder")}
              className={FIELD}
            />
          </div>
        </div>

        <hr className="border-border" />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="password" className={LABEL}>
              {t("profileModal__new_password")}
            </Label>
            <div className="group relative">
              <div className={ICON}>
                <Lock size={16} />
              </div>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={values.password}
                onChange={(e) => onChange("password", e.target.value)}
                placeholder="••••••••"
                className={FIELD}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="confirmPassword" className={LABEL}>
              {t("profileModal__confirm_password")}
            </Label>
            <div className="group relative">
              <div className={ICON}>
                <Lock size={16} />
              </div>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={values.confirmPassword}
                onChange={(e) => onChange("confirmPassword", e.target.value)}
                placeholder="••••••••"
                className={FIELD}
              />
            </div>
          </div>
        </div>

        <div className="pt-2">
          <Button type="submit" disabled={loading} className="h-11 w-full gap-2 font-bold">
            {loading ? (
              <span className="size-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <Save size={18} />
            )}
            {t("profileModal__btn_save")}
          </Button>
        </div>
      </form>
    </div>
  );
}
