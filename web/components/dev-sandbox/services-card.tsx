"use client";

import { Loader2, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  SANDBOX_SERVICES,
  SERVICE_USER,
  sandbox,
  servicePort,
  startService,
  stopService,
  type SandboxService,
  type ServicePhase,
} from "@/lib/dev-sandbox/sandbox";
import { useI18n } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { CopyRow } from "./copy-row";
import { ServiceLogo } from "./service-logo";

const PHASE_DOT: Record<ServicePhase, string> = {
  stopped: "bg-muted-foreground",
  starting: "bg-warning",
  running: "bg-success",
  stopping: "bg-warning",
  error: "bg-destructive",
};

function connection(service: SandboxService, host: string, password: string) {
  const port = servicePort(service);
  switch (service) {
    case "redis":
      return { url: `redis://:${password}@${host}:${port}`, cli: `redis-cli -h ${host} -p ${port} -a ${password}` };
    case "postgres": {
      const url = `postgresql://postgres:${password}@${host}:${port}/postgres`;
      return { url, cli: `psql "${url}"` };
    }
    case "mongodb": {
      // FerretDB v1 only accepts PLAIN, which hands the password to Postgres; the tailnet encrypts it in transit.
      const url = `mongodb://postgres:${password}@${host}:${port}/ferretdb?authMechanism=PLAIN`;
      return { url, cli: `mongosh "${url}"` };
    }
    case "nats": {
      const url = `nats://${SERVICE_USER}:${password}@${host}:${port}`;
      return { url, cli: `nats -s "${url}" sub ">"` };
    }
    case "mqtt":
      return {
        url: `mqtt://${SERVICE_USER}:${password}@${host}:${port}`,
        cli: `mosquitto_sub -h ${host} -p ${port} -u ${SERVICE_USER} -P ${password} -t "#" -v`,
      };
    case "search": {
      const url = `http://${SERVICE_USER}:${password}@${host}:${port}`;
      return { url, cli: `curl "${url}/sql?mode=raw" --data-urlencode "query=SHOW TABLES"` };
    }
  }
}

const CLI_LABEL: Record<SandboxService, string> = {
  redis: "redis-cli",
  postgres: "psql",
  mongodb: "mongosh",
  nats: "nats",
  mqtt: "mosquitto_sub",
  search: "curl",
};

/** The user each service expects; Valkey only checks the password. */
const USER: Record<SandboxService, string | null> = {
  redis: null,
  postgres: "postgres",
  mongodb: "postgres",
  nats: SERVICE_USER,
  mqtt: SERVICE_USER,
  search: SERVICE_USER,
};

/** The product that actually runs, linked to its project, and what it stands in for. */
const PRODUCT: Record<SandboxService, { name: string; site: string; standsInFor?: string }> = {
  redis: { name: "Valkey", site: "https://valkey.io", standsInFor: "Redis" },
  postgres: { name: "PostgreSQL", site: "https://www.postgresql.org" },
  mongodb: { name: "FerretDB", site: "https://www.ferretdb.com", standsInFor: "MongoDB" },
  nats: { name: "NATS", site: "https://nats.io" },
  mqtt: { name: "Mosquitto", site: "https://mosquitto.org" },
  search: { name: "Manticore Search", site: "https://manticoresearch.com", standsInFor: "Elasticsearch" },
};

export function ServicesCard() {
  const { t } = useI18n();
  const { machine, services, tailscale, saved } = useStore(sandbox);
  const ready = machine === "on";
  const host = tailscale?.state === "running" ? tailscale.name || tailscale.address || "" : "";

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("devSandbox__services_title")}</CardTitle>
        <CardDescription>{ready ? t("devSandbox__services_description") : t("devSandbox__services_off")}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y rounded-lg border">
          {SANDBOX_SERVICES.map((service) => {
            const state = services[service];
            const busy = state.phase === "starting" || state.phase === "stopping";
            const running = state.phase === "running";
            const { url, cli } = connection(service, host, saved?.password ?? "");
            const product = PRODUCT[service];
            return (
              <li key={service} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <ServiceLogo service={service} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      <a
                        href={product.site}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {product.name}
                      </a>
                      <span className="font-mono text-xs text-muted-foreground">:{servicePort(service)}</span>
                      {product.standsInFor && (
                        <span className="text-xs text-muted-foreground">
                          {t("devSandbox__stands_in_for", { name: product.standsInFor })}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">{t(`devSandbox__service_${service}_hint`)}</p>
                  </div>
                  <span className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex" role="status">
                    {busy ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <span aria-hidden className={cn("size-2 rounded-full", PHASE_DOT[state.phase])} />
                    )}
                    {t(`devSandbox__phase_${state.phase}`)}
                  </span>
                  <Button
                    type="button"
                    variant={running ? "outline" : "default"}
                    size="sm"
                    className="w-24"
                    disabled={!ready || busy}
                    onClick={() => void (running ? stopService(service) : startService(service))}
                  >
                    {running ? <Square /> : <Play />}
                    {running ? t("devSandbox__stop") : t("devSandbox__start")}
                  </Button>
                </div>
                {state.phase === "error" && state.error && (
                  <p className="mt-2 ms-12 font-mono text-xs break-all text-destructive">{state.error}</p>
                )}
                {running && host && saved && (
                  <dl className="mt-3 ms-12 divide-y rounded-lg border px-4">
                    {USER[service] && <CopyRow label={t("devSandbox__field_user")} value={USER[service]} />}
                    <CopyRow label={t("devSandbox__field_url")} value={url} secret />
                    <CopyRow label={CLI_LABEL[service]} value={cli} secret />
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-xs text-muted-foreground">{t("devSandbox__credits")}</p>
      </CardContent>
    </Card>
  );
}
