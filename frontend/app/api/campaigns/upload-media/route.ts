import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { requireAuth } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

const execFileAsync = promisify(execFile);

const MAX_BYTES_BY_TYPE: Record<string, number> = {
  IMAGE: 5 * 1024 * 1024, // 5 MB (Meta limit)
  VIDEO: 50 * 1024 * 1024, // Up to 50 MB raw (auto-optimized to <= 16 MB for Meta)
  DOCUMENT: 25 * 1024 * 1024, // 25 MB practical upload limit
};

const META_VIDEO_MAX_BYTES = 16 * 1024 * 1024;

function inferMediaType(mime: string, fileName: string): 'IMAGE' | 'VIDEO' | 'DOCUMENT' {
  const lowerMime = mime.toLowerCase();
  const ext = path.extname(fileName).toLowerCase();
  if (lowerMime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    return 'IMAGE';
  }
  if (lowerMime.startsWith('video/') || ['.mp4', '.3gp', '.mov', '.webm'].includes(ext)) {
    return 'VIDEO';
  }
  return 'DOCUMENT';
}

function getFfmpegPath(): string | null {
  const binName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const candidate = path.join(process.cwd(), 'node_modules', 'ffmpeg-static', binName);
  return fs.existsSync(candidate) ? candidate : null;
}

function inspectVideoCompatibility(fileBuf: Buffer, ext: string): {
  needsTranscode: boolean;
  reason?: string;
} {
  if (ext !== '.mp4') {
    return { needsTranscode: true, reason: `Non-MP4 container (${ext})` };
  }
  const headStr = fileBuf.subarray(0, Math.min(fileBuf.length, 512 * 1024)).toString('latin1');
  if (
    headStr.includes('hvc1') ||
    headStr.includes('hev1') ||
    headStr.includes('av01') ||
    headStr.includes('vp09')
  ) {
    return { needsTranscode: true, reason: 'Non-H.264 codec (HEVC/AV1/VP9)' };
  }
  if (headStr.includes('tmcd')) {
    return { needsTranscode: true, reason: 'Contains non-media timecode stream' };
  }
  const avcIdx = fileBuf.indexOf('avcC');
  if (avcIdx >= 0 && avcIdx + 7 < fileBuf.length) {
    const profile = fileBuf[avcIdx + 5];
    const level = fileBuf[avcIdx + 7];
    if (profile === 100 || level > 41) {
      return {
        needsTranscode: true,
        reason: `H.264 ${profile === 100 ? 'High profile' : `profile ${profile}`} (level ${(level / 10).toFixed(1)})`,
      };
    }
  }
  if (fileBuf.length > META_VIDEO_MAX_BYTES) {
    return { needsTranscode: true, reason: 'Exceeds 16 MB Meta video limit' };
  }
  return { needsTranscode: false };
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
    const fileBuf = Buffer.from(arrayBuffer);
    await fs.promises.writeFile(fullPath, fileBuf);

    let finalFileName = fileName;
    let finalOrigName = origName;
    let finalMime = mime;
    let finalSize = file.size;
    let warning: string | null = null;
    let notice: string | null = null;

    if (detectedType === 'VIDEO') {
      const ext = path.extname(safeBase).toLowerCase();
      const check = inspectVideoCompatibility(fileBuf, ext);

      if (check.needsTranscode) {
        const ffmpegBin = getFfmpegPath();
        if (ffmpegBin) {
          const baseNoExt = path.basename(safeBase, ext) || 'video';
          const convertedName = `${randomPrefix}_${baseNoExt}_wa.mp4`;
          const convertedFullPath = path.join(publicDir, convertedName);

          try {
            await execFileAsync(
              ffmpegBin,
              [
                '-y',
                '-i',
                fullPath,
                '-map',
                '0:v:0',
                '-map',
                '0:a:0?',
                '-c:v',
                'libx264',
                '-profile:v',
                'baseline',
                '-level',
                '3.1',
                '-pix_fmt',
                'yuv420p',
                '-bf',
                '0',
                '-vf',
                "scale='min(1280,iw)':-2",
                '-preset',
                'veryfast',
                '-crf',
                '24',
                '-c:a',
                'aac',
                '-b:a',
                '96k',
                '-movflags',
                '+faststart',
                convertedFullPath,
              ],
              { timeout: 60000 }
            );

            const stat = await fs.promises.stat(convertedFullPath);
            await fs.promises.unlink(fullPath).catch(() => {});

            finalFileName = convertedName;
            finalOrigName = `${path.basename(origName, path.extname(origName))}.mp4`;
            finalMime = 'video/mp4';
            finalSize = stat.size;
            notice = `Automatically optimized video (${check.reason}) to WhatsApp-ready H.264 Baseline MP4 (${(finalSize / (1024 * 1024)).toFixed(2)} MB).`;
          } catch (transcodeErr: any) {
            console.warn('Video auto-transcode failed:', transcodeErr?.message);
            await fs.promises.unlink(convertedFullPath).catch(() => {});
            warning = `Could not auto-convert video (${check.reason}). Meta WhatsApp Cloud API may reject it with #131053 unless encoded as H.264 Baseline/Main MP4 (≤1080p, max 16 MB).`;
          }
        } else {
          warning = `Video uses ${check.reason}. Convert to H.264 Baseline/Main MP4 (≤1080p, yuv420p) for reliable Meta WhatsApp delivery.`;
        }
      }

      if (finalSize > META_VIDEO_MAX_BYTES) {
        await fs.promises.unlink(path.join(publicDir, finalFileName)).catch(() => {});
        return NextResponse.json(
          {
            message: `Processed video is ${(finalSize / (1024 * 1024)).toFixed(1)} MB, which exceeds Meta's 16 MB WhatsApp limit. Please upload a shorter or lower-bitrate video.`,
          },
          { status: 422 }
        );
      }
    }

    const publicPath = `/${relDir.replace(/\\/g, '/')}/${finalFileName}`;

    return NextResponse.json({
      success: true,
      file_name: finalOrigName,
      file_path: publicPath,
      file_type: finalMime,
      file_size: finalSize,
      media_type: detectedType,
      warning,
      notice,
    });
  } catch (err: any) {
    console.error('Campaign upload-media error:', err);
    return NextResponse.json({ message: err.message || 'Failed to upload media' }, { status: 500 });
  }
}
