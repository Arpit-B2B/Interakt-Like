export interface SystemPermission {
  key: string;
  name: string;
  category: string;
  description: string;
}

export const SYSTEM_PERMISSIONS: SystemPermission[] = [
  {
    key: 'view_all_chats',
    name: 'View All Inbound Chats',
    category: 'Inbox & Messaging',
    description: 'Allows agent to see all workspace conversations, even when not directly assigned or tagged.',
  },
  {
    key: 'manage_contacts',
    name: 'Create & Edit Contacts',
    category: 'CRM Contacts',
    description: 'Can add new contacts, edit customer phone/email, and manage tags.',
  },
  {
    key: 'delete_contacts',
    name: 'Delete Contacts',
    category: 'CRM Contacts',
    description: 'Can permanently delete customer contact records from workspace.',
  },
  {
    key: 'manage_deals',
    name: 'Manage Sales Deals & Pipelines',
    category: 'Sales Pipeline',
    description: 'Can create deals, move stages on the Kanban board, and close deals.',
  },
  {
    key: 'manage_team',
    name: 'Manage Team Members & Teams',
    category: 'Team & Roles',
    description: 'Can invite new agents, create departments/teams, and assign team leaders.',
  },
  {
    key: 'manage_settings',
    name: 'Workspace & WhatsApp Settings',
    category: 'Administration',
    description: 'Can update branding, business hours, and Meta WhatsApp Cloud API credentials.',
  },
  {
    key: 'send_templates',
    name: 'Send WhatsApp Broadcast Templates',
    category: 'Inbox & Campaigns',
    description: 'Can send approved Meta templates to re-open closed 24h conversation windows.',
  },
  {
    key: 'view_reports',
    name: 'View Revenue & Performance Reports',
    category: 'Analytics',
    description: 'Access to Revenue-at-Risk calculations, agent response analytics, and conversion KPIs.',
  },
  {
    key: 'manage_roles',
    name: 'Manage Roles & Permissions',
    category: 'Administration',
    description: 'Can create custom roles, edit role permissions, and assign roles to users.',
  },
  {
    key: 'assign_chats',
    name: 'Assign & Reassign Chats',
    category: 'Inbox & Messaging',
    description: 'Can assign, reassign, or unassign customer chats to specific users.',
  },
  {
    key: 'manage_campaigns',
    name: 'Create & Manage Campaigns',
    category: 'Campaigns & Broadcasts',
    description: 'Can create, preview, schedule, and execute WhatsApp broadcast campaigns.',
  },
  {
    key: 'manage_groups',
    name: 'Manage Contact Groups',
    category: 'CRM Contacts',
    description: 'Can create, edit, delete, and organize contacts into groups.',
  },
];
