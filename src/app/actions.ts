'use server';
import { redirect } from 'next/navigation';
import { timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { sql } from '@/lib/db';
import { env } from '@/lib/env';
import { clientInfo } from '@/lib/request';
import { audit } from '@/lib/audit';
import {
  type FormState, passwordStep, codeStep, resendStep, requestReset, doReset, endSession,
  requireUser, passwordProblem, hashPassword, notifyPasswordChanged,
} from '@/lib/auth';

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? '').slice(0, max);

export async function loginAction(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, 'email').trim(), password = str(fd, 'password', 128);
  if (!email || !password) return { error: 'E-posta ve şifre gerekli.' };
  const { ip, ua } = await clientInfo();
  const r = await passwordStep(email, password, ip, ua);
  if (r === 'code-sent') redirect('/giris/dogrula');
  return r;
}

export async function codeAction(_: FormState, fd: FormData): Promise<FormState> {
  const { ip, ua } = await clientInfo();
  const r = await codeStep(str(fd, 'code', 20), ip, ua, fd.get('remember') === '1');
  if (r === 'ok') redirect('/');
  return r;
}

export async function resendAction(_: FormState): Promise<FormState> {
  const { ip, ua } = await clientInfo();
  return resendStep(ip, ua);
}

export async function logoutAction(fd: FormData) {
  await endSession(fd.get('neden') === 'zaman-asimi' ? 'zaman-asimi' : 'cikis');
  redirect(fd.get('neden') === 'zaman-asimi' ? '/giris?neden=zaman-asimi' : '/giris?neden=cikis');
}

export async function forgotAction(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, 'email').trim();
  if (!email) return { error: 'E-posta adresinizi yazın.' };
  const { ip, ua } = await clientInfo();
  await requestReset(email, ip, ua);
  return { ok: 'Bu e-posta adresi kayıtlıysa şifre sıfırlama bağlantısı gönderildi. Gelen kutunuzu kontrol edin (bağlantı 30 dakika geçerli).' };
}

export async function resetAction(_: FormState, fd: FormData): Promise<FormState> {
  const pw = str(fd, 'password', 200), pw2 = str(fd, 'password2', 200);
  if (pw !== pw2) return { error: 'Şifreler birbiriyle aynı değil.' };
  const { ip, ua } = await clientInfo();
  const r = await doReset(str(fd, 't', 100), pw, ip, ua);
  if (r === 'ok') redirect('/giris?neden=sifre-yenilendi');
  return r;
}

export async function changePasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser('guvenlik');
  const cur = str(fd, 'current', 128), pw = str(fd, 'password', 200), pw2 = str(fd, 'password2', 200);
  if (pw !== pw2) return { error: 'Yeni şifreler birbiriyle aynı değil.' };
  const [u] = await sql`select password_hash from users where id = ${me.id}`;
  if (!u || !(await bcrypt.compare(cur, u.password_hash))) return { error: 'Mevcut şifre hatalı.' };
  if (cur === pw) return { error: 'Yeni şifre eskisinden farklı olmalı.' };
  const p = passwordProblem(pw, me.email);
  if (p) return { error: p };
  const { ip, ua } = await clientInfo();
  await sql`update users set password_hash = ${await hashPassword(pw)}, password_changed_at = now() where id = ${me.id}`;
  const closed = await sql`update sessions set revoked_at = now() where user_id = ${me.id} and id <> ${me.sessionId} and revoked_at is null returning id`;
  await audit('sifre_degistirildi', { userId: me.id, email: me.email, ip, ua, detail: { kapatilan_oturum: closed.length } });
  await notifyPasswordChanged(me.email, ip);
  return { ok: `Şifreniz değiştirildi.${closed.length ? ` Diğer ${closed.length} oturum kapatıldı.` : ''}` };
}

export async function revokeSessionAction(fd: FormData) {
  const me = await requireUser('guvenlik');
  const id = str(fd, 'id', 40);
  if (!/^[0-9a-f-]{36}$/.test(id) || id === me.sessionId) return;
  const r = await sql`update sessions set revoked_at = now() where id = ${id} and user_id = ${me.id} and revoked_at is null returning id`;
  if (r.length) { const { ip, ua } = await clientInfo(); await audit('oturum_kapatildi', { userId: me.id, email: me.email, ip, ua }); }
  redirect('/guvenlik');
}

export async function setupAction(_: FormState, fd: FormData): Promise<FormState> {
  const token = env.setupToken, given = str(fd, 'token', 200);
  const ok = token.length >= 16 && given.length === token.length && timingSafeEqual(Buffer.from(given), Buffer.from(token));
  if (!ok) return { error: 'Kurulum anahtarı hatalı.' };
  const [{ n }] = await sql`select count(*)::int as n from users`;
  if (n > 0) return { error: 'Kurulum daha önce tamamlanmış.' };
  const fullName = str(fd, 'name', 100).trim(), email = str(fd, 'email').trim().toLowerCase();
  const pw = str(fd, 'password', 200), pw2 = str(fd, 'password2', 200);
  if (fullName.length < 2) return { error: 'Ad soyad yazın.' };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'Geçerli bir e-posta adresi yazın.' };
  if (pw !== pw2) return { error: 'Şifreler birbiriyle aynı değil.' };
  const p = passwordProblem(pw, email);
  if (p) return { error: p };
  const { ip, ua } = await clientInfo();
  const [u] = await sql`insert into users (email, full_name, password_hash, role) values (${email}, ${fullName}, ${await hashPassword(pw)}, 'yonetici') returning id`;
  await audit('kurulum', { userId: u.id, email, ip, ua });
  redirect('/giris?neden=kurulum');
}
