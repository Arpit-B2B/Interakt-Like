import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { requireAuth } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

const MAX_BYTES_BY_TYPE: Record<string, number> = {
  IMAGE: 5 * 1024 * 1024, // 5 MB (Meta limit)
  VIDEO: 16 * 1024 * 1024, // 16 MB (Meta limit)
  DOCUMENT: 25 * 1024 * 1024, // 25 MB practical upload limit
};

function inferMediaType(mime: string, fileName: string): 'IMAGE' | 'VIDEO' | 'DOCUMENT' {
  const lowerMime = mime.toLowerCase();
  const ext = path.extname(fileName).toLowerCase();
  if (lowerMime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    return 'IMAGE';
  }
  if (lowerMime.startsWith('video/') || ['.mp4', '.3gp'].includes(ext)) {
    return 'VIDEO';
  }
  return 'DOCUMENT';
}

export async function POST(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const formData = await request.formData();
    const file = (formData.get('file') as File) || null;
    const expectedTypeRaw = String(formData.get('expected_type') || '').toUpperCase();

    if (!file || file.size === 0) {
      return NextResponse.json({ message: 'Please choose a file to upload.' }, { status: 422 });
    }

    const origName = file.name || 'attachment';
    const mime = file.type || 'application/octet-stream';
    const detectedType = inferMediaType(mime, origName);

    if (expectedTypeRaw && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(expectedTypeRaw)) {
      if (expectedTypeRaw !== detectedType) {
        return NextResponse.json(
          {
            message: `Invalid file type for ${expectedTypeRaw} template header. Please upload a valid ${expectedTypeRaw.toLowerCase()} file.`,
          },
          { status: 422 }
        );
      }
    }

    const maxBytes = MAX_BYTES_BY_TYPE[detectedType] || 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      return NextResponse.json(
        {
          message: `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max allowed for ${detectedType} is ${Math.round(maxBytes / (1024 * 1024))} MB.`,
        },
        { status: 422 }
      );
    }

    const now = new Date();
    const year = now.getUTCFullYear();
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const relDir = path.join('storage', 'campaigns', String(user.tenant_id), String(year), month);
    const publicDir = path.join(process.cwd(), 'public', relDir);

    await fs.promises.mkdir(publicDir, { recursive: true });

    const safeBase = path.basename(origName).replace(/[^a-zA-Z0-9.\-_]/g, '_') || 'file';
    const randomPrefix = crypto.randomBytes(4).toString('hex');
    const fileName = `${randomPrefix}_${safeBase}`;
    const fullPath = path.join(publicDir, fileName);

    const arrayBuffer = await file.arrayBuffer();
    await fs.promises.writeFile(fullPath, Buffer.from(arrayBuffer));

    const publicPath = `/${relDir.replace(/\\/g, '/')}/${fileName}`;

    return NextResponse.json({
      success: true,
      file_name: origName,
      file_path: publicPath,
      file_type: mime,
      file_size: file.size,
      media_type: detectedType,
    });
  } catch (err: any) {
    console.error('Campaign upload-media error:', err);
    return NextResponse.json({ message: err.message || 'Failed to upload media' }, { status: 500 });
  }
}
