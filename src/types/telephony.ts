export type CallOutcome =
  | 'answered'
  | 'bot_answered'
  | 'abandoned_menu'
  | 'abandoned_queue'
  | 'message_afterhours'
  | 'message_queue_full'
  | 'message_no_answer'
  | 'blocked'
  | 'outgoing_no_answer'
  | 'outgoing_busy'
  | 'outgoing_cancelled'
  | 'outgoing_failed';

export type CallListItem = {
  id: number;
  started_at: string;
  ended_at: string | null;
  caller: string | null;
  caller_raw: string | null;
  sector: number | null;
  sector_name?: string | null;
  sector_number?: number | null;
  sector_by_default?: boolean;
  outcome: CallOutcome | null;
  answered_by: string | null;
  employee_name?: string | null;
  employee_number?: string | null;
  initiated_by?: string | null;
  wait_seconds: number | null;
  talk_seconds: number | null;
  has_recording: boolean;
  has_message: boolean;
  voicemail_left?: boolean;
};

export type CallPage = {
  items: CallListItem[];
  total: number;
};

export type CallSummary = {
  topic: string;
  agreements: string[];
  next_steps: string[];
  deal_code: string | null;
};

export type BitrixDelivery = {
  destination: 'deal' | 'contact' | 'company' | 'chat';
  target_id: number;
  target_name?: string | null;
  target_url?: string | null;
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'uncertain';
  external_id: number | null;
  last_error: string | null;
  part?: number | null;
  parts?: number | null;
};

export type BotEvent = {
  id?: number;
  received_at: string;
  stage: string;
  endpoint?: string | null;
  http_status?: number | null;
};

export type ObjectLookupMatch = {
  kind?: string | null;
  project_number?: string | null;
  cabinet_number?: string | null;
  bitrix_deal_id?: number | string | null;
  bitrix_deal_name?: string | null;
  bitrix_deal_url?: string | null;
};

export type ObjectLookup = {
  number?: string | null;
  status: 'found' | 'ambiguous' | 'not_found' | string;
  match?: ObjectLookupMatch | null;
};

export type CallDetail = CallListItem & {
  caller_name?: string | null;
  transcription_status:
    | 'pending'
    | 'submitting'
    | 'processing'
    | 'completed'
    | 'failed'
    | null;
  transcription_error?: string | null;
  transcript: string | null;
  full_transcription_status?:
    | 'pending'
    | 'submitting'
    | 'processing'
    | 'completed'
    | 'failed'
    | null;
  full_transcription_error?: string | null;
  full_transcript?: string | null;
  summary_status: 'pending' | 'completed' | 'skipped' | 'failed' | null;
  summary_error?: string | null;
  summary: CallSummary | null;
  bitrix_routing_status: 'pending' | 'resolved' | 'skipped' | 'failed' | null;
  bitrix_deliveries: BitrixDelivery[];
  bot_started_at?: string | null;
  bot_resolved?: boolean | null;
  bot_events?: BotEvent[];
  object_lookup?: ObjectLookup | null;
};

export type CallCounts = {
  incoming: number;
  outgoing: number;
  missed: number;
  missed_with_voicemail?: number;
  missed_without_voicemail?: number;
};

export type CallEvent = {
  id: number;
  received_at: string;
  event: string;
  linkedid: string | null;
  uniqueid: string | null;
  channel: string | null;
  payload: Record<string, string>;
};

export type HealthStatus = {
  status: 'ok' | 'degraded';
  db: 'ok' | 'down';
  ami: 'connected' | 'disconnected' | 'disabled';
};

/* ============ АВТОРИЗАЦИЯ И ПОЛЬЗОВАТЕЛИ ============ */
export type UserRole = 'viewer' | 'manager' | 'admin';

export type AuthUser = {
  id: number;
  username: string;
  role: UserRole;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
};

export type UsersPage = {
  items: AuthUser[];
  total: number;
};

/* ============ КОНТАКТЫ (BITRIX24 + АСЯ) ============ */
export type ContactItem = {
  id: number;
  name: string;
  phones: string[];
  skip_bot: boolean;
};

export type ContactsPage = {
  items: ContactItem[];
  total: number;
  synced_at: string | null;
};

export type ContactSkipBotResponse = {
  id?: number;
  skip_bot: boolean;
  applied?: boolean;
};

export type CallContactMatch = {
  id?: number | string;
  name?: string | null;
  url: string;
  phones?: string[];
};

export type CallContactsResponse = {
  items: CallContactMatch[];
};

export type ActiveTab = 'incoming' | 'outgoing' | 'missed';

/* ============ СТАТИСТИКА (API Контракт) ============ */
export type StatisticsTotals = {
  incoming: number;
  outgoing: number;
  missed: number;
  missed_with_voicemail: number;
  missed_without_voicemail: number;
  total: number;
};

export type StatisticsBucket = {
  bucket_start: string;
  incoming: number;
  outgoing: number;
  missed: number;
  missed_with_voicemail: number;
  missed_without_voicemail: number;
  total: number;
};

export type StatisticsCallsResponse = {
  group_by: 'day' | 'week' | 'month';
  timezone: string;
  totals: StatisticsTotals;
  buckets: StatisticsBucket[];
};

export type CallerStatsItem = {
  caller: string;
  calls: number;
  missed: number;
  last_called_at: string;
};

export type CallerStatsResponse = {
  items: CallerStatsItem[];
  total: number;
};

/* ============ ОТДЕЛЫ (API Контракт Битрикс24 + Asterisk) ============ */
export type DepartmentCallStatus = 'in_call' | 'idle' | 'unconfigured' | 'unknown';

export type DepartmentSettings = {
  sector: number;
  primary_number: string;
  additional_numbers: string[];
  busy_mode: 'queue' | 'message';
  queue_wait_seconds: number | null;
};

export type DepartmentEmployee = {
  id: number;
  name: string;
  position: string | null;
  photo_url: string | null;
};

export type DepartmentListItem = {
  id: number;
  name: string;
  parent_id: number | null;
  employee_count: number;
  directory_present?: boolean;
  call_status: DepartmentCallStatus;
  active_calls?: number | null;
  settings: DepartmentSettings | null;
};

export type SectorOption = {
  sector: number;
  name?: string;
  bound_department_id?: number | null;
  bound_department_name?: string | null;
};

export type DepartmentsResponse = {
  items: DepartmentListItem[];
  sectors: Array<SectorOption | number>;
  settings_available: boolean;
};

export type DepartmentDetail = DepartmentListItem & {
  employees: DepartmentEmployee[];
  settings_available: boolean;
};

/* ============ НАСТРОЙКИ АТС И ПРАЗДНИКИ ============ */
export type DayOfWeek = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export type TelephonySettings = {
  work_days: DayOfWeek[];
  opens_at: string;
  closes_at: string;
  menu_attempts: number;
  menu_timeout_seconds: number;
  default_sector: number;
  queue_wait_seconds: number | null;
  ring_time_seconds: number;
  voicemail_max_seconds: number;
  voicemail_silence_seconds: number;
};

export type HolidaysResponse = {
  dates: string[];
};

export type BlacklistListResponse = {
  numbers: string[];
};

export type BlacklistAddResponse = {
  number: string;
};

export type CallBlacklistStatus = {
  number: string | null;
  blocked_keys: string[];
};

export type VoiceBotMode = 'always' | 'afterhours' | 'off';

export type VoiceBotSettingsResponse = {
  mode: VoiceBotMode;
  enabled: boolean;
};

export type BitrixContentFormat = 'summary' | 'transcript';

export type CallOutputsSettingsResponse = {
  summary_enabled: boolean;
  bitrix_enabled: boolean;
  bitrix_content: BitrixContentFormat;
  enabled?: boolean;
};

export type FeatureToggleResponse = {
  enabled: boolean;
};

export type PeriodId =
  | 'current_month'
  | 'previous_month'
  | 'current_week'
  | 'previous_week'
  | 'current_year';

export type PeriodItem = {
  id: PeriodId;
  date_from: string;
  date_to: string;
};

export type PeriodsResponse = {
  timezone: string;
  items: PeriodItem[];
};

/* ============ МОНИТОРИНГ СИСТЕМЫ (ADMIN) ============ */
export type SipTrunkStatusItem = {
  name: string;
  status: string;
  server_uri?: string | null;
};

export type SystemDiskStatus = {
  path: string;
  available: boolean;
  total_bytes: number;
  free_bytes: number;
  used_percent: number;
};

export type SystemQueuesStatus = {
  transcription_pending: number;
  transcription_failed: number;
  summary_failed: number;
  bitrix_failed: number;
  bitrix_uncertain: number;
};

export type SystemQueueKind = keyof SystemQueuesStatus;

export type SystemQueueItem = {
  call_id: number;
  started_at: string;
  direction?: string | null;
  caller?: string | null;
  sector?: number | null;
  sector_name?: string | null;
  outcome?: string | null;
  status?: string | null;
  error?: string | null;
  retry_count?: number | null;
  destination?: 'chat' | 'contact' | 'company' | 'deal' | string | null;
  target_id?: string | number | null;
  part?: number | null;
  parts?: number | null;
};

export type SystemQueueResponse = {
  kind: SystemQueueKind;
  total: number;
  items: SystemQueueItem[];
};

export type SystemStatusResponse = {
  status: 'ok' | 'degraded' | string;
  db: 'ok' | 'down' | string;
  ami: 'connected' | 'disconnected' | 'disabled' | string;
  sip_trunks_status: 'ok' | 'degraded' | 'unknown' | string;
  sip_trunks: SipTrunkStatusItem[];
  workers: Record<string, 'running' | 'stopped' | 'failed' | string>;
  disk: SystemDiskStatus;
  queues: SystemQueuesStatus | null;
};
