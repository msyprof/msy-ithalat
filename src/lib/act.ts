import 'server-only';
import { parseNum } from './num';
import { requireUser, type SessionUser } from './auth';
import { clientInfo } from './request';
import { audit } from './audit';
import type { Perm } from './roles';

export type Ctx = { me: SessionUser; ip: string; ua: string; log: (action: string, detail?: Record<string, unknown>) => Promise<void> };
export async function ctx(perm: Perm): Promise<Ctx> {
  const me = await requireUser(perm);
  const { ip, ua } = await clientInfo();
  return { me, ip, ua, log: (action, detail) => audit(action, { userId: me.id, email: me.email, ip, ua, detail }) };
}
export const s = (fd: FormData, k: string, max = 500) => String(fd.get(k) ?? '').trim().slice(0, max);
// Sayı alanları: para tutarlarında money: true ("13.500" = 13500), ağırlık/kur/oran gibi alanlarda ondalık nokta korunur.
export const sn = (fd: FormData, k: string, money = false) => parseNum(s(fd, k, 50), { money });
export const sd = (fd: FormData, k: string) => { const v = s(fd, k, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; };
export const opt = (v: string) => (v === '' ? null : v);
