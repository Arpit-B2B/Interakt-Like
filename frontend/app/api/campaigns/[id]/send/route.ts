import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { query, queryOne, parseJson } from '@/lib/server/db';
import { executeCampaignDispatch } from '@/lib/server/campaigns';

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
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

    const template = await queryOne<any>(
      'SELECT * FROM templates WHERE id = ?',
      [campaign.template_id]
    );

    if (!template) {
      return NextResponse.json({ message: 'Template not found.' }, { status: 404 });
    }

    const targetType = campaign.target_type || 'all';
    const targetIds: number[] = parseJson(campaign.target_ids, []);
    const templateParams = parseJson(campaign.template_params, {});

    // Resolve eligible audience recipients (exclude opted-out contacts)
    let audienceSql =
      "SELECT DISTINCT c.id, c.name, c.phone FROM contacts c WHERE c.tenant_id = ? AND COALESCE(c.opt_in_status, 'opted_in') != 'opted_out'";
    const audienceParams: any[] = [user.tenant_id];

    if (targetType === 'groups' && targetIds.length > 0) {
      audienceSql += ` AND EXISTS (SELECT 1 FROM contact_group_members cgm WHERE cgm.contact_id = c.id AND cgm.group_id IN (${targetIds.map(() => '?').join(',')}))`;
      audienceParams.push(...targetIds);
    } else if (targetType === 'tags' && targetIds.length > 0) {
      audienceSql += ` AND EXISTS (SELECT 1 FROM contact_tags ct WHERE ct.contact_id = c.id AND ct.tag_id IN (${targetIds.map(() => '?').join(',')}))`;
      audienceParams.push(...targetIds);
    } else if (targetType === 'contacts' && targetIds.length > 0) {
      audienceSql += ` AND c.id IN (${targetIds.map(() => '?').join(',')})`;
      audienceParams.push(...targetIds);
    }

    const recipients = await query<any>(audienceSql, audienceParams);

    if (recipients.length === 0) {
      return NextResponse.json(
        { message: 'Target audience has 0 valid recipients. Add contacts or select another audience segment.' },
        { status: 422 }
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
