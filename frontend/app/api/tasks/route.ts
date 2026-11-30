import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const searchParams = request.nextUrl.searchParams;
    const status = searchParams.get('status');
    const type = searchParams.get('type');

    const whereClauses: string[] = ['t.tenant_id = ?'];
    const whereParams: any[] = [user.tenant_id];

    if (status) {
      whereClauses.push('t.status = ?');
      whereParams.push(status);
    }

    if (type) {
      whereClauses.push('t.type = ?');
      whereParams.push(type);
    }

    const tasks = await query<any>(
      `SELECT t.*, 
              c.id as c_id, c.name as c_name, c.phone as c_phone,
              d.id as d_id, d.title as d_title,
              u.id as u_id, u.name as u_name
       FROM tasks t
       LEFT JOIN contacts c ON t.contact_id = c.id
       LEFT JOIN deals d ON t.deal_id = d.id
       LEFT JOIN users u ON t.assigned_user_id = u.id
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY t.due_date ASC`,
      whereParams
    );

    const data = tasks.map((t) => ({
      id: t.id,
      tenant_id: t.tenant_id,
      contact_id: t.contact_id,
      deal_id: t.deal_id,
      assigned_user_id: t.assigned_user_id,
      title: t.title,
      type: t.type,
      due_date: toIsoString(t.due_date),
      priority: t.priority,
      status: t.status,
      description: t.description,
      created_at: toIsoString(t.created_at),
      contact: t.c_id ? { id: t.c_id, name: t.c_name, phone: t.c_phone } : null,
      deal: t.d_id ? { id: t.d_id, title: t.d_title } : null,
      assignedUser: t.u_id ? { id: t.u_id, name: t.u_name } : null,
    }));

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Tasks index error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json();
    const { title, type, contact_id, deal_id, assigned_user_id, due_date, priority, description } = body;

    if (!title || !type) {
      return NextResponse.json(
        { errors: { title: ['Title and type are required.'] } },
        { status: 422 }
      );
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const res = await execute(
      `INSERT INTO tasks (tenant_id, title, type, contact_id, deal_id, assigned_user_id, due_date, priority, status, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      [
        user.tenant_id,
        title,
        type,
        contact_id ?? null,
        deal_id ?? null,
        assigned_user_id ?? user.id,
        due_date ?? null,
        priority ?? 'medium',
        description ?? null,
        nowStr,
        nowStr,
      ]
    );

    const taskId = res.insertId;

    const task = await queryOne<any>(
      `SELECT t.*, 
              c.id as c_id, c.name as c_name, c.phone as c_phone,
              d.id as d_id, d.title as d_title,
              u.id as u_id, u.name as u_name
       FROM tasks t
       LEFT JOIN contacts c ON t.contact_id = c.id
       LEFT JOIN deals d ON t.deal_id = d.id
       LEFT JOIN users u ON t.assigned_user_id = u.id
       WHERE t.id = ?`,
      [taskId]
    );

    return NextResponse.json(
      {
        message: 'Task scheduled successfully',
        data: {
          ...task,
          due_date: toIsoString(task.due_date),
          created_at: toIsoString(task.created_at),
          contact: task.c_id ? { id: task.c_id, name: task.c_name, phone: task.c_phone } : null,
          deal: task.d_id ? { id: task.d_id, title: task.d_title } : null,
          assignedUser: task.u_id ? { id: task.u_id, name: task.u_name } : null,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create task error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
