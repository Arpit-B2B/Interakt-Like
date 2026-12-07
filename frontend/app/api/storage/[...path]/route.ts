import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { inferMediaMimeType } from '@/lib/server/whatsapp';

export const dynamic = 'force-dynamic';

const STORAGE_ROOT = path.resolve(process.cwd(), 'public', 'storage');

function resolveSafeStoragePath(segments: string[] | undefined): string | null {
  if (!Array.isArray(segments) || segments.length === 0) {
    return null;
  }

  for (const seg of segments) {
    if (
      !seg ||
      seg === '.' ||
      seg === '..' ||
      seg.includes('/') ||
      seg.includes('\\') ||
      seg.includes('\0')
    ) {
      return null;
    }
  }

  const resolved = path.resolve(STORAGE_ROOT, ...segments);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

export async function GET(
  request: NextRequest,
  { params }: { params: { path?: string[] } }
) {
  try {
    const filePath = resolveSafeStoragePath(params.path);
    if (!filePath) {
      return NextResponse.json({ message: 'Invalid storage path.' }, { status: 400 });
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      return NextResponse.json({ message: 'File not found.' }, { status: 404 });
    }

    if (!stat.isFile()) {
      return NextResponse.json({ message: 'File not found.' }, { status: 404 });
    }

    const mimeType = inferMediaMimeType(filePath);
    const totalSize = stat.size;
    const baseHeaders: Record<string, string> = {
      'Content-Type': mimeType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    };

    const rangeHeader = request.headers.get('range');
    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const [startRaw, endRaw] = rangeHeader.replace(/^bytes=/, '').split('-');
      const start = startRaw ? Number.parseInt(startRaw, 10) : 0;
      const end = endRaw ? Math.min(Number.parseInt(endRaw, 10), totalSize - 1) : totalSize - 1;

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end < start ||
        start >= totalSize
      ) {
        return new NextResponse(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${totalSize}` },
        });
      }

      const chunkSize = end - start + 1;
      const fileHandle = await fs.promises.open(filePath, 'r');
      const chunkBuffer = Buffer.alloc(chunkSize);
      try {
        await fileHandle.read(chunkBuffer, 0, chunkSize, start);
      } finally {
        await fileHandle.close();
      }

      return new NextResponse(new Uint8Array(chunkBuffer), {
        status: 206,
        headers: {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${totalSize}`,
          'Content-Length': String(chunkSize),
        },
      });
    }

    const fileBuffer = await fs.promises.readFile(filePath);
    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(totalSize),
      },
    });
  } catch (err: unknown) {
    console.error('Storage GET error:', err);
    return NextResponse.json(
      { message: err instanceof Error ? err.message : 'Failed to read file.' },
      { status: 500 }
    );
  }
}
