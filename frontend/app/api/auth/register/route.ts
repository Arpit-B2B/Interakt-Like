import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { queryOne, execute, withTransaction } from '@/lib/server/db';
import { hashPassword, createSanctumToken } from '@/lib/server/auth';
import { ensureDefaultDepartments } from '@/lib/server/departments';
import { APP_TIMEZONE } from '@/lib/timezone';

function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w\-]+/g, '')
    .replace(/\-\-+/g, '-');
}

export async function POST(request: Request) {
  try {
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.ALLOW_PUBLIC_REGISTRATION !== 'true'
    ) {
      return NextResponse.json(
        { message: 'Public registration is disabled in production. Contact your workspace administrator.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { company_name, industry, name, email, password } = body;

    if (!company_name || !name || !email || !password) {
      return NextResponse.json(
        { errors: { email: ['Company name, user name, email, and password are required.'] } },
        { status: 422 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { errors: { password: ['The password must be at least 8 characters.'] } },
        { status: 422 }
      );
    }

    // Check unique email
    const existing = await queryOne('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      return NextResponse.json(
        { errors: { email: ['The email has already been taken.'] } },
        { status: 422 }
      );
    }

    let baseSlug = slugify(company_name);
    const existingSlug = await queryOne('SELECT id FROM tenants WHERE slug = ?', [baseSlug]);
    if (existingSlug) {
      baseSlug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const hashedPassword = await hashPassword(password);
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const trialEnds = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');

    const defaultSettings = JSON.stringify({
      logo_url: null,
      currency: 'INR',
      timezone: APP_TIMEZONE,
      support_email: email,
      support_phone: null,
      allow_phone_search: true,
    });

    const defaultPermissions = JSON.stringify([
      'view_all_chats',
      'manage_contacts',
      'delete_contacts',
      'manage_team',
      'manage_settings',
      'send_templates',
      'view_reports',
    ]);

    const result = await withTransaction(async (conn) => {
      // 1. Create tenant
      const [tenantRes]: any = await conn.execute(
        `INSERT INTO tenants (name, slug, industry, status, settings, trial_ends_at, created_at, updated_at)
         VALUES (?, ?, ?, 'active', ?, ?, ?, ?)`,
        [company_name, baseSlug, industry || 'General', defaultSettings, trialEnds, now, now]
      );
      const tenantId = tenantRes.insertId;

      // 2. Attach default starter plan subscription
      const [planRows]: any = await conn.execute(
        "SELECT id FROM plans WHERE slug = 'starter' OR slug = 'free' LIMIT 1"
      );
      let planId = planRows.length > 0 ? planRows[0].id : null;

      if (!planId) {
        const [newPlanRes]: any = await conn.execute(
          `INSERT INTO plans (name, slug, price, price_yearly, billing_cycle, max_users, max_contacts, max_messages, has_campaigns, has_ai, has_reports, created_at, updated_at)
           VALUES ('Starter Plan', 'starter', 2499, 23990, 'monthly', 5, 2500, 10000, 1, 0, 1, ?, ?)`,
          [now, now]
        );
        planId = newPlanRes.insertId;
      }

      await conn.execute(
        `INSERT INTO subscriptions (tenant_id, plan_id, status, billing_cycle, starts_at, trial_ends_at, created_at, updated_at)
         VALUES (?, ?, 'trialing', 'monthly', ?, ?, ?, ?)`,
        [tenantId, planId, now, trialEnds, now, now]
      );

      // 4. Create Tenant Admin
      const [userRes]: any = await conn.execute(
        `INSERT INTO users (tenant_id, name, email, password, role, status, permissions, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'tenant_admin', 'active', ?, ?, ?)`,
        [tenantId, name, email, hashedPassword, defaultPermissions, now, now]
      );
      const userId = userRes.insertId;

      return { tenantId, userId, baseSlug };
    });

    const token = await createSanctumToken(result.userId);
    await ensureDefaultDepartments(result.tenantId);

    return NextResponse.json(
      {
        message: 'Workspace and admin account registered successfully',
        token,
        user: {
          id: result.userId,
          name,
          email,
          role: 'tenant_admin',
          permissions: [
            'view_all_chats',
            'manage_contacts',
            'delete_contacts',
            'manage_team',
            'manage_settings',
            'send_templates',
            'view_reports',
          ],
          tenant_id: result.tenantId,
          tenant_name: company_name,
        },
        tenant: {
          id: result.tenantId,
          name: company_name,
          slug: result.baseSlug,
          settings: JSON.parse(defaultSettings),
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Registration error:', error);
    return NextResponse.json({ message: error.message || 'Registration failed' }, { status: 500 });
  }
}
