"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, CircleDotDashed, Siren, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api/apis";
import { useI18n } from "@/lib/i18n";
import { taskPath } from "@/lib/routes";
import { cn } from "@/lib/utils";

interface AgendaTask {
  id: string;
  title: string;
  status: string;
  due_date?: string;
  task_number?: number;
  workspace_id: string;
  workspace_name?: string;
  workspace_short_name?: string;
}

interface Agenda {
  overdue: AgendaTask[];
  dueSoon: AgendaTask[];
  inProgress: AgendaTask[];
}

const PER_GROUP = 5;
const FETCH_LIMIT = "50";

async function fetchTasks(params: Record<string, string>): Promise<AgendaTask[]> {
  const res = await api.my.tasks.list({ limit: FETCH_LIMIT, ...params });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load tasks");
  return (data.tasks ?? []) as AgendaTask[];
}

const byDueDate = (a: AgendaTask, b: AgendaTask) => (a.due_date ?? "").localeCompare(b.due_date ?? "");

function AgendaGroup({
  icon: Icon,
  title,
  tasks,
  tone,
  locale,
}: {
  icon: LucideIcon;
  title: string;
  tasks: AgendaTask[];
  tone?: string;
  locale: string;
}) {
  const { t } = useI18n();
  const hidden = tasks.length - PER_GROUP;

  return (
    <Card className="gap-3 py-4 shadow-none">
      <CardHeader className="flex items-center gap-2 px-4">
        <Icon className={cn("size-4 text-muted-foreground", tone)} aria-hidden />
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Badge variant="secondary" className="ml-auto tabular-nums">
          {tasks.length}
        </Badge>
      </CardHeader>
      <CardContent className="px-2">
        {tasks.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">{t("dashboard__agenda_empty")}</p>
        ) : (
          <ul className="flex flex-col">
            {tasks.slice(0, PER_GROUP).map((task) => (
              <li key={task.id}>
                <Link
                  href={taskPath(task.workspace_id, task.id)}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent focus-visible:bg-accent"
                >
                  <span className="min-w-0 flex-1 truncate">{task.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {task.due_date
                      ? new Date(`${task.due_date}T00:00:00`).toLocaleDateString(locale, {
                          day: "numeric",
                          month: "short",
                        })
                      : (task.workspace_short_name ?? task.workspace_name)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {hidden > 0 && (
          <p className="px-2 pt-1 text-xs text-muted-foreground">{t("dashboard__agenda_more", { count: hidden })}</p>
        )}
      </CardContent>
    </Card>
  );
}

/** Overdue, due-this-week and in-progress tasks assigned to the user, across every workspace. */
export function DashboardAgenda() {
  const { t, locale } = useI18n();
  const [agenda, setAgenda] = useState<Agenda | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchTasks({ due_preset: "overdue" }),
      fetchTasks({ due_preset: "next_week" }),
      fetchTasks({ status: "in-progress" }),
    ])
      .then(([overdue, week, inProgress]) => {
        if (cancelled) return;
        setAgenda({
          overdue: overdue.sort(byDueDate),
          dueSoon: week.filter((task) => task.status !== "done").sort(byDueDate),
          inProgress,
        });
      })
      .catch(() => {
        /* The summary is a convenience; the workspace list below still works without it. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!agenda || (!agenda.overdue.length && !agenda.dueSoon.length && !agenda.inProgress.length)) return null;

  return (
    <section aria-label={t("dashboard__agenda_title")} className="grid gap-4 md:grid-cols-3">
      <AgendaGroup
        icon={Siren}
        title={t("dashboard__agenda_overdue")}
        tasks={agenda.overdue}
        tone={agenda.overdue.length ? "text-destructive" : undefined}
        locale={locale}
      />
      <AgendaGroup icon={CalendarClock} title={t("dashboard__agenda_due_week")} tasks={agenda.dueSoon} locale={locale} />
      <AgendaGroup
        icon={CircleDotDashed}
        title={t("dashboard__agenda_in_progress")}
        tasks={agenda.inProgress}
        locale={locale}
      />
    </section>
  );
}
