import {
  ATTACHMENT_CHUNK_RAW_BYTES,
  classifyAttachmentFile,
  formatFileSize,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_CHUNKS,
  normalizeInlineDataUrl,
  sanitizeAttachmentName,
} from '../shared/chatLogic';
import { PreparedAttachmentPayload } from '../shared/types';

const objectUrlCache = new Map<string, string>();

export function getCachedAttachmentUrl(fileId: string): string | null {
  return objectUrlCache.get(fileId) ?? null;
}

export function setCachedAttachmentUrl(fileId: string, url: string): void {
  objectUrlCache.set(fileId, url);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function chunksToBlobUrl(chunks: string[], mimeType: string): string {
  const byteArrays = chunks.map((chunk) => {
    const arr = base64ToBytes(chunk);
    return arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength) as ArrayBuffer;
  });
  const blob = new Blob(byteArrays, { type: mimeType || 'application/octet-stream' });
  return URL.createObjectURL(blob);
}

export function triggerFileDownload(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

async function compressRasterImage(
  file: File,
  mimeType: string,
): Promise<{ blob: Blob; mimeType: string }> {
  const compressible = mimeType === 'image/jpeg' || mimeType === 'image/png' || mimeType === 'image/webp';
  if (!compressible || file.size <= 320_000) {
    return { blob: file, mimeType };
  }

  try {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Görsel okunamadı.'));
        el.src = imgUrl;
      });

      const maxEdge = 1440;
      const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
      const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { blob: file, mimeType };
      }
      ctx.drawImage(img, 0, 0, width, height);

      const encode = (quality: number) =>
        new Promise<Blob | null>((resolve) => {
          canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
        });

      let compressed = await encode(0.82);
      if (compressed && compressed.size > 340_000) {
        const smaller = await encode(0.66);
        if (smaller && smaller.size < compressed.size) {
          compressed = smaller;
        }
      }

      if (compressed && compressed.size > 0 && compressed.size < file.size) {
        return { blob: compressed, mimeType: 'image/jpeg' };
      }
      return { blob: file, mimeType };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  } catch {
    return { blob: file, mimeType };
  }
}

export async function prepareAttachmentFromFile(file: File): Promise<PreparedAttachmentPayload> {
  if (!file || file.size <= 0) {
    throw new Error('Boş dosya gönderilemez.');
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(
      `Dosya boyutu en fazla ${formatFileSize(MAX_ATTACHMENT_BYTES)} olabilir (seçilen: ${formatFileSize(file.size)}).`,
    );
  }

  const cleanName = sanitizeAttachmentName(file.name);
  const classified = classifyAttachmentFile(cleanName, file.type);

  let workingBlob: Blob = file;
  let finalMime = classified.mimeType;

  if (classified.category === 'image') {
    const optimized = await compressRasterImage(file, classified.mimeType);
    workingBlob = optimized.blob;
    finalMime = optimized.mimeType;
  }

  if (workingBlob.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(`Dosya boyutu ${formatFileSize(MAX_ATTACHMENT_BYTES)} sınırını aşıyor.`);
  }

  // Inline single-document payload for files <= 345 KB (~460K base64 chars < 500K Firestore limit)
  if (workingBlob.size <= 345_000) {
    const buffer = await workingBlob.arrayBuffer();
    const base64 = bytesToBase64(new Uint8Array(buffer));
    const inlineDataUrl = normalizeInlineDataUrl(`data:${finalMime};base64,${base64}`, finalMime);
    if (inlineDataUrl && inlineDataUrl.length <= 500_000) {
      return {
        fileId: '',
        name: cleanName,
        mimeType: finalMime,
        category: classified.category,
        sizeBytes: workingBlob.size,
        chunkCount: 0,
        inlineDataUrl,
        previewUrl: classified.category === 'image' ? inlineDataUrl : undefined,
      };
    }
  }

  // Chunked payload for larger video, PDF, APK, audio, or other files
  const chunks: string[] = [];
  for (let offset = 0; offset < workingBlob.size; offset += ATTACHMENT_CHUNK_RAW_BYTES) {
    const slice = workingBlob.slice(offset, offset + ATTACHMENT_CHUNK_RAW_BYTES);
    const buffer = await slice.arrayBuffer();
    chunks.push(bytesToBase64(new Uint8Array(buffer)));
  }

  if (chunks.length === 0 || chunks.length > MAX_ATTACHMENT_CHUNKS) {
    throw new Error('Dosya parça sayısı desteklenen sınırı aşıyor.');
  }

  const fileId = `file_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const previewUrl =
    classified.category === 'image' ? URL.createObjectURL(workingBlob) : undefined;

  return {
    fileId,
    name: cleanName,
    mimeType: finalMime,
    category: classified.category,
    sizeBytes: workingBlob.size,
    chunkCount: chunks.length,
    chunks,
    previewUrl,
  };
}
