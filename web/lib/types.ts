export type { TaskType } from "./utils/branch-name";
export { TASK_TYPES } from "./utils/branch-name";
import type { TaskType } from "./utils/branch-name";

export interface Project {
  id?: string | number;
  name: string;
  short_name?: string;
  repo_url?: string;
  created_at?: string;
}

export interface Assignee {
  id?: string | number;
  name: string;
  color?: string; // สำหรับสีประจำตัว เช่น #FF5733
  avatar_url?: string;
  discord_id?: string;
  user_id?: string;
  email?: string;
  /** "manager" makes the linked user a co-manager of this workspace; only the owner or an admin sets it. */
  workspace_role?: "manager" | null;
  created_at?: string;
}

export interface AssigneeGroup {
  id?: string | number;
  name: string;
  assignee_ids: (string | number)[];
  created_at?: string;
}

export interface Sprint {
  id?: string | number;
  name: string;
  start_date: string;
  end_date: string;
  scope?: string;
  status: "active" | "completed" | "planned";
  created_at?: string;
  completed_at?: string; // วันที่จบ Sprint จริง
  archived_count?: number; // จำนวนงานที่ Archive เมื่อจบ Sprint
}

export interface ChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface Task {
  id?: string | number;
  workspace_id?: string;
  workspace_name?: string;
  workspace_short_name?: string;
  workspace_color?: string;
  workspace_icon?: string;
  title: string;
  task_number?: number;
  project?: string; // ชื่อโปรเจกต์
  duration_minutes: number;
  start_date?: string; // YYYY-MM-DD
  date: string; // YYYY-MM-DD
  status: "pending" | "todo" | "in-progress" | "in-test" | "tested" | "done";
  priority?: "urgent" | "high" | "medium" | "low" | "none";
  task_type?: TaskType;
  category: string;
  notes: string;
  assignee_ids?: (string | number)[]; // Array of assignee IDs (multiple assignees)
  assignees?: Assignee[]; // Array of assignee objects
  // Legacy fields for backward compatibility (will be removed later)
  assignee_id?: string | number | null;
  assignee?: Assignee | null;
  sprint_id?: string | number | null;
  is_archived?: boolean;
  created_at?: string;
  updated_at?: string;
  due_date?: string; // YYYY-MM-DD
  end_date?: string; // YYYY-MM-DD
  dependencies?: (string | number)[];
  checklist?: ChecklistItem[];
  links?: string[];
  testcase_id?: string; // ID of related test case
}

export interface CommentImage {
  id: string;
  filename: string;
  file_key: string;
  mime_type: string;
  size: number;
  uploaded_at: string;
  uploader_id: string;
}

export interface CommentReaction {
  emoji: string;
  user_id: string;
  reacted_at: string;
}

export interface TaskActivityChange {
  field: string;
  /** Readable value; "" when it was empty, null when the content is too large to list. */
  from: string | number | boolean | null;
  to: string | number | boolean | null;
}

export interface TaskActivityEntry {
  id?: string;
  task_id?: string;
  user_id?: string;
  user_name?: string;
  action: "create" | "update";
  changes: TaskActivityChange[];
  at?: string;
}

export interface TaskComment {
  id?: string;
  workspace_id?: string;
  task_id?: string;
  content: string;
  images: CommentImage[];
  reactions: CommentReaction[];
  created_by: string;
  created_by_name?: string;
  created_at?: string;
  updated_at?: string;
}

export type ViewMode = "list" | "calendar" | "kanban" | "table" | "sheet" | "gantt" | "workload" | "dependency";

export interface FilterOptions {
  startDate?: string;
  endDate?: string;
  dueStartDate?: string;
  dueEndDate?: string;
  startDateFilterMode?: "range" | "period";
  dueDateFilterMode?: "range" | "period";
  startDatePeriod?: "all" | "7d" | "1m" | "3m" | "1y";
  dueDatePeriod?: "all" | "7d" | "1m" | "3m" | "1y";
  dueDatePreset?: "all" | "no_dates" | "overdue" | "next_day" | "next_week" | "next_month";
  status?: Task["status"] | "all" | "archived" | "active" | "today";
  category?: string | "all";
  project?: string | "all";
  priority?: Task["priority"] | "all";
  assignee_id?: string | number | "all" | null;
  sprint_id?: string | number | "all" | null;
  includeArchived?: boolean;
  search?: string;
  updatedAtStart?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedResponse<T> {
  success: boolean;
  tasks: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface PaginatedCommentResponse {
  success: boolean;
  comments: TaskComment[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface PaginatedCommentImageResponse {
  success: boolean;
  images: CommentImage[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export const CATEGORIES = ["งานหลัก", "งานรอง", "ประชุม", "เรียนรู้", "อื่นๆ"] as const;

export interface CommandPaletteItem {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  category: "command" | "task" | "project" | "assignee" | "sprint" | "search";
  icon?: any;
  run: () => void | Promise<void>;
  project?: string;
  status?: string;
}
export interface ChecklistTemplate {
  id: string; // UUID
  workspace_id: string;
  name: string;
  items: string[];
  created_at?: string;
  updated_at?: string;
}

export interface ChecklistTemplateResponse {
  success: boolean;
  templates: ChecklistTemplate[];
}

export interface StorageObjectItem {
  key: string;
  size_bytes: number;
  last_modified?: string | null;
  etag?: string | null;
}

export type StorageProvider = "env" | "s3";

export interface StorageConfig {
  provider: StorageProvider;
  bucket?: string;
  region?: string;
  endpoint?: string;
  access_key?: string;
  secret_key?: string;
  updated_at?: string;
}

export interface AiConfig {
  embeddings_url?: string;
  embeddings_api_key?: string;
  embeddings_model?: string;
  llm_url?: string;
  llm_api_key?: string;
  llm_model?: string;
  tts_url?: string;
  tts_api_key?: string;
  tts_model?: string;
  updated_at?: string;
}
