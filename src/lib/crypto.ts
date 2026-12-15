import 'server-only';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from './env';

export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest();
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const codeHash = (code: string, challengeId: string) =>
  createHmac('sha256', env.authSecret).update(challengeId + ':' + code).digest();
export function sameBytes(a: Buffer | Uint8Array | null, b: Buffer): boolean {
  if (!a || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), b);
}
