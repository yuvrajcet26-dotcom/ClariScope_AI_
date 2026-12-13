export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT,
  account_type TEXT NOT NULL CHECK (account_type IN ('personal', 'organization', 'team')),
  official_role TEXT,
  is_official_team INTEGER NOT NULL DEFAULT 0,
  rbac_level TEXT NOT NULL DEFAULT 'user',
  permissions_json TEXT NOT NULL DEFAULT '[]',
  organization_id TEXT,
  profile_bio TEXT DEFAULT '',
  profile_title TEXT DEFAULT '',
  google_sub TEXT UNIQUE,
  microsoft_sub TEXT UNIQUE,
  mfa_enabled INTEGER NOT NULL DEFAULT 0,
  mfa_secret TEXT,
  token_version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  contact_phone TEXT DEFAULT '',
  contact_details TEXT DEFAULT '',
  owner_user_id TEXT NOT NULL,
  member_limit INTEGER NOT NULL DEFAULT 10,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organizationMembers (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  username TEXT NOT NULL,
  assigned_role TEXT NOT NULL,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  invitation_status TEXT NOT NULL DEFAULT 'pending',
  invitation_token TEXT,
  invited_by TEXT,
  invited_at TEXT NOT NULL,
  accepted_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  refresh_token_hash TEXT NOT NULL,
  user_agent TEXT DEFAULT '',
  ip_address TEXT DEFAULT '',
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS passwordOtps (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'password_change',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  used_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  organization_id TEXT,
  title TEXT NOT NULL,
  pathway TEXT NOT NULL CHECK (pathway IN ('new_project', 'design_sketch', 'improve_existing')),
  project_type TEXT NOT NULL DEFAULT 'website',
  source_text TEXT NOT NULL DEFAULT '',
  existing_url TEXT DEFAULT '',
  improvement_goals TEXT DEFAULT '',
  specific_problems TEXT DEFAULT '',
  expected_outcome TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'in_discovery',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS requirements (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  original_statement TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'unclear', 'missing')),
  reason TEXT NOT NULL DEFAULT '',
  quote TEXT,
  start_offset INTEGER,
  end_offset INTEGER,
  evidence_source_id TEXT,
  evidence_source_type TEXT NOT NULL DEFAULT 'original_request',
  priority TEXT NOT NULL DEFAULT 'ask_this_week',
  readings_json TEXT DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidenceSources (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('original_request', 'guided_clarification', 'client_reply', 'uploaded_document', 'visual_evidence')),
  label TEXT NOT NULL,
  content TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quoteVerifications (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  requirement_id TEXT NOT NULL,
  evidence_source_id TEXT NOT NULL,
  quote TEXT NOT NULL,
  start_offset INTEGER NOT NULL,
  end_offset INTEGER NOT NULL,
  verified INTEGER NOT NULL,
  rejection_reason TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS requirementConversations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  requirement_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  pending_clarification TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(project_id, requirement_id)
);

CREATE TABLE IF NOT EXISTS requirementMessages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  requirement_id TEXT NOT NULL,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('user', 'ai', 'system')),
  sender_user_id TEXT,
  content TEXT NOT NULL,
  input_mode TEXT NOT NULL DEFAULT 'text',
  attachments_json TEXT NOT NULL DEFAULT '[]',
  visual_observations_json TEXT NOT NULL DEFAULT '[]',
  evidence_source_id TEXT,
  edited_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  requirement_id TEXT,
  uploaded_by TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_path TEXT NOT NULL,
  storage_provider TEXT NOT NULL DEFAULT 'local',
  ocr_text TEXT DEFAULT '',
  visual_observations_json TEXT NOT NULL DEFAULT '[]',
  user_confirmed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clarificationSessions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  current_index INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clarificationAnswers (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  category TEXT NOT NULL,
  selected_options_json TEXT NOT NULL DEFAULT '[]',
  custom_text TEXT DEFAULT '',
  date_value TEXT DEFAULT '',
  url_value TEXT DEFAULT '',
  skipped INTEGER NOT NULL DEFAULT 0,
  not_decided INTEGER NOT NULL DEFAULT 0,
  evidence_text TEXT NOT NULL DEFAULT '',
  history_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conflicts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  requirement_a_id TEXT NOT NULL,
  requirement_b_id TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projectBriefs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE,
  sections_json TEXT NOT NULL,
  ai_suggestions_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projectChecklists (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE,
  items_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clientQuestions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  requirement_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  question TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mlModelVersions (
  id TEXT PRIMARY KEY,
  model_name TEXT NOT NULL,
  architecture TEXT NOT NULL,
  version TEXT NOT NULL,
  dataset_size INTEGER NOT NULL,
  artifact_path TEXT NOT NULL,
  trained_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS mlEvaluations (
  id TEXT PRIMARY KEY,
  model_version_id TEXT NOT NULL,
  precision_macro REAL NOT NULL,
  recall_macro REAL NOT NULL,
  f1_macro REAL NOT NULL,
  accuracy REAL NOT NULL,
  confusion_matrix_json TEXT NOT NULL,
  per_class_json TEXT NOT NULL,
  error_analysis_json TEXT NOT NULL,
  evaluated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS generatedApplications (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  builder_option TEXT NOT NULL,
  status TEXT NOT NULL,
  files_manifest_json TEXT NOT NULL DEFAULT '[]',
  github_repo_url TEXT,
  vercel_deployment_url TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS generatedDocuments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS emailTemplates (
  id TEXT PRIMARY KEY,
  template_key TEXT NOT NULL UNIQUE,
  subject_template TEXT NOT NULL,
  body_html TEXT NOT NULL,
  body_text TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS emailLogs (
  id TEXT PRIMARY KEY,
  recipient_email TEXT NOT NULL,
  sender_email TEXT NOT NULL,
  reply_to TEXT NOT NULL,
  email_type TEXT NOT NULL,
  dedup_key TEXT,
  subject TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'delivered', 'failed', 'retrying', 'awaiting_provider_auth')),
  attempts INTEGER NOT NULL DEFAULT 0,
  provider_message_id TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contactQueries (
  id TEXT PRIMARY KEY,
  reference_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  subject TEXT NOT NULL,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  attachment_name TEXT DEFAULT '',
  assigned_to_user_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  assigned_to TEXT,
  approver_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  amount_inr INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'pending',
  provider_order_id TEXT,
  provider_payment_id TEXT,
  verified_server_side INTEGER NOT NULL DEFAULT 0,
  receipt_number TEXT NOT NULL,
  refund_status TEXT DEFAULT 'none',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  pinned INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published',
  publish_at TEXT NOT NULL,
  expires_at TEXT,
  author_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS teamAvailability (
  user_id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  official_role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Available',
  notes TEXT DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS apiProviders (
  id TEXT PRIMARY KEY,
  provider_name TEXT NOT NULL,
  service_name TEXT NOT NULL,
  purpose TEXT NOT NULL,
  api_status TEXT NOT NULL,
  auth_status TEXT NOT NULL,
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  request_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  avg_latency_ms REAL NOT NULL DEFAULT 0,
  rate_limit_status TEXT NOT NULL DEFAULT 'within_limits',
  cost_info TEXT NOT NULL DEFAULT 'Provider telemetry not yet linked',
  last_success_at TEXT,
  last_failure_at TEXT,
  last_error TEXT,
  config_summary TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS apiUsageLogs (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  user_id TEXT,
  project_id TEXT,
  operation TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL,
  used_fallback INTEGER NOT NULL DEFAULT 0,
  fallback_provider TEXT,
  cost_usd REAL,
  error_message TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auditLogs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_username TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'trial',
  seats INTEGER NOT NULL DEFAULT 5,
  renews_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS providerVault (
  env_key TEXT PRIMARY KEY,
  encrypted_value TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS buildRequests (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_email TEXT DEFAULT '',
  organization_id TEXT,
  organization_name TEXT DEFAULT '',
  project_title TEXT NOT NULL,
  project_description TEXT DEFAULT '',
  approved_brief_json TEXT NOT NULL,
  app_type TEXT NOT NULL,
  expected_deliverables TEXT DEFAULT '',
  estimated_complexity TEXT DEFAULT 'Standard',
  proposed_timeline TEXT DEFAULT 'To be confirmed',
  payment_status TEXT NOT NULL DEFAULT 'not_required',
  assigned_owner_id TEXT,
  status TEXT NOT NULL DEFAULT 'Submitted',
  status_reason TEXT DEFAULT '',
  submitted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS userAdminNotes (
  id TEXT PRIMARY KEY,
  target_user_id TEXT NOT NULL,
  author_owner_id TEXT NOT NULL,
  author_role TEXT NOT NULL,
  note TEXT NOT NULL,
  action_taken TEXT DEFAULT '',
  reason TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projectOperations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  build_request_id TEXT,
  actor_owner_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  previous_status TEXT DEFAULT '',
  new_status TEXT NOT NULL,
  assigned_owner_id TEXT,
  reason TEXT NOT NULL,
  internal_note TEXT DEFAULT '',
  customer_notified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
`;
