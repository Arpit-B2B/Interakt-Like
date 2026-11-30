import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/server/auth';
import { query, queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';
import { executeCampaignDispatch } from '@/lib/server/campaigns';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const searchParams = request.nextUrl.searchParams;

    const search = searchParams.get('search');
    const status = searchParams.get('status');

    const whereClauses: string[] = ['c.tenant_id = ?'];
    const whereParams: any[] = [user.tenant_id];

    if (status && status !== 'all') {
      whereClauses.push('c.status = ?');
      whereParams.push(status);
    }

    if (search) {
      whereClauses.push('(c.name LIKE ? OR c.description LIKE ?)');
      whereParams.push(`%${search}%`, `%${search}%`);
    }

    const whereSql = whereClauses.join(' AND ');

    // Aggregate overall KPI metrics
    const totals = await queryOne<any>(
      `SELECT 
         COUNT(*) as total_campaigns,
         COALESCE(SUM(total_recipients), 0) as total_recipients,
         COALESCE(SUM(sent_count), 0) as total_sent,
         COALESCE(SUM(delivered_count), 0) as total_delivered,
         COALESCE(SUM(read_count), 0) as total_read,
         COALESCE(SUM(failed_count), 0) as total_failed
       FROM campaigns
       WHERE tenant_id = ?`,
      [user.tenant_id]
    );

    // Fetch campaigns
    const rows = await query<any>(
      `SELECT c.*, t.name as template_name, t.category as template_category
       FROM campaigns c
       LEFT JOIN templates t ON c.template_id = t.id
       WHERE ${whereSql}
       ORDER BY c.created_at DESC`,
      whereParams
    );

    const campaigns = rows.map((r) => {
      const templateParams = parseJson(r.template_params, {});
      const targetIds = parseJson(r.target_ids, []);

      return {
        id: r.id,
        tenant_id: r.tenant_id,
        name: r.name,
        description: r.description || '',
        template_id: r.template_id,
        template_name: r.template_name || `Template #${r.template_id}`,
        template_category: r.template_category || 'marketing',
        template_params: templateParams,
        target_type: r.target_type || 'all',
        target_ids: targetIds,
        status: r.status,
        scheduled_at: toIsoString(r.scheduled_at),
        started_at: toIsoString(r.started_at),
        completed_at: toIsoString(r.completed_at),
        total_recipients: Number(r.total_recipients) || 0,
        sent_count: Number(r.sent_count) || 0,
        delivered_count: Number(r.delivered_count) || 0,
        read_count: Number(r.read_count) || 0,
        failed_count: Number(r.failed_count) || 0,
        created_at: toIsoString(r.created_at),
        updated_at: toIsoString(r.updated_at),
      };
    });

    return NextResponse.json({
      campaigns,
      total: campaigns.length,
      metrics: {
        total_campaigns: Number(totals?.total_campaigns) || 0,
        total_recipients: Number(totals?.total_recipients) || 0,
        total_sent: Number(totals?.total_sent) || 0,
        total_delivered: Number(totals?.total_delivered) || 0,
        total_read: Number(totals?.total_read) || 0,
        total_failed: Number(totals?.total_failed) || 0,
      },
    });
  } catch (error: any) {
    console.error('Fetch campaigns error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json();
    const {
      name,
      description,
      template_id,
      template_params,
      media_header,
      target_type,
      target_ids,
      scheduled_at,
      send_now,
    } = body;

    if (!name || !name.trim()) {
      return NextResponse.json(
        { errors: { name: ['Campaign name is required.'] } },
        { status: 422 }
      );
    }

    if (!template_id) {
      return NextResponse.json(
        { errors: { template_id: ['Please select a WhatsApp template.'] } },
        { status: 422 }
      );
    }

    // Verify template exists
    const template = await queryOne<any>(
      'SELECT * FROM templates WHERE id = ?',
      [template_id]
    );

    if (!template) {
      return NextResponse.json(
        { errors: { template_id: ['Selected template does not exist.'] } },
        { status: 422 }
      );
    }

    const cleanTargetType = ['all', 'groups', 'tags', 'contacts'].includes(target_type)
      ? target_type
      : 'all';

    const cleanTargetIds: number[] = Array.isArray(target_ids)
      ? target_ids.map(Number).filter(Boolean)
      : [];

    // Calculate eligible audience recipients (exclude opted-out contacts)
    let audienceSql =
      "SELECT DISTINCT c.id, c.name, c.phone FROM contacts c WHERE c.tenant_id = ? AND COALESCE(c.opt_in_status, 'opted_in') != 'opted_out'";
    const audienceParams: any[] = [user.tenant_id];

    if (cleanTargetType === 'groups' && cleanTargetIds.length > 0) {
      audienceSql += ` AND EXISTS (SELECT 1 FROM contact_group_members cgm WHERE cgm.contact_id = c.id AND cgm.group_id IN (${cleanTargetIds.map(() => '?').join(',')}))`;
      audienceParams.push(...cleanTargetIds);
    } else if (cleanTargetType === 'tags' && cleanTargetIds.length > 0) {
      audienceSql += ` AND EXISTS (SELECT 1 FROM contact_tags ct WHERE ct.contact_id = c.id AND ct.tag_id IN (${cleanTargetIds.map(() => '?').join(',')}))`;
      audienceParams.push(...cleanTargetIds);
    } else if (cleanTargetType === 'contacts' && cleanTargetIds.length > 0) {
      audienceSql += ` AND c.id IN (${cleanTargetIds.map(() => '?').join(',')})`;
      audienceParams.push(...cleanTargetIds);
    }

    const targetRecipients = await query<any>(audienceSql, audienceParams);
    const audienceCount = targetRecipients.length;

    let initialStatus = 'draft';
    if (send_now) {
      initialStatus = 'processing';
    } else if (scheduled_at) {
      initialStatus = 'scheduled';
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const storedParams: Record<string, any> = {
      ...(template_params || {}),
      ...(media_header ? { __media_header: media_header } : {}),
    };

    const res = await execute(
      `INSERT INTO campaigns 
       (tenant_id, name, description, template_id, template_params, target_type, target_ids, status, scheduled_at, started_at, total_recipients, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.tenant_id,
        name.trim(),
        description ? description.trim() : null,
        template_id,
        JSON.stringify(storedParams),
        cleanTargetType,
        JSON.stringify(cleanTargetIds),
        initialStatus,
        scheduled_at ? new Date(scheduled_at).toISOString().slice(0, 19).replace('T', ' ') : null,
        send_now ? nowStr : null,
        audienceCount,
        nowStr,
        nowStr,
      ]
    );

    const campaignId = res.insertId;

    // If send_now is true, execute dispatch immediately
    if (send_now && audienceCount > 0) {
      await executeCampaignDispatch(campaignId, user, template, storedParams, targetRecipients);
    }

    return NextResponse.json(
      {
        message: send_now
          ? `Campaign "${name}" created and dispatched to ${audienceCount} recipients.`
          : scheduled_at
          ? `Campaign "${name}" scheduled for ${scheduled_at}.`
          : `Campaign "${name}" saved as draft.`,
        campaign_id: campaignId,
        total_recipients: audienceCount,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create campaign error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
