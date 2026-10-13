export interface User {
  id: number;
  name: string;
  email: string;
  role: 'super_admin' | 'tenant_admin' | 'manager' | 'agent';
  status: 'active' | 'inactive';
  phone?: string;
  avatar?: string;
  tenant_id?: number | null;
  tenant_name?: string;
}

export interface Tenant {
  id: number;
  name: string;
  slug: string;
  industry?: string;
  status: 'active' | 'suspended' | 'trial';
  trial_ends_at?: string;
  plan?: string;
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
  name: string;
  phone: string;
  email?: string;
  company?: string;
  location?: string;
  status: 'lead' | 'customer' | 'inactive';
  lead_score: number;
  lead_category: 'hot' | 'warm' | 'cold' | 'dormant';
  source?: string;
  tags?: Tag[];
  owner?: { id: number; name: string };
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
  sender?: { id: number; name: string };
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
    tags?: Tag[];
  };
  assigned_user?: { id: number; name: string } | null;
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

export interface DashboardStats {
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