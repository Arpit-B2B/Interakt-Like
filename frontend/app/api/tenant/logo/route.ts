import path from 'path';
import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, execute, parseJson } from '@/lib/server/db';
import { MediaUploadValidationError, processAndSaveUploadedMedia } from '@/lib/server/media';
import { toUtcSqlDatetime } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

const ALLOWED_LOGO_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const ALLOWED_LOGO_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. Manage settings permission required.' },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { message: 'Please select a PNG, JPG, or WEBP logo image to upload.' },
        { status: 422 }
      );
    }

    const ext = path.extname(file.name || '').toLowerCase();
    const mime = (file.type || '').toLowerCase();
    if (!ALLOWED_LOGO_EXTS.has(ext) || (mime && !ALLOWED_LOGO_MIMES.has(mime))) {
      return NextResponse.json(
        { message: 'Invalid logo format. Please upload a PNG, JPG, or WEBP image.' },
        { status: 422 }
      );
    }

    const saved = await processAndSaveUploadedMedia({
      file,
      tenantId: user.tenant_id,
      folder: 'logos',
      expectedType: 'IMAGE',
    });

    const tenant = await queryOne<any>('SELECT id, settings FROM tenants WHERE id = ?', [user.tenant_id]);
    if (!tenant) {
      return NextResponse.json({ message: 'Tenant not found.' }, { status: 404 });
    }

    const currentSettings = parseJson<Record<string, any>>(tenant.settings, {});
    const updatedSettings = {
      ...currentSettings,
      logo_url: saved.file_path,
    };

    await execute(
      'UPDATE tenants SET settings = ?, updated_at = ? WHERE id = ?',
      [JSON.stringify(updatedSettings), toUtcSqlDatetime(), tenant.id]
    );

    return NextResponse.json({
      message: 'Company logo uploaded and applied successfully.',
      logo_url: saved.file_path,
      file_name: saved.file_name,
      file_size: saved.file_size,
    });
  } catch (error: any) {
    if (error instanceof MediaUploadValidationError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    console.error('Upload company logo error:', error);
    return NextResponse.json({ message: error.message || 'Failed to upload logo.' }, { status: 500 });
  }
}
