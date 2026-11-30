import { NextResponse } from 'next/server';
import { requireAuth, verifyPassword, hashPassword } from '@/lib/server/auth';
import { queryOne, execute } from '@/lib/server/db';

export async function PUT(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json();
    const { name, email, phone, avatar, current_password, password } = body;

    if (!name || !email) {
      return NextResponse.json(
        { errors: { name: ['Name and email are required.'] } },
        { status: 422 }
      );
    }

    // Check unique email except this user
    const existing = await queryOne(
      'SELECT id FROM users WHERE email = ? AND id != ?',
      [email, user.id]
    );
    if (existing) {
      return NextResponse.json(
        { errors: { email: ['The email has already been taken.'] } },
        { status: 422 }
      );
    }

    // Password change check
    let newHashedPassword = null;
    if (password) {
      if (!current_password) {
        return NextResponse.json(
          { errors: { current_password: ['The current password is required to set a new password.'] } },
          { status: 422 }
        );
      }
      const dbUser = await queryOne<any>('SELECT password FROM users WHERE id = ?', [user.id]);
      if (!dbUser || !(await verifyPassword(current_password, dbUser.password))) {
        return NextResponse.json(
          { errors: { current_password: ['The current password entered is incorrect.'] } },
          { status: 422 }
        );
      }
      newHashedPassword = await hashPassword(password);
    }

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

    if (newHashedPassword) {
      await execute(
        'UPDATE users SET name = ?, email = ?, phone = ?, avatar = ?, password = ?, updated_at = ? WHERE id = ?',
        [name, email, phone ?? user.phone, avatar ?? user.avatar, newHashedPassword, now, user.id]
      );
    } else {
      await execute(
        'UPDATE users SET name = ?, email = ?, phone = ?, avatar = ?, updated_at = ? WHERE id = ?',
        [name, email, phone ?? user.phone, avatar ?? user.avatar, now, user.id]
      );
    }

    return NextResponse.json({
      message: 'Profile updated successfully',
      user: {
        id: user.id,
        name,
        email,
        role: user.role,
        status: user.status,
        avatar: avatar ?? user.avatar,
        phone: phone ?? user.phone,
        permissions: user.permissions || [],
        tenant_id: user.tenant_id,
      },
    });
  } catch (error: any) {
    console.error('Update profile error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
