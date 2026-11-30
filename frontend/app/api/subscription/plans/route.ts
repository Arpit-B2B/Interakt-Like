import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { query, parseJson } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const orderedSlugs = ['free', 'pro', 'premium'];
    const plans = await query<any>('SELECT * FROM plans WHERE slug IN (?, ?, ?)', orderedSlugs);

    plans.sort((a, b) => orderedSlugs.indexOf(a.slug) - orderedSlugs.indexOf(b.slug));

    const result = plans.map((plan) => {
      const priceMonthly = Number(plan.price);
      const priceYearly = Number(plan.price_yearly);
      const monthlyAnnualTotal = priceMonthly * 12;
      const yearlySavings =
        monthlyAnnualTotal > 0 && priceYearly > 0
          ? Math.round(((monthlyAnnualTotal - priceYearly) / monthlyAnnualTotal) * 100)
          : 20;

      return {
        id: plan.id,
        name: plan.name,
        slug: plan.slug,
        price_monthly: priceMonthly,
        price_yearly: priceYearly,
        yearly_discount_percent: yearlySavings,
        max_users: plan.max_users,
        max_contacts: plan.max_contacts,
        max_messages: plan.max_messages,
        has_campaigns: Boolean(plan.has_campaigns),
        has_ai: Boolean(plan.has_ai),
        has_reports: Boolean(plan.has_reports),
        has_automations: Boolean(plan.has_automations),
        features: parseJson(plan.features, []),
      };
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Subscription plans error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
