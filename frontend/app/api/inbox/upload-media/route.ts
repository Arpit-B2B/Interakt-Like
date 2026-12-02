import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { MediaUploadValidationError, processAndSaveUploadedMedia } from '@/lib/server/media';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const formData = await request.formData();
    const file = (formData.get('file') as File) || null;
    const expectedTypeRaw = formData.get('expected_type')
      ? String(formData.get('expected_type'))
      : null;

    const result = await processAndSaveUploadedMedia({
      file,
      tenantId: user.tenant_id,
      folder: 'attachments',
      expectedType: expectedTypeRaw,
      allowAudio: true,
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    if (err instanceof MediaUploadValidationError) {
      return NextResponse.json({ message: err.message }, { status: err.status });
    }
    console.error('Inbox upload-media error:', err);
    return NextResponse.json({ message: err.message || 'Failed to upload media' }, { status: 500 });
  }
}
