import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from './env';
// Tarayıcıya verilip geri alınan imzalı bilgi: değiştirilirse kabul edilmez.
const sign = (use: string, p: string) => createHmac('sha256', env.authSecret).update(use + ':' + p).digest('base64url');
export const seal = (use: string, v: unknown) => { const p = JSON.stringify(v); return Buffer.from(p).toString('base64url') + '.' + sign(use, p); };
export function unseal<T extends { exp: number }>(use: string, token: string): T | null {
  const [b, g] = String(token).split('.'); const p = Buffer.from(b || '', 'base64url').toString();
  const want = Buffer.from(sign(use, p)), got = Buffer.from(g || '');
  if (!b || want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try { const v = JSON.parse(p) as T; return v.exp > Date.now() ? v : null; } catch { return null; }
}
