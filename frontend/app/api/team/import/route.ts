import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { requireAuth, isSystemAdmin, hashPassword } from '@/lib/server/auth';
import { query, withTransaction } from '@/lib/server/db';
import { ensureDefaultDepartments } from '@/lib/server/departments';
import { isManagerExemptRole } from '@/lib/department';
import { toUtcSqlDatetime } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

function normalizeCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function parseBoolFlag(val: unknown, defaultVal = 1): number {
  const s = normalizeCell(val).toLowerCase();
  if (!s) return defaultVal;
  if (s === '0' || s === 'false' || s === 'no' || s === 'off') return 0;
  return 1;
}

export async function POST(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (!isSystemAdmin(user)) {
      return NextResponse.json(
        { message: 'Forbidden: Only System Admin can bulk import team members.' },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ message: 'Please upload an Excel or CSV file.' }, { status: 422 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(Buffer.from(arrayBuffer), { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return NextResponse.json({ message: 'Uploaded workbook has no sheets.' }, { status: 422 });
    }

    const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(
      workbook.Sheets[firstSheetName],
      { defval: '' }
    );

    if (rawRows.length === 0) {
      return NextResponse.json(
        { message: 'No data rows found in the uploaded file.' },
        { status: 422 }
      );
    }

    await ensureDefaultDepartments(user.tenant_id);

    const teams = await query<{ id: number; name: string }>(
      'SELECT id, name FROM teams WHERE tenant_id = ?',
      [user.tenant_id]
    );
    const teamByName = new Map<string, number>();
    for (const t of teams) {
      teamByName.set(t.name.trim().toLowerCase(), Number(t.id));
    }

    const roles = await query<{ id: number; name: string }>(
      'SELECT id, name FROM roles WHERE tenant_id = ? OR tenant_id IS NULL',
      [user.tenant_id]
    );
    const roleByName = new Map<string, { id: number; name: string }>();
    for (const r of roles) {
      roleByName.set(r.name.trim().toLowerCase(), { id: Number(r.id), name: r.name });
    }

    const existingUsers = await query<{ id: number; email: string }>(
      'SELECT id, email FROM users WHERE tenant_id = ?',
      [user.tenant_id]
    );
    const emailToUserId = new Map<string, number>();
    for (const u of existingUsers) {
      if (u.email) {
        emailToUserId.set(u.email.trim().toLowerCase(), Number(u.id));
      }
    }

    const nowStr = toUtcSqlDatetime();
    const passwordHashCache = new Map<string, string>();
    passwordHashCache.set('Welcome@123', await hashPassword('Welcome@123'));

    const getPasswordHash = async (rawPwd: string) => {
      const key = rawPwd && rawPwd.length >= 8 ? rawPwd : 'Welcome@123';
      let cached = passwordHashCache.get(key);
      if (!cached) {
        cached = await hashPassword(key);
        passwordHashCache.set(key, cached);
      }
      return cached;
    };

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors: Array<{ row: number; email?: string; error: string }> = [];
    const pass2Links: Array<{ rowNum: number; userId: number; email: string; roleName: string; managerEmail: string }> = [];

    await withTransaction(async (conn) => {
      // Pass 1: Create or update all users
      for (let i = 0; i < rawRows.length; i++) {
        const rowNum = i + 2;
        const raw = rawRows[i];

        // Support case-insensitive headers
        const getField = (...keys: string[]) => {
          for (const k of keys) {
            if (raw[k] !== undefined) return normalizeCell(raw[k]);
            const foundKey = Object.keys(raw).find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
            if (foundKey) return normalizeCell(raw[foundKey]);
          }
          return '';
        };

        const name = getField('name', 'full_name', 'full name');
        const email = getField('email', 'company_email', 'company email').toLowerCase();
        const phone = getField('phone', 'mobile') || null;
        const rawPassword = getField('password', 'temporary_password');
        const department = getField('department', 'team');
        const roleInput = getField('role');
        const managerEmail = getField('manager_email', 'manager email').toLowerCase();
        const canSendCampaignsRaw = getField('can_send_campaigns');
        const statusInput = getField('status').toLowerCase();

        if (!name || !email) {
          skipped++;
          errors.push({ row: rowNum, email: email || undefined, error: 'Name and email are required.' });
          continue;
        }

        const matchedRole = roleByName.get(roleInput.toLowerCase());
        if (!matchedRole) {
          skipped++;
          errors.push({
            row: rowNum,
            email,
            error: `Role "${roleInput || '(empty)'}" was not found in workspace roles.`,
          });
          continue;
        }

        const teamId = department ? teamByName.get(department.toLowerCase()) ?? null : null;
        const status = statusInput === 'inactive' ? 'inactive' : 'active';
        const canSendCampaigns =
          matchedRole.name === 'System Admin' ? 1 : parseBoolFlag(canSendCampaignsRaw, 1);

        const existingId = emailToUserId.get(email);
        if (existingId) {
          await conn.execute(
            `UPDATE users
             SET name = ?, phone = ?, team_id = ?, role_id = ?, role = ?, status = ?, can_send_campaigns = ?, updated_at = ?
             WHERE id = ? AND tenant_id = ?`,
            [
              name,
              phone,
              teamId,
              matchedRole.id,
              matchedRole.name,
              status,
              canSendCampaigns,
              nowStr,
              existingId,
              user.tenant_id,
            ]
          );
          await conn.execute('DELETE FROM user_roles WHERE user_id = ?', [existingId]);
          await conn.execute('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [
            existingId,
            matchedRole.id,
          ]);
          updated++;
          pass2Links.push({
            rowNum,
            userId: existingId,
            email,
            roleName: matchedRole.name,
            managerEmail,
          });
        } else {
          const pwdHash = await getPasswordHash(rawPassword);

          const [res]: any = await conn.execute(
            `INSERT INTO users (tenant_id, team_id, manager_id, role_id, name, email, password, role, status, can_send_campaigns, phone, created_at, updated_at)
             VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              user.tenant_id,
              teamId,
              matchedRole.id,
              name,
              email,
              pwdHash,
              matchedRole.name,
              status,
              canSendCampaigns,
              phone,
              nowStr,
              nowStr,
            ]
          );
          const newId = Number(res.insertId);
          await conn.execute('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [
            newId,
            matchedRole.id,
          ]);
          emailToUserId.set(email, newId);
          created++;
          pass2Links.push({
            rowNum,
            userId: newId,
            email,
            roleName: matchedRole.name,
            managerEmail,
          });
        }
      }

      // Pass 2: Link manager_id
      for (const item of pass2Links) {
        if (isManagerExemptRole(item.roleName)) {
          await conn.execute('UPDATE users SET manager_id = NULL WHERE id = ?', [item.userId]);
          continue;
        }
        if (!item.managerEmail) {
          continue;
        }
        const mgrId = emailToUserId.get(item.managerEmail);
        if (!mgrId) {
          errors.push({
            row: item.rowNum,
            email: item.email,
            error: `Manager email "${item.managerEmail}" was not found; user saved without manager.`,
          });
          continue;
        }
        if (mgrId === item.userId) {
          errors.push({
            row: item.rowNum,
            email: item.email,
            error: 'User cannot be their own manager; skipped manager_id.',
          });
          continue;
        }
        await conn.execute('UPDATE users SET manager_id = ? WHERE id = ?', [mgrId, item.userId]);
      }
    });

    return NextResponse.json({
      total: rawRows.length,
      created,
      updated,
      skipped,
      errors,
    });
  } catch (error: any) {
    console.error('Team bulk import error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

