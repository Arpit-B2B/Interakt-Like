import { NextRequest, NextResponse } from 'next/server';
import { requireCampaignAccess, userCanManageOwnedResource } from '@/lib/server/auth';
import { query, queryOne, toIsoString } from '@/lib/server/db';
import { resolveWhatsAppError } from '@/lib/whatsappErrors';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireCampaignAccess(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const campaignId = Number(params.id);
    const searchParams = request.nextUrl.searchParams;

    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const perPage = 25;
    const offset = (page - 1) * perPage;
    const status = searchParams.get('status');

    const campaign = await queryOne<any>(
      'SELECT id, created_by FROM campaigns WHERE id = ? AND tenant_id = ?',
      [campaignId, user.tenant_id]
    );

    if (!campaign) {
      return NextResponse.json({ message: 'Campaign not found.' }, { status: 404 });
    }

    if (!(await userCanManageOwnedResource(user, campaign.created_by))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only view recipients for campaigns within your team.' },
        { status: 403 }
      );
    }

    const whereClauses: string[] = ['cr.campaign_id = ?'];
    const whereParams: any[] = [campaignId];

    if (status && status !== 'all') {
      whereClauses.push('cr.status = ?');
      whereParams.push(status);
    }

    const whereSql = whereClauses.join(' AND ');

    const countRow = await queryOne<{ total: number }>(
      `SELECT COUNT(*) as total FROM campaign_recipients cr WHERE ${whereSql}`,
      whereParams
    );
    const total = countRow?.total || 0;

    const rows = await query<any>(
      `SELECT cr.*, c.name as contact_name, c.company as contact_company
       FROM campaign_recipients cr
       LEFT JOIN contacts c ON cr.contact_id = c.id
       WHERE ${whereSql}
       ORDER BY cr.created_at DESC
       LIMIT ? OFFSET ?`,
      [...whereParams, perPage, offset]
    );

    const recipients = rows.map((r) => ({
      id: r.id,
      campaign_id: r.campaign_id,
      contact_id: r.contact_id,
      contact_name: r.contact_name || 'Contact',
      contact_company: r.contact_company || '',
      phone: r.phone,
      status: r.status,
      rendered_message: r.rendered_message,
      error_message: r.error_message,
      error_info: r.error_message
        ? resolveWhatsAppError(r.error_message)
        : r.status === 'failed'
          ? resolveWhatsAppError('Delivery failed by Meta WhatsApp Cloud API')
          : null,
      sent_at: toIsoString(r.sent_at),
      delivered_at: toIsoString(r.delivered_at),
      read_at: toIsoString(r.read_at),
      created_at: toIsoString(r.created_at),
    }));

    return NextResponse.json({
      recipients,
      total,
      page,
      per_page: perPage,
      last_page: Math.max(1, Math.ceil(total / perPage)),
    });
  } catch (error: any) {
    console.error('Fetch campaign recipients error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
