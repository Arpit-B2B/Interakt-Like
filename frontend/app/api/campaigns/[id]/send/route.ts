import { NextRequest, NextResponse } from 'next/server';
import { requireCampaignAccess, userCanManageOwnedResource } from '@/lib/server/auth';
import { queryOne, execute, parseJson } from '@/lib/server/db';
import { executeCampaignDispatch, resolveCampaignAudience } from '@/lib/server/campaigns';

export async function POST(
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
      'SELECT * FROM campaigns WHERE id = ? AND tenant_id = ?',
      [campaignId, user.tenant_id]
    );

    if (!campaign) {
      return NextResponse.json({ message: 'Campaign not found.' }, { status: 404 });
    }

    if (!(await userCanManageOwnedResource(user, campaign.created_by))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only dispatch campaigns within your team.' },
        { status: 403 }
      );
    }

    if (!['draft', 'scheduled'].includes(campaign.status)) {
      return NextResponse.json(
        { message: `Campaign is already ${campaign.status} and cannot be re-dispatched.` },
        { status: 409 }
      );
    }

    const template = await queryOne<any>(
      'SELECT * FROM templates WHERE id = ? AND tenant_id = ?',
      [campaign.template_id, user.tenant_id]
    );

    if (!template) {
      return NextResponse.json({ message: 'Template not found.' }, { status: 404 });
    }

    if (!(await userCanManageOwnedResource(user, template.created_by))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only use WhatsApp templates within your team.' },
        { status: 403 }
      );
    }

    const targetType = campaign.target_type || 'all';
    const targetIds: number[] = parseJson(campaign.target_ids, []);
    const templateParams = parseJson(campaign.template_params, {});

    const recipients = await resolveCampaignAudience(user.tenant_id, targetType, targetIds, { user });

    if (recipients.length === 0) {
      return NextResponse.json(
        { message: 'Target audience has 0 valid recipients. Add contacts or select another audience segment.' },
        { status: 422 }
      );
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const claim = await execute(
      `UPDATE campaigns
       SET status = 'processing', started_at = COALESCE(started_at, ?), updated_at = ?
       WHERE id = ? AND tenant_id = ? AND status IN ('draft', 'scheduled')`,
      [nowStr, nowStr, campaignId, user.tenant_id]
    );

    if (claim.affectedRows === 0) {
      return NextResponse.json(
        { message: 'Campaign is already being processed or completed.' },
        { status: 409 }
      );
    }

    await executeCampaignDispatch(campaignId, user, template, templateParams, recipients);

    return NextResponse.json({
      message: `Campaign dispatched to ${recipients.length} recipients.`,
      dispatched_count: recipients.length,
    });
  } catch (error: any) {
    console.error('Send campaign error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
