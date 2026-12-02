export type MetaMediaType = 'IMAGE' | 'VIDEO' | 'DOCUMENT';

export interface MetaMediaGuideline {
  type: MetaMediaType;
  title: string;
  acceptedFormats: string;
  acceptAttr: string;
  maxSizeLabel: string;
  maxUploadBytes: number;
  samplePath: string;
  sampleFileName: string;
  sampleMimeType: string;
  rules: string[];
}

export const META_MEDIA_GUIDELINES: Record<MetaMediaType, MetaMediaGuideline> = {
  IMAGE: {
    type: 'IMAGE',
    title: 'Image (JPG / PNG / WEBP)',
    acceptedFormats: 'JPG, JPEG, PNG, WEBP (RGB)',
    acceptAttr: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    maxSizeLabel: 'Max 5 MB',
    maxUploadBytes: 5 * 1024 * 1024,
    samplePath: '/samples/sample_showcase.jpg',
    sampleFileName: 'sample_showcase.jpg',
    sampleMimeType: 'image/jpeg',
    rules: [
      'Supported formats: JPEG, PNG, or WEBP (8-bit RGB/RGBA).',
      'Maximum file size allowed by Meta Cloud API: 5 MB.',
      'Recommended aspect ratio: 1.91:1 for template headers; clear high-contrast visuals.',
    ],
  },
  VIDEO: {
    type: 'VIDEO',
    title: 'Video (MP4 / MOV / 3GP / WEBM)',
    acceptedFormats: 'MP4 (H.264 + AAC)',
    acceptAttr: 'video/mp4,video/3gpp,video/quicktime,video/webm,.mp4,.3gp,.mov,.webm',
    maxSizeLabel: 'Max 16 MB delivered (up to 50 MB raw auto-optimized)',
    maxUploadBytes: 50 * 1024 * 1024,
    samplePath: '/samples/sample_walkthrough.mp4',
    sampleFileName: 'sample_walkthrough.mp4',
    sampleMimeType: 'video/mp4',
    rules: [
      'Meta requires MP4 encoded with H.264 Baseline/Main profile, yuv420p, and AAC audio (no timecode tracks).',
      'HEVC, AV1, VP9, High-profile MP4, MOV, or WEBM files up to 50 MB are automatically converted via FFmpeg to WhatsApp-ready H.264 Baseline MP4.',
      'Processed video size must be <= 16 MB for Meta Cloud API delivery (prevents #131053 errors).',
    ],
  },
  DOCUMENT: {
    type: 'DOCUMENT',
    title: 'Document (PDF / Office / TXT)',
    acceptedFormats: 'PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT',
    acceptAttr: '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt',
    maxSizeLabel: 'Max 25 MB upload (Meta limit 100 MB)',
    maxUploadBytes: 25 * 1024 * 1024,
    samplePath: '/samples/sample_invoice.pdf',
    sampleFileName: 'sample_invoice.pdf',
    sampleMimeType: 'application/pdf',
    rules: [
      'Supported formats: PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, and TXT.',
      'Upload limit: 25 MB per file cleanly validated before Meta dispatch.',
      'Template DOCUMENT headers display the filename clearly on the customer WhatsApp client.',
    ],
  },
};

export function inferClientMediaType(file: File): MetaMediaType | 'AUDIO' {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    return 'IMAGE';
  }
  if (mime.startsWith('video/') || ['mp4', '3gp', 'mov', 'webm'].includes(ext)) {
    return 'VIDEO';
  }
  if (mime.startsWith('audio/') || ['mp3', 'ogg', 'aac', 'm4a', 'amr', 'opus'].includes(ext)) {
    return 'AUDIO';
  }
  return 'DOCUMENT';
}
