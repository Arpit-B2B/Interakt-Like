import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';
import {
  MediaUploadValidationError,
  getPublicStorageRoot,
  processAndSaveUploadedMedia,
} from '@/lib/server/media';
import { APP_TIMEZONE, toUtcSqlDatetime } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

const ALLOWED_LOGO_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/x-png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/webp': '.webp',
};

function resolveLogoFileName(rawName: string | undefined, mime: string): string | null {
  const rawExt = path.extname(rawName || '').toLowerCase();
  const normalizedMime = mime.split(';')[0].trim().toLowerCase();
  const mappedExt = MIME_TO_EXT[normalizedMime];

  if (rawExt && !ALLOWED_LOGO_EXTS.has(rawExt)) {
    return null;
  }
  if (normalizedMime && !mappedExt) {
    return null;
  }

  const ext = rawExt || mappedExt;
  if (!ext) {
    return null;
  }

  const base = rawName ? path.basename(rawName, path.extname(rawName)) : 'logo';
  return `${base || 'logo'}${ext}`;
}

async function unlinkPreviousLocalLogo(
  previousLogoUrl: unknown,
  tenantId: number,
  keepFilePath?: string
): Promise<void> {
  if (typeof previousLogoUrl !== 'string' || !previousLogoUrl.trim()) {
    return;
  }

  const cleanUrl = previousLogoUrl.trim().split('?')[0].split('#')[0];
  const normalizedPrefix = cleanUrl.startsWith('/api/storage/')
    ? cleanUrl.slice('/api'.length)
    : cleanUrl;

  const expectedPrefix = `/storage/logos/${tenantId}/`;
  if (!normalizedPrefix.startsWith(expectedPrefix)) {
    return;
  }
  if (keepFilePath && normalizedPrefix === keepFilePath.split('?')[0]) {
    return;
  }

  const tenantLogosRoot = path.resolve(getPublicStorageRoot(), 'logos', String(tenantId));
  const relUnderLogos = normalizedPrefix.slice(expectedPrefix.length);
  const segments = relUnderLogos.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === '.' || s === '..' || s.includes('\\'))) {
    return;
  }

  const resolved = path.resolve(tenantLogosRoot, ...segments);
  if (!resolved.startsWith(tenantLogosRoot + path.sep)) {
    return;
  }

  await fs.promises.unlink(resolved).catch(() => {});
}

interface TenantRow {
  id: number;
  name: string;
  slug: string;
  industry: string | null;
  status: string;
  trial_ends_at: string | Date | null;
  settings: unknown;
}

function formatTenantPayload(tenantRow: TenantRow, settings: Record<string, unknown>) {
  return {
    id: tenantRow.id,
    name: tenantRow.name,
    slug: tenantRow.slug,
    industry: tenantRow.industry,
    status: tenantRow.status,
    trial_ends_at: toIsoString(tenantRow.trial_ends_at),
    settings: {
      ...settings,
      timezone: APP_TIMEZONE,
    },
  };
}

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
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');

    if (
      !file ||
      typeof file !== 'object' ||
      typeof (file as Blob).arrayBuffer !== 'function' ||
      (file as Blob).size === 0
    ) {
      return NextResponse.json(
        { message: 'Please select a PNG, JPG, or WEBP logo image to upload.' },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    const blob = file as Blob & { name?: string };
    const mime = (blob.type || '').toLowerCase();
    const resolvedFileName = resolveLogoFileName(blob.name, mime);
    if (!resolvedFileName) {
      return NextResponse.json(
        { message: 'Invalid logo format. Please upload a PNG, JPG, or WEBP image.' },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    const saved = await processAndSaveUploadedMedia({
      file: blob,
      tenantId: user.tenant_id,
      folder: 'logos',
      expectedType: 'IMAGE',
      fileNameOverride: resolvedFileName,
    });

    const tenant = await queryOne<TenantRow>(
      'SELECT id, name, slug, industry, status, trial_ends_at, settings FROM tenants WHERE id = ?',
      [user.tenant_id]
    );
    if (!tenant) {
      return NextResponse.json({ message: 'Tenant not found.' }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const currentSettings = parseJson<Record<string, unknown>>(tenant.settings, {});
    const versionedLogoUrl = `${saved.file_path}?v=${Date.now()}`;
    const updatedSettings = {
      ...currentSettings,
      logo_url: versionedLogoUrl,
    };

    await execute(
      'UPDATE tenants SET settings = ?, updated_at = ? WHERE id = ?',
      [JSON.stringify(updatedSettings), toUtcSqlDatetime(), tenant.id]
    );

    await unlinkPreviousLocalLogo(currentSettings.logo_url, tenant.id, saved.file_path);

    return NextResponse.json(
      {
        message: 'Company logo uploaded and applied successfully.',
        logo_url: versionedLogoUrl,
        file_name: saved.file_name,
        file_size: saved.file_size,
        tenant: formatTenantPayload(tenant, updatedSettings),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    if (error instanceof MediaUploadValidationError) {
      return NextResponse.json(
        { message: error.message },
        { status: error.status, headers: NO_STORE_HEADERS }
      );
    }
    console.error('Upload company logo error:', error);
    const message = error instanceof Error ? error.message : 'Failed to upload logo.';
    return NextResponse.json(
      { message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. Manage settings permission required.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const tenant = await queryOne<TenantRow>(
      'SELECT id, name, slug, industry, status, trial_ends_at, settings FROM tenants WHERE id = ?',
      [user.tenant_id]
    );
    if (!tenant) {
      return NextResponse.json({ message: 'Tenant not found.' }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const currentSettings = parseJson<Record<string, unknown>>(tenant.settings, {});
    const updatedSettings = {
      ...currentSettings,
      logo_url: null,
    };

    await execute(
      'UPDATE tenants SET settings = ?, updated_at = ? WHERE id = ?',
      [JSON.stringify(updatedSettings), toUtcSqlDatetime(), tenant.id]
    );

    await unlinkPreviousLocalLogo(currentSettings.logo_url, tenant.id);

    return NextResponse.json(
      {
        message: 'Company logo removed successfully.',
        logo_url: null,
        tenant: formatTenantPayload(tenant, updatedSettings),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('Delete company logo error:', error);
    const message = error instanceof Error ? error.message : 'Failed to remove logo.';
    return NextResponse.json(
      { message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
