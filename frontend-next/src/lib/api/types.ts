/**
 * Types mirror the FastAPI payloads documented in docs/api_reference.md.
 * They are hand-written because there is no generated client yet; any backend
 * contract change must update this file in the same commit.
 */

export type Role = "admin" | "analyst" | "company_submitter" | "viewer";

export interface User {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  company_id: string | null;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
}

export interface Company {
  id: string;
  identifier: string;
  name: string;
  industry: string;
  description: string | null;
  website: string | null;
  status: "active" | "inactive";
}

export interface CompanyInput {
  identifier: string;
  name: string;
  industry: string;
  description?: string | null;
  website?: string | null;
}

export type MetricKey =
  | "revenue"
  | "expenses"
  | "customer_count"
  | "new_customers"
  | "employee_count"
  | "cash_balance";

export type MetricDataType = "decimal" | "integer";

export interface TemplateMetric {
  metric_key: MetricKey;
  label: string;
  data_type: MetricDataType;
  unit: string;
  is_required: boolean;
  /**
   * FastAPI's jsonable_encoder serialises Decimal as float, so bounds arrive
   * as numbers. They are display/validation hints only and never summed.
   */
  minimum_value: number | null;
  maximum_value: number | null;
  sort_order: number;
}

export interface ReportingTemplate {
  id: string;
  name: string;
  description: string | null;
  version: number;
  is_active: boolean;
  metrics: TemplateMetric[];
}

export interface ReportingPeriod {
  id: string;
  template_id: string;
  year: number;
  month: number;
  start_date: string;
  end_date: string;
  status: string;
}

export type SubmissionStatus =
  | "submitted"
  | "processing"
  | "pending_review"
  | "validation_failed"
  | "approved"
  | "rejected"
  | "superseded";

export interface SubmissionListItem {
  id: string;
  filename: string;
  status: SubmissionStatus;
  valid_rows: number;
  invalid_rows: number;
  submitted_at: string;
  submitted_by?: string;
  submitted_by_name?: string | null;
  company_id?: string | null;
  reporting_period_id?: string | null;
  template_id?: string | null;
  total_rows?: number;
  duplicate_rows?: number;
}

export interface SubmissionDetail extends SubmissionListItem {
  submitted_by: string;
  submitted_by_name: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  resubmission_of_id: string | null;
  total_rows: number;
  duplicate_rows: number;
  error_summary: string | null;
  reviewed_by_name?: string | null;
  decided_by_name?: string | null;
}

export interface ValidationError {
  row: number | null;
  column: string | null;
  value: string | null;
  rule: string;
  message: string;
}

export interface SubmissionMetric {
  company_id: string;
  reporting_period_id: string;
  revenue: string | null;
  expenses: string | null;
  customer_count: number | null;
  new_customers: number | null;
  employee_count: number | null;
  cash_balance: string | null;
}

export interface UploadResult {
  submission_id: string;
  status: SubmissionStatus;
  idempotent_replay: boolean;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  errors: ValidationError[];
}

export interface SubmissionEvent {
  id: string;
  previous_state: string | null;
  new_state: string;
  reason: string | null;
  actor_id: string | null;
  actor_name: string | null;
  created_at: string;
}

export interface ProcessingLogEntry {
  id: string;
  event_type: string;
  severity: string;
  message: string;
  details_json: Record<string, unknown> | null;
  created_at: string;
  submission_id?: string | null;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  user_id: string | null;
  details_json: Record<string, unknown> | null;
  created_at: string;
  actor_name: string | null;
}

export interface PeriodCount {
  year: number;
  month: number;
  company_count: number;
}

export interface PortfolioOverview {
  active_companies: number;
  reporting_basis: string;
  periods_may_differ: boolean;
  latest_reporting_periods: PeriodCount[];
  total_revenue: string | null;
  total_expenses: string | null;
  total_profit: string | null;
  total_customers: number | null;
  total_employees: number | null;
  total_cash_balance: string | null;
  metric_coverage: Partial<Record<MetricKey, number>>;
  submitted_reports: number;
  total_companies: number;
}

export interface LatestPeriod {
  year: number;
  month: number;
}

export interface CompanyOverview {
  company: string;
  periods: number;
  revenue: string | null;
  expenses: string | null;
  profit: string | null;
  new_customers: number | null;
  latest_customers: number | null;
  latest_employees: number | null;
  latest_cash_balance: string | null;
  latest_reporting_period: LatestPeriod | null;
}

export interface CompanyTrendPoint {
  period_id: string;
  revenue: string | null;
  expenses: string | null;
  profit: string | null;
  customers: number | null;
  year: number;
  month: number;
}

export interface PortfolioTrendPoint {
  year: number;
  month: number;
  companies_reporting: number;
  revenue: string | null;
  expenses: string | null;
  profit: string | null;
  new_customers: number | null;
  customers: number | null;
}

export interface Page<T> {
  items: T[];
  total: number | null;
}

export interface ApiDetailItem {
  loc?: (string | number)[];
  msg?: string;
  type?: string;
}
