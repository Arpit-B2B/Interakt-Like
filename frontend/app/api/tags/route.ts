import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const search = request.nextUrl.searchParams.get('search')?.trim();

    let sql = `
      SELECT t.id, t.tenant_id, t.name, t.color, t.created_at, t.updated_at,
             (SELECT COUNT(DISTINCT ct.contact_id)
              FROM contact_tags ct
              WHERE ct.tag_id = t.id AND ct.tenant_id = t.tenant_id) as contact_count
      FROM tags t
      WHERE t.tenant_id = ?
    `;
    const params: any[] = [user.tenant_id];

    if (search) {
      sql += ' AND t.name LIKE ?';
      params.push(`%${search}%`);
    }

    sql += ' ORDER BY t.name ASC';

    const rows = await query<any>(sql, params);

    const tags = rows.map((r) => ({
      id: r.id,
      tenant_id: r.tenant_id,
      name: r.name,
      color: r.color || '#10B981',
      contact_count: Number(r.contact_count) || 0,
      created_at: toIsoString(r.created_at),
      updated_at: toIsoString(r.updated_at),
    }));

    return NextResponse.json({
      tags,
      data: tags,
      total: tags.length,
    });
  } catch (error: any) {
    console.error('Fetch tags error:', error);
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
    if (!hasPermission(user, 'manage_contacts')) {
      return NextResponse.json(
        { message: 'Unauthorized: Permission "manage_contacts" required to create tags.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { name, color } = body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json(
        { errors: { name: ['Tag name is required.'] } },
        { status: 422 }
      );
    }

    const cleanName = name.trim();
    const cleanColor = typeof color === 'string' && color.trim() ? color.trim() : '#10B981';

    const existing = await queryOne<any>(
      'SELECT id FROM tags WHERE tenant_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
      [user.tenant_id, cleanName]
    );

    if (existing) {
      return NextResponse.json(
        { errors: { name: ['A tag with this name already exists.'] } },
        { status: 422 }
      );
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const res = await execute(
      'INSERT INTO tags (tenant_id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [user.tenant_id, cleanName, cleanColor, nowStr, nowStr]
    );

    const created = await queryOne<any>('SELECT * FROM tags WHERE id = ?', [res.insertId]);
    const tag = {
      id: created.id,
      tenant_id: created.tenant_id,
      name: created.name,
      color: created.color || '#10B981',
      contact_count: 0,
      created_at: toIsoString(created.created_at),
      updated_at: toIsoString(created.updated_at),
    };

    return NextResponse.json(
      {
        message: 'Tag created successfully',
        tag,
        data: tag,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create tag error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
