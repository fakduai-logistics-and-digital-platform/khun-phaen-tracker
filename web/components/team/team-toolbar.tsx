"use client";

import { ArrowUpDown, LayoutGrid, List, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CREATED_RANGES, type ActiveStatus, type CreatedRange } from "@/lib/team/use-team-activity";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Workspace } from "@/lib/workspace";

export type StatusFilter = "doing" | "testing" | "upcoming" | "all";
export type GroupBy = "person" | "workspace";
export type LayoutMode = "grid" | "list";

export const ALL_WORKSPACES = "all";

export const SORT_KEYS = ["tasks_desc", "tasks_asc", "completed_desc", "completed_asc", "name_asc", "name_desc"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const STATUS_FILTERS: { value: StatusFilter; key: string; statuses: ActiveStatus[] }[] = [
  { value: "doing", key: "team__filter_doing", statuses: ["in-progress"] },
  { value: "testing", key: "team__filter_testing", statuses: ["in-test"] },
  { value: "upcoming", key: "team__filter_upcoming", statuses: ["todo", "pending"] },
  { value: "all", key: "team__filter_all", statuses: ["in-progress", "in-test", "todo", "pending"] },
];

export function TeamToolbar({
  groupBy,
  statusFilter,
  workspaceFilter,
  query,
  createdRange,
  sortBy,
  layout,
  workspaces,
  onGroupByChange,
  onStatusFilterChange,
  onWorkspaceFilterChange,
  onQueryChange,
  onCreatedRangeChange,
  onSortChange,
  onLayoutChange,
}: {
  groupBy: GroupBy;
  statusFilter: StatusFilter;
  workspaceFilter: string;
  query: string;
  createdRange: CreatedRange;
  sortBy: SortKey;
  layout: LayoutMode;
  workspaces: Workspace[];
  onGroupByChange: (value: GroupBy) => void;
  onStatusFilterChange: (value: StatusFilter) => void;
  onWorkspaceFilterChange: (value: string) => void;
  onQueryChange: (value: string) => void;
  onCreatedRangeChange: (value: CreatedRange) => void;
  onSortChange: (value: SortKey) => void;
  onLayoutChange: (value: LayoutMode) => void;
}) {
  const { t } = useI18n();
  const searchLabel = groupBy === "person" ? t("team__search_people") : t("team__search_workspaces");
  const layouts = [
    { mode: "grid" as const, icon: LayoutGrid, label: t("dashboard__view_grid") },
    { mode: "list" as const, icon: List, label: t("dashboard__view_list") },
  ];

  return (
    <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Tabs value={groupBy} onValueChange={(v) => onGroupByChange(v as GroupBy)}>
          <TabsList aria-label={t("team__group_by_aria")}>
            <TabsTrigger value="person">{t("team__group_people")}</TabsTrigger>
            <TabsTrigger value="workspace">{t("team__group_workspaces")}</TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs value={statusFilter} onValueChange={(v) => onStatusFilterChange(v as StatusFilter)}>
          <TabsList aria-label={t("team__filter_status_aria")}>
            {STATUS_FILTERS.map((f) => (
              <TabsTrigger key={f.value} value={f.value}>
                {t(f.key)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative sm:w-56">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={searchLabel}
            aria-label={searchLabel}
            className="pl-9"
          />
        </div>
        <Select value={workspaceFilter} onValueChange={onWorkspaceFilterChange}>
          <SelectTrigger className="sm:w-52" aria-label={t("team__filter_workspace_aria")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_WORKSPACES}>{t("team__all_workspaces")}</SelectItem>
            {workspaces.map((ws) => (
              <SelectItem key={ws.id} value={ws.id}>
                {ws.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={createdRange} onValueChange={(v) => onCreatedRangeChange(v as CreatedRange)}>
          <SelectTrigger className="sm:w-48" aria-label={t("team__range_aria")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CREATED_RANGES.map((range) => (
              <SelectItem key={range} value={range}>
                {t(`team__range_${range}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="w-fit gap-2" aria-label={t("team__sort_aria")}>
              <ArrowUpDown size={14} className="text-muted-foreground" />
              {t(`team__sort_${sortBy}`)}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuRadioGroup value={sortBy} onValueChange={(v) => onSortChange(v as SortKey)}>
              {SORT_KEYS.map((key) => (
                <DropdownMenuRadioItem key={key} value={key}>
                  {t(`team__sort_${key}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="flex w-fit overflow-hidden rounded-lg border" role="group">
          {layouts.map(({ mode, icon: Icon, label }) => (
            <button
              key={mode}
              type="button"
              onClick={() => onLayoutChange(mode)}
              title={label}
              aria-label={label}
              aria-pressed={layout === mode}
              className={cn(
                "p-2 transition-colors",
                mode === "list" && "border-l",
                layout === mode ? "bg-primary/10 text-primary" : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
