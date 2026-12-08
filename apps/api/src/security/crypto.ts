import crypto from 'node:crypto';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function normalizeClueAnswer(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function hmacNormalizedAnswer(raw: string, secret: string): string {
  const normalized = normalizeClueAnswer(raw);
  return crypto.createHmac('sha256', secret).update(normalized).digest('hex');
}

export function extractNormalizedTokenHashes(raw: string, secret: string): string[] {
  const tokens = normalizeClueAnswer(raw)
    .split(' ')
    .filter((t) => t.length >= 2);
  const unique = Array.from(new Set(tokens));
  return unique.map((t) => crypto.createHmac('sha256', secret).update(t).digest('hex'));
}
