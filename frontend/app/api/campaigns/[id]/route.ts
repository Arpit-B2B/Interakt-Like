import { NextRequest, NextResponse } from 'next/server';
import { requireCampaignAccess, userCanManageOwnedResource } from '@/lib/server/auth';
import { query, queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';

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

    const campaign = await queryOne<any>(
      `SELECT c.*, t.name as template_name, t.category as template_category, t.body as template_body
       FROM campaigns c
       LEFT JOIN templates t ON c.template_id = t.id
       WHERE c.id = ? AND c.tenant_id = ?`,
      [campaignId, user.tenant_id]
    );

    if (!campaign) {
      return NextResponse.json({ message: 'Campaign not found.' }, { status: 404 });
    }

    if (!(await userCanManageOwnedResource(user, campaign.created_by))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only view campaigns within your team.' },
        { status: 403 }
      );
    }

    const templateParams = parseJson(campaign.template_params, {});
    const targetIds = parseJson(campaign.target_ids, []);

    // Fetch delivery status breakdown
    const statusCounts = await query<any>(
      `SELECT status, COUNT(*) as count
       FROM campaign_recipients
       WHERE campaign_id = ?
       GROUP BY status`,
      [campaignId]
    );

    const countsMap: Record<string, number> = {
      pending: 0,
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
    };
    for (const sc of statusCounts) {
      countsMap[sc.status] = Number(sc.count) || 0;
    }

    // Rates calculation
    const total = Number(campaign.total_recipients) || 0;
    const sent = Number(campaign.sent_count) || countsMap.sent + countsMap.delivered + countsMap.read || 0;
    const delivered = Number(campaign.delivered_count) || countsMap.delivered + countsMap.read || 0;
    const read = Number(campaign.read_count) || countsMap.read || 0;
    const failed = Number(campaign.failed_count) || countsMap.failed || 0;

    const deliveryRate = total > 0 ? ((delivered / total) * 100).toFixed(1) : '0';
    const readRate = delivered > 0 ? ((read / delivered) * 100).toFixed(1) : '0';

    return NextResponse.json({
      campaign: {
        id: campaign.id,
        tenant_id: campaign.tenant_id,
        name: campaign.name,
        description: campaign.description || '',
        template_id: campaign.template_id,
        template_name: campaign.template_name || `Template #${campaign.template_id}`,
        template_category: campaign.template_category || 'marketing',
        template_body: campaign.template_body || '',
        template_params: templateParams,
        target_type: campaign.target_type || 'all',
        target_ids: targetIds,
        status: campaign.status,
        scheduled_at: toIsoString(campaign.scheduled_at),
        started_at: toIsoString(campaign.started_at),
        completed_at: toIsoString(campaign.completed_at),
        total_recipients: total,
        sent_count: sent,
        delivered_count: delivered,
        read_count: read,
        failed_count: failed,
        delivery_rate: deliveryRate,
        read_rate: readRate,
        created_at: toIsoString(campaign.created_at),
        updated_at: toIsoString(campaign.updated_at),
      },
      status_counts: countsMap,
    });
  } catch (error: any) {
    console.error('Fetch campaign detail error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(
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

    const campaign = await queryOne<any>(
      'SELECT id, name, created_by FROM campaigns WHERE id = ? AND tenant_id = ?',
      [campaignId, user.tenant_id]
    );

    if (!campaign) {
      return NextResponse.json({ message: 'Campaign not found.' }, { status: 404 });
    }

    if (!(await userCanManageOwnedResource(user, campaign.created_by))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only delete campaigns within your team.' },
        { status: 403 }
      );
    }

    await execute('DELETE FROM campaign_recipients WHERE campaign_id = ?', [campaignId]);
    await execute('DELETE FROM campaigns WHERE id = ? AND tenant_id = ?', [campaignId, user.tenant_id]);

    return NextResponse.json({
      message: `Campaign "${campaign.name}" deleted successfully.`,
    });
  } catch (error: any) {
    console.error('Delete campaign error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
