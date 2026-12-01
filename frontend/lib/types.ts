export interface User {
  id: number;
  name: string;
  email: string;
  role: string;
  role_id?: number | null;
  status: 'active' | 'inactive';
  phone?: string;
  avatar?: string;
  permissions?: string[];
  tenant_id?: number | null;
  tenant_name?: string;
  team_id?: number | null;
  team?: { id: number; name: string; leader_id?: number | null } | null;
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
  deals?: Deal[];
  tasks?: Task[];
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

export interface WhatsAppTemplate {
  id: number;
  tenant_id?: number;
  created_by?: number | null;
  creator?: { id: number; name: string } | null;
  name: string;
  category: 'marketing' | 'utility' | 'authentication';
  language: string;
  header?: { type?: 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'VIDEO'; text?: string } | null;
  body: string;
  footer?: string | null;
  buttons?: Array<{ type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER'; text: string; url?: string; phone_number?: string }> | null;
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

export interface PipelineStage {
  id: number;
  name: string;
  order: number;
  color: string;
  deals?: Deal[];
}

export interface Pipeline {
  id: number;
  name: string;
  is_default: boolean;
  stages: PipelineStage[];
}

export interface Deal {
  id: number;
  pipeline_id: number;
  stage_id: number;
  contact_id: number;
  user_id?: number | null;
  title: string;
  value: number;
  currency: string;
  status: 'open' | 'won' | 'lost';
  expected_close_date?: string;
  lost_reason?: string;
  stage?: PipelineStage;
  contact?: Contact;
  user?: User;
}

export interface Task {
  id: number;
  contact_id?: number | null;
  deal_id?: number | null;
  assigned_user_id?: number | null;
  title: string;
  type: 'call' | 'follow_up' | 'quotation' | 'meeting' | 'reminder' | 'other';
  due_date?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'completed' | 'cancelled';
  description?: string;
  contact?: Contact;
  deal?: Deal;
  assignedUser?: User;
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

export interface RevenueRiskOpportunity {
  id: string;
  type: 'unassigned_deal' | 'stalled_quotation';
  title: string;
  value: number;
  currency: string;
  contact_name: string;
  contact_phone: string;
  reason: string;
  action_label: string;
  deal_id?: number;
  contact_id?: number;
}

export interface RevenueRiskData {
  total_revenue_at_risk: number;
  unassigned_deals_count: number;
  stalled_quotations_count: number;
  overdue_followups_count: number;
  summary_bullets: string[];
  opportunities: RevenueRiskOpportunity[];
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
  open_chats: number;
  resolved_today: number;
  messages_sent_today: number;
}

export interface DashboardStats {
  communication?: {
    open_chats: number;
    unread_chats: number;
    unassigned_chats: number;
    resolved_today: number;
    inbound_today: number;
    outbound_today: number;
    total_messages_today: number;
  };
  activity_trends?: ActivityTrendItem[];
  team_distribution?: TeamMemberDistribution[];
  conversations: {
    total: number;
    active: number;
    unread: number;
  };
  crm: {
    leads: number;
    customers: number;
    open_deals: number;
    won_deals: number;
    won_revenue: number;
    pipeline_value: number;
  };
  tasks: {
    follow_ups_today: number;
    overdue_follow_ups: number;
  };
  metrics: {
    avg_response_time: string;
    conversion_rate: string;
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
