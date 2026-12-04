"use client";

import { useEffect, useState } from "react";
import { Check, Ruler, TriangleAlert, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DENSITIES,
  LENGTH_UNITS,
  TARGET_RULES,
  formatNumber,
  fromLogical,
  judgeTarget,
  toLogical,
  type LengthUnit,
  type TargetVerdict,
} from "@/lib/design-tools/units";
import { useI18n } from "@/lib/i18n";
import { ToolModal } from "./tool-modal";

const STORAGE_KEY = "unit-converter";
const DEFAULTS = { width: "44", height: "44", unit: "px" as LengthUnit, rootPx: "16", fontScale: "1" };

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && LENGTH_UNITS.includes(saved.unit)) return { ...DEFAULTS, ...saved } as typeof DEFAULTS;
  } catch {
    /* A missing or corrupt entry falls back to the defaults. */
  }
  return DEFAULTS;
}

const positive = (value: string, fallback: number) => (Number(value) > 0 ? Number(value) : fallback);

function NumberField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-28 tabular-nums"
      />
    </div>
  );
}

function Verdict({ verdict }: { verdict: TargetVerdict }) {
  const { t } = useI18n();
  const Icon = verdict === "pass" ? Check : verdict === "minimum" ? TriangleAlert : X;
  const tone = verdict === "pass" ? "text-success" : verdict === "minimum" ? "text-warning" : "text-destructive";
  return (
    <Badge variant="outline" className={tone}>
      <Icon />
      {t(`unitConverter__verdict_${verdict}`)}
    </Badge>
  );
}

export function UnitConverter({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [form, setForm] = useState(DEFAULTS);

  useEffect(() => setForm(readSaved()), []);

  function change(patch: Partial<typeof DEFAULTS>) {
    const next = { ...form, ...patch };
    setForm(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* Remembering the last values is a convenience only. */
    }
  }

  const settings = { rootPx: positive(form.rootPx, 16), fontScale: positive(form.fontScale, 1) };
  const width = toLogical(Math.max(0, Number(form.width) || 0), form.unit, settings);
  const height = toLogical(Math.max(0, Number(form.height) || 0), form.unit, settings);
  const size = (w: number, h: number) => `${formatNumber(w)} × ${formatNumber(h)}`;

  return (
    <ToolModal onClose={onClose} title={t("unitConverter__title")} subtitle={t("unitConverter__subtitle")} icon={Ruler}>
      <div className="space-y-6 pb-2">
        <div className="flex flex-wrap items-end gap-4">
          <NumberField id="unit-width" label={t("unitConverter__width")} value={form.width} onChange={(v) => change({ width: v })} />
          <NumberField id="unit-height" label={t("unitConverter__height")} value={form.height} onChange={(v) => change({ height: v })} />
          <div className="space-y-2">
            <Label htmlFor="unit-unit">{t("unitConverter__unit")}</Label>
            <Select value={form.unit} onValueChange={(v) => change({ unit: v as LengthUnit })}>
              <SelectTrigger id="unit-unit" className="w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LENGTH_UNITS.map((u) => (
                  <SelectItem key={u} value={u}>
                    {u}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <NumberField id="unit-root" label={t("unitConverter__root")} value={form.rootPx} onChange={(v) => change({ rootPx: v })} />
          <NumberField
            id="unit-font-scale"
            label={t("unitConverter__font_scale")}
            value={form.fontScale}
            onChange={(v) => change({ fontScale: v })}
          />
        </div>

        <section className="space-y-3">
          <h3 className="text-sm font-medium">{t("unitConverter__converted")}</h3>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {LENGTH_UNITS.map((u) => (
              <div key={u} className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">{u}</dt>
                <dd className="font-mono text-sm tabular-nums">
                  {size(fromLogical(width, u, settings), fromLogical(height, u, settings))}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-medium">{t("unitConverter__physical")}</h3>
          <div className="grid gap-3 md:grid-cols-3">
            {DENSITIES.map(({ platform, scales }) => (
              <div key={platform} className="rounded-lg border p-3">
                <h4 className="mb-2 text-sm font-medium">{platform}</h4>
                <dl className="space-y-1 text-sm">
                  {scales.map(([label, scale]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="font-mono tabular-nums">{size(width * scale, height * scale)} px</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-medium">{t("unitConverter__targets")}</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("unitConverter__guideline")}</TableHead>
                <TableHead>{t("unitConverter__recommended")}</TableHead>
                <TableHead>{t("unitConverter__minimum")}</TableHead>
                <TableHead>{t("unitConverter__result")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {TARGET_RULES.map((rule) => (
                <TableRow key={rule.id}>
                  <TableCell>
                    <a href={rule.source} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                      {rule.name}
                    </a>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {rule.recommended} {rule.unit}
                  </TableCell>
                  <TableCell className="tabular-nums">{rule.minimum ? `${rule.minimum} ${rule.unit}` : "–"}</TableCell>
                  <TableCell>
                    <Verdict verdict={judgeTarget(width, height, rule)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-xs text-muted-foreground">{t("unitConverter__note")}</p>
        </section>
      </div>
    </ToolModal>
  );
}
