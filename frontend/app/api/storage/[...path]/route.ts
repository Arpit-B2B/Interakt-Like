import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { inferMediaMimeType } from '@/lib/server/whatsapp';
import { getPublicStorageRoot } from '@/lib/server/media';

export const dynamic = 'force-dynamic';

function isUnsafeSegment(seg: string): boolean {
  return (
    !seg ||
    seg === '.' ||
    seg === '..' ||
    seg.includes('/') ||
    seg.includes('\\') ||
    seg.includes('\0')
  );
}

function resolveSafeStoragePath(segments: string[] | undefined): {
  filePath: string;
  decodedSegments: string[];
} | null {
  if (!Array.isArray(segments) || segments.length === 0) {
    return null;
  }

  const decodedSegments: string[] = [];
  for (const rawSeg of segments) {
    if (isUnsafeSegment(rawSeg)) {
      return null;
    }
    let decoded = rawSeg;
    try {
      decoded = decodeURIComponent(rawSeg);
    } catch {
      return null;
    }
    if (isUnsafeSegment(decoded)) {
      return null;
    }
    decodedSegments.push(decoded);
  }

  const storageRoot = path.resolve(getPublicStorageRoot());
  const resolved = path.resolve(storageRoot, ...decodedSegments);
  if (!resolved.startsWith(storageRoot + path.sep)) {
    return null;
  }
  return { filePath: resolved, decodedSegments };
}

function buildStorageHeaders(
  request: NextRequest,
  filePath: string,
  stat: fs.Stats,
  decodedSegments: string[]
): { baseHeaders: Record<string, string>; etag: string; isNoStore: boolean } {
  const mimeType = inferMediaMimeType(filePath);
  const etag = `"${stat.size}-${Math.trunc(stat.mtimeMs)}"`;
  const lastModified = stat.mtime.toUTCString();
  const isLogoAsset = decodedSegments[0] === 'logos';
  const hasVersionParam = request.nextUrl.searchParams.has('v');
  const isNoStore = isLogoAsset && !hasVersionParam;

  const baseHeaders: Record<string, string> = {
    'Content-Type': mimeType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': isNoStore
      ? 'no-store, no-cache, must-revalidate'
      : 'public, max-age=0, must-revalidate',
    ETag: etag,
    'Last-Modified': lastModified,
    'X-Content-Type-Options': 'nosniff',
  };

  return { baseHeaders, etag, isNoStore };
}

export async function HEAD(
  request: NextRequest,
  { params }: { params: { path?: string[] } }
) {
  try {
    const resolved = resolveSafeStoragePath(params.path);
    if (!resolved) {
      return new NextResponse(null, { status: 400 });
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(resolved.filePath);
    } catch {
      return new NextResponse(null, { status: 404 });
    }

    if (!stat.isFile()) {
      return new NextResponse(null, { status: 404 });
    }

    const { baseHeaders } = buildStorageHeaders(
      request,
      resolved.filePath,
      stat,
      resolved.decodedSegments
    );

    return new NextResponse(null, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(stat.size),
      },
    });
  } catch {
    return new NextResponse(null, { status: 500 });
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: { path?: string[] } }
) {
  try {
    const resolved = resolveSafeStoragePath(params.path);
    if (!resolved) {
      return NextResponse.json({ message: 'Invalid storage path.' }, { status: 400 });
    }

    const { filePath, decodedSegments } = resolved;

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      return NextResponse.json({ message: 'File not found.' }, { status: 404 });
    }

    if (!stat.isFile()) {
      return NextResponse.json({ message: 'File not found.' }, { status: 404 });
    }

    const totalSize = stat.size;
    const { baseHeaders, etag, isNoStore } = buildStorageHeaders(
      request,
      filePath,
      stat,
      decodedSegments
    );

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

    const ifNoneMatch = request.headers.get('if-none-match');
    if (
      !isNoStore &&
      ifNoneMatch &&
      ifNoneMatch
        .split(',')
        .some((tag) => tag.trim() === '*' || tag.trim().replace(/^W\//i, '') === etag)
    ) {
      return new NextResponse(null, {
        status: 304,
        headers: baseHeaders,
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
