import type { ResolvedWhatsAppError } from './whatsappErrors';

export interface User {
  id: number;
  name: string;
  email: string;
  role: string;
  role_id?: number | null;
  status: 'active' | 'inactive';
  can_send_campaigns?: boolean;
  phone?: string;
  avatar?: string;
  permissions?: string[];
  tenant_id?: number | null;
  tenant_name?: string;
  team_id?: number | null;
  team?: { id: number; name: string; leader_id?: number | null } | null;
  manager_id?: number | null;
  manager?: { id: number; name: string; email?: string; role?: string } | null;
  department_scope?: 'admin' | 'sales' | 'purchase';
  led_teams?: { id: number; name: string }[];
  is_admin?: boolean;
  is_line_manager?: boolean;
  subordinates?: Array<{ id: number; name: string; email?: string; role: string; avatar?: string | null; team_id?: number | null; team_name?: string | null }>;
}

export interface Role {
  id: number;
  tenant_id?: number | null;
  name: string;
  display_name: string;
  description?: string | null;
  is_system?: boolean;
  permissions: string[];
  user_count?: number;
  created_at?: string;
}

export interface Team {
  id: number;
  tenant_id?: number;
  name: string;
  description?: string | null;
  leader_id?: number | null;
  leader?: User | null;
  members?: User[];
  members_count?: number;
  created_at?: string;
}

export interface CrmIntegrationConfig {
  enabled: boolean;
  crm_name?: string;
  api_url: string;
  api_key: string;
  tenant_id: string;
  auto_sync?: boolean;
  last_sync_at?: string | null;
  last_sync_status?: string | null;
  synced_contacts_count?: number;
}

export interface TenantSettings {
  logo_url?: string | null;
  currency?: string;
  timezone?: string;
  support_email?: string;
  support_phone?: string | null;
  business_hours?: {
    start: string;
    end: string;
    days: string[];
  };
  auto_assign?: 'manual' | 'round_robin';
  allow_phone_search?: boolean;
  crm_integration?: CrmIntegrationConfig;
}

export interface Tenant {
  id: number;
  name: string;
  slug: string;
  industry?: string;
  status: 'active' | 'suspended' | 'trial';
  settings?: TenantSettings;
  trial_ends_at?: string;
  plan?: string;
  billing_cycle?: 'monthly' | 'yearly';
}

export interface Tag {
  id: number;
  name: string;
  color: string;
}

export interface Contact {
  id: number;
  tenant_id: number;
  owner_id?: number;
  created_by?: number | null;
  name: string;
  phone: string;
  email?: string;
  company?: string;
  location?: string;
  status: 'lead' | 'customer' | 'inactive';
  lead_score: number;
  lead_category: 'hot' | 'warm' | 'cold' | 'dormant';
  source?: string;
  opt_in_status?: 'opted_in' | 'opted_out' | 'pending';
  opt_in_source?: string | null;
  opt_in_updated_at?: string | null;
  opt_out_reason?: string | null;
  tags?: Tag[];
  groups?: Array<{ id: number; name: string; color?: string }>;
  owner?: { id: number; name: string };
  creator?: { id: number; name: string } | null;
  last_interaction_at?: string;
}

export interface WhatsAppWindow {
  is_active: boolean;
  status: 'active' | 'expiring_soon' | 'closed';
  seconds_remaining: number;
  time_remaining_formatted: string;
  warning?: string | null;
  can_send_freeform: boolean;
  expires_at?: string | null;
}

export interface MessageAttachment {
  id: number;
  message_id: number;
  file_name: string;
  file_path: string;
  file_type: string;
  file_size: number;
}

export interface WhatsAppTemplateHeader {
  type?: 'NONE' | 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'VIDEO';
  text?: string | null;
  sample_value?: string | null;
  sample_media_path?: string | null;
  sample_media_name?: string | null;
  sample_media_mime?: string | null;
  sample_media_size?: number | null;
  sample_url?: string | null;
  file_path?: string | null;
  file_name?: string | null;
  mime_type?: string | null;
  file_size?: number | null;
  url?: string | null;
  example?: {
    header_text?: string[];
    header_handle?: string[];
  } | null;
}

export interface WhatsAppTemplateButton {
  type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER' | 'COPY_CODE';
  text: string;
  url?: string;
  url_type?: 'static' | 'dynamic';
  url_sample?: string;
  phone_number?: string;
  code?: string;
  example?: string | string[];
}

export interface WhatsAppTemplate {
  id: number;
  tenant_id?: number;
  created_by?: number | null;
  creator?: { id: number; name: string } | null;
  name: string;
  category: 'marketing' | 'utility' | 'authentication';
  language: string;
  header?: WhatsAppTemplateHeader | null;
  body: string;
  footer?: string | null;
  buttons?: WhatsAppTemplateButton[] | null;
  meta_template_id?: string | null;
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  created_at?: string;
}

export interface Message {
  id: number;
  tenant_id: number;
  conversation_id: number;
  sender_id?: number | null;
  direction: 'inbound' | 'outbound';
  message_type: 'text' | 'image' | 'video' | 'audio' | 'document' | 'template' | 'note';
  message: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  meta_message_id?: string;
  is_internal_note: boolean;
  metadata?: any;
  created_at: string;
  sender?: { id: number; name: string; avatar?: string };
  attachments?: MessageAttachment[];
}

export interface SharedUser {
  id: number;
  name: string;
  email?: string;
  avatar?: string;
}

export interface StarredMessage {
  id: number;
  conversation_id: number;
  direction: 'inbound' | 'outbound';
  message_type: string;
  message: string;
  created_at: string;
  starred_at?: string | null;
  starred_by?: string | null;
  contact: {
    id: number;
    name: string;
    phone: string;
    company?: string | null;
  };
  sender?: { id: number; name: string; avatar?: string | null } | null;
  attachments?: MessageAttachment[];
}

export interface Conversation {
  id: number;
  contact: {
    id: number;
    name: string;
    phone: string;
    company?: string;
    lead_score: number;
    lead_category: 'hot' | 'warm' | 'cold' | 'dormant';
    opt_in_status?: 'opted_in' | 'opted_out' | 'pending';
    opt_out_reason?: string | null;
    tags?: Tag[];
  };
  assigned_user?: {
    id: number;
    name: string;
    email?: string;
    role?: string;
    avatar?: string;
    team?: { id: number; name: string } | null;
  } | null;
  shared_users?: SharedUser[];
  status: 'open' | 'pending' | 'closed' | 'snoozed';
  unread_count: number;
  last_message?: {
    body: string;
    direction: 'inbound' | 'outbound';
    created_at: string;
  } | null;
  last_message_at?: string;
  whatsapp_window: WhatsAppWindow;
}

export interface Plan {
  id: number;
  name: string;
  slug: string;
  price_monthly: number;
  price_yearly: number;
  yearly_discount_percent: number;
  max_users: number;
  max_contacts: number;
  max_messages: number;
  has_campaigns: boolean;
  has_ai: boolean;
  has_reports: boolean;
  has_automations: boolean;
  features: string[];
}

export interface SubscriptionInfo {
  subscription: {
    id: number;
    status: string;
    billing_cycle: 'monthly' | 'yearly';
    starts_at?: string;
    ends_at?: string;
    trial_ends_at?: string;
  } | null;
  plan: Plan | null;
  usage: {
    users: { current: number; limit: number };
    contacts: { current: number; limit: number };
  };
}

export interface PermissionItem {
  id?: number;
  name: string;
  key?: string;
  display_name?: string;
  category: string;
  description: string;
}

export interface ActivityTrendItem {
  date: string;
  label: string;
  inbound: number;
  outbound: number;
  total: number;
}

export interface TeamMemberDistribution {
  id: number;
  name: string;
  role: string;
  email: string;
  department?: string | null;
  manager_id?: number | null;
  manager_name?: string | null;
  open_chats: number;
  unread_chats?: number;
  resolved_today: number;
  inbound_today?: number;
  messages_sent_today: number;
  leads?: number;
  customers?: number;
}

export interface DashboardManagerSummary {
  manager_id: number;
  name: string;
  role: string;
  email: string;
  department?: string | null;
  team_size: number;
  open_chats: number;
  unread_chats: number;
  resolved_today: number;
  inbound_today: number;
  outbound_today: number;
  leads: number;
  customers: number;
}

export interface DashboardScopeSummary {
  mode: 'all' | 'manager' | 'user';
  viewer_is_admin: boolean;
  viewer_is_manager: boolean;
  selected_manager_id: number | null;
  selected_user_id: number | null;
  active_label: string;
  visible_user_count: number;
}

export interface DashboardFilterOptions {
  managers: Array<{
    id: number;
    name: string;
    role: string;
    department: string | null;
    member_ids: number[];
  }>;
  users: Array<{
    id: number;
    name: string;
    role: string;
    department: string | null;
    manager_id: number | null;
  }>;
}

export interface DashboardRecentConversation {
  id: number;
  contact_id: number;
  contact_name: string;
  contact_phone: string;
  contact_company?: string | null;
  lead_score: number;
  status: string;
  unread_count: number;
  assigned_user_id: number | null;
  assigned_user_name: string | null;
  manager_name: string | null;
  last_message_snippet: string | null;
  last_message_at: string | null;
  window_status: 'active' | 'expiring_soon' | 'closed';
  window_label: string;
}

export interface QuotaInfo {
  connected: boolean;
  phone_number?: string | null;
  verified_name?: string | null;
  quality_rating?: string | null;
  tier_code?: string | null;
  daily_limit: number | null;
  is_unlimited: boolean;
  used_24h: number;
  remaining_24h: number | null;
  templates_sent_24h: number;
  outbound_today: number;
  error?: string | null;
}

export interface QuotaLeaderboardEntry {
  id: number;
  name: string;
  email: string;
  role: string;
  department: string | null;
  total_sent: number;
  template_messages: number;
  unique_quota_used: number;
  reply_messages: number;
}

export interface QuotaLeaderboard {
  day: QuotaLeaderboardEntry[];
  month: QuotaLeaderboardEntry[];
  year: QuotaLeaderboardEntry[];
}

export interface DashboardStats {
  scope?: DashboardScopeSummary;
  filter_options?: DashboardFilterOptions;
  communication?: {
    open_chats: number;
    unread_chats: number;
    unassigned_chats: number;
    resolved_today: number;
    inbound_today: number;
    outbound_today: number;
    total_messages_today: number;
  };
  quota?: QuotaInfo;
  quota_leaderboard?: QuotaLeaderboard;
  activity_trends?: ActivityTrendItem[];
  manager_wise?: DashboardManagerSummary[];
  team_distribution?: TeamMemberDistribution[];
  recent_conversations?: DashboardRecentConversation[];
  conversations: {
    total: number;
    active: number;
    unread: number;
  };
  crm: {
    leads: number;
    customers: number;
  };
  metrics: {
    avg_response_time: string;
  };
}

export interface ContactGroup {
  id: number;
  tenant_id?: number;
  name: string;
  description?: string | null;
  color: string;
  member_count?: number;
  members_count?: number;
  sample_members?: any[];
  contacts?: Contact[];
  created_at?: string;
  updated_at?: string;
}

export interface CampaignRecipient {
  id: number;
  campaign_id: number;
  contact_id: number;
  contact_name?: string;
  contact_company?: string;
  phone?: string | null;
  status: 'pending' | 'sent' | 'delivered' | 'read' | 'failed';
  error_message?: string | null;
  error_info?: ResolvedWhatsAppError | null;
  sent_at?: string | null;
  delivered_at?: string | null;
  read_at?: string | null;
  rendered_message?: string | null;
  contact?: Contact | null;
  created_at?: string;
}

export interface Campaign {
  id: number;
  tenant_id: number;
  created_by?: number | null;
  creator?: { id: number; name: string; role?: string } | null;
  template_id: number;
  template_name?: string;
  template_category?: string;
  template_body?: string;
  name: string;
  description?: string | null;
  status: 'draft' | 'scheduled' | 'processing' | 'completed' | 'failed' | 'cancelled';
  scheduled_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  total_recipients: number;
  sent_count: number;
  delivered_count: number;
  read_count: number;
  failed_count: number;
  replied_count?: number;
  template_params?: Record<string, string> | null;
  target_type: 'all' | 'groups' | 'tags' | 'contacts';
  target_ids?: number[] | null;
  template?: WhatsAppTemplate | null;
  recipients?: CampaignRecipient[];
  created_at?: string;
  updated_at?: string;
}

export interface ContactImportRow {
  name: string;
  phone: string;
  email?: string;
  company?: string;
  location?: string;
  tags?: string;
  group?: string;
}

export interface ContactImportResult {
  total: number;
  imported: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; phone?: string; error: string }>;
}
