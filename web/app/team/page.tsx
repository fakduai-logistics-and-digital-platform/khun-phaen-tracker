"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Users } from "lucide-react";
import { LanguagePicker } from "@/components/language-picker";
import { Search as HeaderSearch } from "@/components/search";
import { PaletteSwitch } from "@/components/palette-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { AuthenticatedLayout } from "@/components/layout/authenticated-layout";
import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { PaginationFooter } from "@/components/shared/pagination-footer";
import { TeamGroupCard } from "@/components/team/team-group-card";
import {
  ALL_WORKSPACES,
  STATUS_FILTERS,
  TeamToolbar,
  type GroupBy,
  type LayoutMode,
  type SortKey,
  type StatusFilter,
} from "@/components/team/team-toolbar";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import {
  type ActiveStatus,
  type TeamGroup,
  type CreatedRange,
  compareTasks,
  countCompleted,
  createdInRange,
  groupByPerson,
  groupByWorkspace,
  useTeamActivity,
} from "@/lib/team/use-team-activity";
import { cn } from "@/lib/utils";

function isUnassigned(group: TeamGroup) {
  return group.kind === "person" && !group.assignee;
}

function groupName(group: TeamGroup) {
  return group.kind === "workspace" ? group.workspace.name : (group.assignee?.name ?? "");
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export default function TeamActivityPage() {
  const { t, locale } = useI18n();
  const { workspaces, tasks, completed, truncated, currentSprints, failed, loading, error, refresh } = useTeamActivity();
  const [groupBy, setGroupBy] = useState<GroupBy>("person");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("doing");
  const [workspaceFilter, setWorkspaceFilter] = useState(ALL_WORKSPACES);
  const [query, setQuery] = useState("");
  const [createdRange, setCreatedRange] = useState<CreatedRange>("all");
  const [sortBy, setSortBy] = useState<SortKey>("tasks_desc");
  const [layout, setLayout] = useState<LayoutMode>("grid");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    document.title = t("team__meta_title");
  }, [t]);

  const scope = useMemo(() => {
    const inWorkspace = (task: { workspace: { id: string } }) =>
      workspaceFilter === ALL_WORKSPACES || task.workspace.id === workspaceFilter;
    const scopedTasks = tasks.filter(inWorkspace);
    const scopedCompleted = completed.filter(inWorkspace);
    const now = new Date();
    return {
      // Everyone seen in these workspaces, so people with nothing in the date range still get a card.
      people: [...scopedTasks, ...scopedCompleted].flatMap((task) => task.assignees),
      tasks: scopedTasks.filter((task) => createdInRange(task.createdAt, createdRange, now)),
      completed: scopedCompleted.filter((task) => createdInRange(task.createdAt, createdRange, now)),
    };
  }, [tasks, completed, workspaceFilter, createdRange]);
  const completedCounts = useMemo(() => countCompleted(scope.completed, groupBy), [scope.completed, groupBy]);

  const rows = useMemo(() => {
    const statuses = STATUS_FILTERS.find((f) => f.value === statusFilter)!.statuses;
    const inScope = scope.tasks;
    const groups =
      groupBy === "person"
        ? groupByPerson(inScope, scope.people)
        : groupByWorkspace(
            inScope,
            workspaces.filter((ws) => workspaceFilter === ALL_WORKSPACES || ws.id === workspaceFilter),
          );
    const q = query.trim().toLowerCase();
    return groups
      .filter((group) => {
        if (!q) return true;
        return !isUnassigned(group) && groupName(group).toLowerCase().includes(q);
      })
      .map((group) => ({ group, tasks: group.tasks.filter((task) => statuses.includes(task.status)).sort(compareTasks) }))
      .filter((row) => row.tasks.length > 0 || !isUnassigned(row.group))
      .sort((a, b) => {
        if (isUnassigned(a.group) !== isUnassigned(b.group)) return isUnassigned(a.group) ? 1 : -1;
        const done = (row: typeof a) => completedCounts.get(row.group.key)?.count ?? 0;
        const name = (row: typeof a) => groupName(row.group);
        // All of the group's work in scope: open tasks in every status plus completed ones.
        const total = (row: typeof a) => row.group.tasks.length + done(row);
        const byTasks = total(a) - total(b);
        const byDone = done(a) - done(b);
        const byName = name(a).localeCompare(name(b), locale);
        switch (sortBy) {
          case "tasks_asc":
            return byTasks || byDone || byName;
          case "completed_desc":
            return -byDone || -byTasks || byName;
          case "completed_asc":
            return byDone || byTasks || byName;
          case "name_asc":
            return byName;
          case "name_desc":
            return -byName;
          default:
            return -byTasks || -byDone || byName;
        }
      });
  }, [scope, completedCounts, workspaces, groupBy, statusFilter, workspaceFilter, query, sortBy, locale]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const count = (status: ActiveStatus) => scope.tasks.filter((task) => task.status === status).length;
  const busyPeople = groupByPerson(scope.tasks.filter((task) => task.status === "in-progress")).filter(
    (group) => group.kind === "person" && group.assignee,
  ).length;

  function resetPage<T>(set: (value: T) => void) {
    return (value: T) => {
      set(value);
      setPage(1);
    };
  }

  return (
    <AuthenticatedLayout>
      <Header>
        <HeaderSearch />
        <div className="ms-auto flex items-center gap-2">
          <LanguagePicker />
          <PaletteSwitch />
          <ThemeSwitch />
        </div>
      </Header>
      <Main id="content" className="space-y-6">
        <header className="rounded-xl border bg-card p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold">{t("team__title")}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{t("team__subtitle")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("team__scope_note")}</p>
            </div>
            <Button variant="outline" onClick={() => void refresh()} disabled={loading} className="gap-2 self-start">
              <RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} />
              {t("team__refresh")}
            </Button>
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-6 border-t pt-6 md:grid-cols-5">
            <Figure label={t("team__stats_workspaces")} value={workspaces.length} />
            <Figure label={t("team__stats_busy_people")} value={busyPeople} />
            <Figure label={t("team__stats_in_progress")} value={count("in-progress")} />
            <Figure label={t("team__stats_in_test")} value={count("in-test")} />
            <Figure label={t("team__stats_completed")} value={scope.completed.length} />
          </dl>
        </header>

        <TeamToolbar
          groupBy={groupBy}
          statusFilter={statusFilter}
          workspaceFilter={workspaceFilter}
          query={query}
          createdRange={createdRange}
          sortBy={sortBy}
          layout={layout}
          workspaces={workspaces}
          onGroupByChange={resetPage(setGroupBy)}
          onStatusFilterChange={resetPage(setStatusFilter)}
          onWorkspaceFilterChange={resetPage(setWorkspaceFilter)}
          onQueryChange={resetPage(setQuery)}
          onCreatedRangeChange={resetPage(setCreatedRange)}
          onSortChange={resetPage(setSortBy)}
          onLayoutChange={setLayout}
        />

        {truncated.length > 0 && !loading && (
          <div role="status" className="rounded-xl border p-3 text-sm text-muted-foreground">
            {t("team__truncated", { names: truncated.map((ws) => ws.name).join(", ") })}
          </div>
        )}

        {failed.length > 0 && !loading && (
          <div role="alert" className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm">
            {t("team__partial_error", { names: failed.map((ws) => ws.name).join(", ") })}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Loader2 className="mb-4 size-10 animate-spin" />
            <p>{t("team__loading")}</p>
          </div>
        ) : error ? (
          <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-destructive">
            {error}
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card px-4 py-16 text-center">
            <Users className="mx-auto mb-4 size-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {workspaces.length === 0 ? t("team__empty_no_workspaces") : t("team__empty")}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className={cn("grid grid-cols-1 gap-4", layout === "grid" && "@2xl/content:grid-cols-2")}>
              {pageRows.map(({ group, tasks: groupTasks }) => (
                <TeamGroupCard
                  key={`${group.kind}:${group.key}:${statusFilter}:${workspaceFilter}:${createdRange}`}
                  group={group}
                  tasks={groupTasks}
                  showStatus={statusFilter === "all" || statusFilter === "upcoming"}
                  wide={layout === "list"}
                  sprintName={group.kind === "workspace" ? currentSprints[group.workspace.id] : undefined}
                  completed={isUnassigned(group) ? undefined : completedCounts.get(group.key)}
                />
              ))}
            </div>
            <div className="rounded-xl border bg-card [&>div]:border-t-0">
              <PaginationFooter
                currentPage={currentPage}
                totalPages={totalPages}
                totalTasks={rows.length}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
              />
            </div>
          </div>
        )}
      </Main>
    </AuthenticatedLayout>
  );
}
