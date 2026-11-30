import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { queryOne, parseJson, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;

    const subscription = await queryOne<any>(
      `SELECT s.*, p.name as plan_name, p.slug as plan_slug, p.price, p.price_yearly,
              p.max_users, p.max_contacts, p.max_messages, p.has_campaigns, p.has_ai, p.has_reports, p.has_automations, p.features
       FROM subscriptions s
       JOIN plans p ON s.plan_id = p.id
       WHERE s.tenant_id = ?
       ORDER BY s.id DESC LIMIT 1`,
      [user.tenant_id]
    );

    const usersCountRow = await queryOne<{ count: number }>(
      'SELECT COUNT(*) as count FROM users WHERE tenant_id = ?',
      [user.tenant_id]
    );
    const contactsCountRow = await queryOne<{ count: number }>(
      'SELECT COUNT(*) as count FROM contacts WHERE tenant_id = ?',
      [user.tenant_id]
    );

    const usersCount = usersCountRow?.count || 0;
    const contactsCount = contactsCountRow?.count || 0;

    return NextResponse.json({
      subscription: subscription
        ? {
            id: subscription.id,
            status: subscription.status,
            billing_cycle: subscription.billing_cycle || 'monthly',
            starts_at: toIsoString(subscription.starts_at),
            ends_at: toIsoString(subscription.ends_at),
            trial_ends_at: toIsoString(subscription.trial_ends_at),
          }
        : null,
      plan: subscription
        ? {
            id: subscription.plan_id,
            name: subscription.plan_name,
            slug: subscription.plan_slug,
            price_monthly: Number(subscription.price),
            price_yearly: Number(subscription.price_yearly),
            max_users: subscription.max_users,
            max_contacts: subscription.max_contacts,
            max_messages: subscription.max_messages,
            has_campaigns: Boolean(subscription.has_campaigns),
            has_ai: Boolean(subscription.has_ai),
            has_reports: Boolean(subscription.has_reports),
            has_automations: Boolean(subscription.has_automations),
            features: parseJson(subscription.features, []),
          }
        : null,
      usage: {
        users: {
          current: usersCount,
          limit: subscription?.max_users || 5,
        },
        contacts: {
          current: contactsCount,
          limit: subscription?.max_contacts || 2500,
        },
      },
    });
  } catch (error: any) {
    console.error('Subscription current error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
