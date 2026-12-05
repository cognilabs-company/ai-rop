export type ID = string | number;

export type Paginated<T> = {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results?: T[];
};

export type ApiList<T> = Paginated<T> | T[];

/** The backend pipeline state machine, in order. `failed` ends it early. */
export const CALL_STAGES = ["received", "audio_stored", "transcribing", "transcribed", "analyzing", "analyzed", "completed", "failed"] as const;
export const CALL_DIRECTIONS = ["inbound", "outbound", "unknown"] as const;

/** Why an analysis did not open a lead. `insufficient_data` carries a suffix. */
export const SKIP_REASONS = ["no_client_phone", "no_lead_intent", "insufficient_data", "no_default_status"] as const;

export type CallStage = (typeof CALL_STAGES)[number] | string;
export type CallDirection = (typeof CALL_DIRECTIONS)[number] | string;

export type Call = {
  id: ID;
  provider?: string;
  external_id?: string;
  direction?: CallDirection;
  client_phone?: string;
  operator?: ID | null;
  /** Read-only expansion of `operator`; null when unassigned. */
  operator_detail?: User | null;
  external_operator_id?: string;
  started_at?: string;
  duration_seconds?: number | null;
  duration?: number;
  stage?: CallStage;
  error?: string | null;
  created_at?: string;
  /** True when a recording exists at `/api/calls/{id}/audio/`. */
  has_audio?: boolean;
  billing_status?: BillingStatus | string;
  billed_seconds?: number | null;
  /** So'm charged for this call (0 while unbilled or free). */
  cost?: number | null;
  /** Set when the call came from a ZIP/audio upload rather than the PBX. */
  upload_batch?: ID | null;
  file_name?: string | null;
};

export type Analysis = {
  id: ID;
  call?: ID | Call;
  summary?: string;
  overall_score?: number | string | null;
  evaluation?: unknown;
  extracted_fields?: unknown;
  lead_created?: boolean;
  skip_reason?: string | null;
  insights?: AnalysisInsights | Record<string, never>;
  script_compliance?: number | null;
  lead_temperature?: string;
  close_probability?: number | null;
  sentiment?: string;
  needs_attention?: boolean;
  attention_reasons?: string[];
  model_name?: string;
  created_at?: string;
};

/** One script step as GPT judged it for a call. */
export type ScriptCheck = {
  step: string;
  done: boolean;
  /** false = the step did not apply to this call (e.g. no objection raised). Missing on older analyses. */
  applicable?: boolean;
  evidence?: string | null;
  comment?: string | null;
};

/** The subset of `CallAnalysis.insights` the UI reads. */
export type AnalysisInsights = {
  script?: ScriptCheck[];
  script_used?: { source: ScriptSource; name: string; script_id: ID | null; steps: ScriptStep[] };
  next_step?: { agreed?: boolean; type?: string; description?: string | null; due_date?: string | null };
  [key: string]: unknown;
};

export type TranscriptSegment = {
  id?: ID;
  speaker?: string;
  text?: string;
  start?: number;
  end?: number;
  timestamp?: string;
};

export type Transcript = {
  id: ID;
  call?: ID | Call;
  text?: string;
  segments?: TranscriptSegment[] | Record<string, unknown> | unknown[] | null;
  provider?: string;
  created_at?: string;
};

export type Client = {
  id: ID;
  phone?: string;
  name?: string;
  custom_data?: Record<string, unknown> | null;
  created_via?: string;
  created_at?: string;
  updated_at?: string;
};

export type Lead = {
  id: ID;
  /** Writable ids. The `*_detail` twins are read-only expansions. */
  client?: ID | Client;
  client_detail?: Client | null;
  status?: ID | LeadStatus;
  status_detail?: LeadStatus | null;
  title?: string;
  custom_data?: Record<string, unknown> | null;
  source_call?: ID | Call | null;
  assigned_to?: ID | null;
  assigned_to_detail?: User | null;
  created_via?: string;
  created_at?: string;
  updated_at?: string;
};

/** Company member. `name` falls back to the username when there is no full name. */
export type UserRole = "admin" | "operator" | "superadmin";

export type Company = {
  id: ID;
  name?: string;
  slug?: string;
  is_active?: boolean;
  created_at?: string;
};

export type User = {
  id: ID;
  /** Defaults to admin server-side when unset. */
  role?: UserRole | string;
  is_active?: boolean;
  company?: Company | null;
  username?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
};

export type LeadStatus = {
  id: ID;
  name?: string;
  code?: string;
  order?: number;
  color?: string;
  is_default?: boolean;
  is_final?: boolean;
  created_at?: string;
};

export type FieldDefinition = {
  id: ID;
  entity_type?: string;
  key?: string;
  label?: string;
  field_type?: string;
  is_required?: boolean;
  ai_hint?: string;
  order?: number;
  is_active?: boolean;
  is_system?: boolean;
  created_at?: string;
};

/** Counts of calls per score band, using the 85 / 70 cuts the UI draws. */
export type ScoreDistribution = { strong: number; attention: number; critical: number };

/** Mean per evaluation criterion. 0-5 scales, or a 0-1 rate for booleans. */
export type OperatorCriteria = Record<string, number>;

export type OperatorStats = {
  operator: User;
  calls: number;
  analyzed: number;
  overall_score: number | null;
  criteria?: OperatorCriteria;
  talk_time_seconds?: number;
  avg_call_seconds?: number;
  leads_created?: number;
  conversion_rate?: number;
  score_distribution?: ScoreDistribution;
  /** Change against the previous period of equal length; null when unknown. */
  score_trend?: number | null;
};

export type StatsPeriod = { from: string | null; to: string | null };

export type OperatorStatsList = { period?: StatsPeriod; results?: OperatorStats[] };

export type TimelinePoint = { date: string; calls?: number; analyzed?: number; score?: number | null };

export type OperatorClientStat = {
  client: { id: ID; name?: string; phone?: string };
  calls: number;
  overall_score: number | null;
  last_call_at?: string;
  worst_call?: { id: ID; score: number | null } | null;
};

export type OperatorScoredCall = {
  id: ID;
  started_at?: string;
  duration_seconds?: number | null;
  client?: { id: ID; name?: string; phone?: string };
  overall_score: number | null;
  summary?: string;
};

export type OperatorStatsDetail = OperatorStats & {
  timeline?: TimelinePoint[];
  by_client?: OperatorClientStat[];
  recent_calls?: OperatorScoredCall[];
};

export type StatsOverview = {
  calls: number;
  analyzed: number;
  leads: number;
  overall_score: number | null;
  timeline?: TimelinePoint[];
};

export type ResourceName =
  | "analyses"
  | "companies"
  | "users"
  | "calls"
  | "clients"
  | "field-definitions"
  | "lead-statuses"
  | "leads"
  | "transcripts";

export type ResourceMeta = {
  count: number;
  next: string | null;
  previous: string | null;
  page: number;
  pageSize: number;
  totalPages: number;
  isDemo: boolean;
};

/* ---------- Billing ---------- */

export const BILLING_STATUSES = ["pending", "awaiting_payment", "charged", "refunded", "free", "cancelled"] as const;
export type BillingStatus = (typeof BILLING_STATUSES)[number];

export type Wallet = {
  company: ID;
  company_name?: string;
  balance: number;
  currency?: string;
  price_per_minute: number;
  affordable_minutes: number;
  awaiting_payment: { calls: number; minutes: number; amount: number; shortfall: number };
  updated_at?: string;
};

export const TRANSACTION_KINDS = ["topup", "charge", "refund", "adjustment", "script", "script_refund"] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

export type Transaction = {
  id: ID;
  company?: ID;
  company_name?: string;
  kind: TransactionKind | string;
  kind_label?: string;
  amount: number;
  balance_after: number;
  call?: ID | null;
  call_file_name?: string | null;
  call_stage?: string | null;
  seconds?: number;
  minutes?: number;
  price_per_minute?: number;
  note?: string;
  created_by?: ID | null;
  created_by_name?: string | null;
  created_at?: string;
};

export type ReportBucket = { calls?: number; minutes?: number; amount?: number };

export type BillingReport = {
  company?: ID;
  company_name?: string;
  date_from?: string;
  date_to?: string;
  price_per_minute?: number;
  opening_balance?: number;
  closing_balance?: number;
  current_balance?: number;
  totals?: {
    topups?: number;
    topup_count?: number;
    adjustments?: number;
    charged?: number;
    refunded?: number;
    spent?: number;
    calls_charged?: number;
    calls_refunded?: number;
    minutes?: number;
    seconds?: number;
  };
  by_day?: (ReportBucket & { day?: string; date?: string })[];
  by_source?: (ReportBucket & { source?: string })[];
  by_operator?: (ReportBucket & { operator?: ID | null; operator_name?: string | null; name?: string | null })[];
};

export type AdminContact = { id?: ID; name?: string; email?: string; phone?: string } | null;

export type CompanyBalance = {
  id: ID;
  name?: string;
  slug?: string;
  is_active?: boolean;
  created_at?: string;
  balance: number;
  awaiting_calls: number;
  spent_30d: number;
  last_topup_at?: string | null;
  admin_contact?: AdminContact;
};

/* ---------- Uploads ---------- */

export const UPLOAD_ACTIVE_STATUSES = ["uploaded", "unpacking", "processing"] as const;
export const UPLOAD_FILE_STATUSES = ["awaiting_payment", "queued", "transcribing", "analyzing", "done", "failed"] as const;

export type UploadSummary = {
  files?: { in_archive?: number; accepted?: number; rejected?: number; done?: number; failed?: number; awaiting_payment?: number; in_progress?: number };
  progress_percent?: number;
  money?: { charged?: number; billed_minutes?: number; refunded_files?: number; waiting_amount?: number };
  results?: { avg_score?: number | null; leads_created?: number; needs_attention?: number; hot_leads?: number };
};

export type UploadBatch = {
  id: ID;
  title?: string;
  status: string;
  status_label?: string;
  uploaded_by?: ID | null;
  uploaded_by_name?: string | null;
  operator?: ID | null;
  operator_name?: string | null;
  files_total?: number;
  files_accepted?: number;
  total_seconds?: number;
  rejected?: { file_name?: string; reason?: string }[];
  error?: string | null;
  summary?: UploadSummary;
  created_at?: string;
  unpacked_at?: string | null;
  finished_at?: string | null;
};

/** One audio of a batch. `id` is the call id. */
export type UploadFile = {
  id: ID;
  index?: number;
  file_name?: string;
  folder?: string;
  name?: string;
  status?: string;
  status_label?: string;
  billed_seconds?: number | null;
  minutes?: number | null;
  cost?: number | null;
  error?: string | null;
  client_phone?: string | null;
  started_at?: string | null;
  summary?: string | null;
  overall_score?: number | string | null;
  sentiment?: string | null;
  lead_temperature?: string | null;
  close_probability?: number | null;
  needs_attention?: boolean | null;
  lead_created?: boolean | null;
};

/* ---------- Support chat ---------- */

export type SupportThread = {
  id: ID;
  company: ID;
  company_name?: string;
  last_message_at?: string | null;
  last_message?: { id: ID; is_staff?: boolean; kind?: string; preview?: string; created_at?: string } | null;
  unread?: number;
  balance?: number | null;
  admin_contact?: AdminContact;
};

export type SupportMessage = {
  id: number;
  thread?: ID;
  is_staff?: boolean;
  kind?: "text" | "system" | string;
  body?: string;
  sender?: ID | null;
  sender_name?: string;
  is_mine?: boolean;
  attachment_url?: string | null;
  attachment_name?: string;
  attachment_size?: number;
  created_at?: string;
};

export type SupportMessagePage = { results: SupportMessage[]; has_older?: boolean };

// ── sales scripts ───────────────────────────────────────────

export const SCRIPT_STAGES = ["opening", "rapport", "discovery", "presentation", "objections", "closing", "wrapup"] as const;
export type ScriptStage = (typeof SCRIPT_STAGES)[number];
export type ScriptSource = "standard" | "trained" | "manual";

export type ScriptStep = {
  key: string;
  label: string;
  stage?: ScriptStage | string | null;
  description?: string;
  example?: string | null;
  weight?: number;
  required?: boolean;
};

export type SalesScript = {
  id: ID;
  name: string;
  origin: "trained" | "suggestion";
  status: "pending" | "ready" | "failed";
  status_label?: string;
  steps?: ScriptStep[];
  steps_count?: number;
  review?: { summary?: string; missing_stages?: string[]; tips?: string[] };
  price: number;
  error?: string;
  source_filename?: string;
  source_text?: string;
  created_by_name?: string | null;
  created_at: string;
  ready_at?: string | null;
  is_active: boolean;
};

export type ScriptState = {
  active: { source: ScriptSource; name: string; script_id: ID | null; steps: ScriptStep[]; updated_at?: string };
  standard: { name: string; steps: ScriptStep[] };
  stages: { key: ScriptStage; label: string }[];
  price: number;
  balance: number;
  pending_id: ID | null;
  limits: { min_chars: number; max_chars: number };
  history: SalesScript[];
};
