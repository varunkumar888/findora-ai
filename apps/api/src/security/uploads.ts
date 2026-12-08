import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Jimp } from 'jimp';
import { ApiError } from '../middleware/errors.js';

export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export function detectImageSignature(buffer: Buffer): SupportedImageMime | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Strips EXIF/XMP/metadata chunks.
 * - JPEG & PNG are decoded and re-encoded cleanly via Jimp (drops all EXIF/ICC/text chunks).
 * - WebP strips non-image RIFF metadata chunks (`EXIF`, `XMP `).
 */
export async function sanitizeAndValidateImage(
  buffer: Buffer,
  declaredMime: string,
): Promise<{ cleanBuffer: Buffer; mimeType: SupportedImageMime; ext: string }> {
  const detected = detectImageSignature(buffer);
  if (!detected) {
    throw new ApiError(
      400,
      'INVALID_IMAGE_SIGNATURE',
      'Uploaded file is not a valid JPEG, PNG, or WebP image.',
    );
  }

  if (declaredMime && declaredMime !== detected && declaredMime !== 'application/octet-stream') {
    throw new ApiError(
      400,
      'MIME_SIGNATURE_MISMATCH',
      `Declared MIME (${declaredMime}) does not match file signature (${detected}).`,
    );
  }

  if (detected === 'image/png' || detected === 'image/jpeg') {
    try {
      const image = await Jimp.read(buffer);
      if (image.bitmap.width <= 0 || image.bitmap.height <= 0) {
        throw new Error('Invalid dimensions');
      }
      const cleanBuffer =
        detected === 'image/png'
          ? await image.getBuffer('image/png')
          : await image.getBuffer('image/jpeg', { quality: 88 });
      return {
        cleanBuffer,
        mimeType: detected,
        ext: detected === 'image/png' ? 'png' : 'jpg',
      };
    } catch {
      throw new ApiError(400, 'MALFORMED_IMAGE', 'Image payload is corrupted or malformed.');
    }
  }

  // WebP: validate RIFF chunks and drop EXIF / XMP chunks
  const cleanWebp = stripWebpMetadataChunks(buffer);
  return {
    cleanBuffer: cleanWebp,
    mimeType: 'image/webp',
    ext: 'webp',
  };
}

function stripWebpMetadataChunks(buffer: Buffer): Buffer {
  if (buffer.length < 12) {
    throw new ApiError(400, 'MALFORMED_IMAGE', 'Corrupted WebP header.');
  }
  const keptChunks: Buffer[] = [];
  let offset = 12;
  let hasImageChunk = false;

  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const chunkEnd = offset + 8 + paddedSize;
    if (chunkEnd > buffer.length) {
      throw new ApiError(400, 'MALFORMED_IMAGE', 'Truncated WebP chunk.');
    }
    if (fourcc === 'VP8 ' || fourcc === 'VP8L' || fourcc === 'VP8X' || fourcc === 'ANIM' || fourcc === 'ANMF') {
      hasImageChunk = true;
    }
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      keptChunks.push(buffer.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
  }

  if (!hasImageChunk) {
    throw new ApiError(400, 'MALFORMED_IMAGE', 'WebP contains no image frames.');
  }

  const body = Buffer.concat(keptChunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

export function savePrivateUpload(
  storageDir: string,
  ext: string,
  cleanBuffer: Buffer,
): { storageKey: string; fullPath: string } {
  fs.mkdirSync(storageDir, { recursive: true });
  const storageKey = `${crypto.randomUUID()}.${ext}`;
  const fullPath = path.resolve(storageDir, storageKey);
  fs.writeFileSync(fullPath, cleanBuffer);
  return { storageKey, fullPath };
}
