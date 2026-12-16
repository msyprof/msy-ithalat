import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { sql } from './db';
import { env } from './env';
import { newToken, newCode, sha256, codeHash, sameBytes } from './crypto';
import { audit } from './audit';
import { sendMail, layout, esc } from './mail';
import { can, type Perm, type Role } from './roles';

export const POLICY = {
  idleMin: 30,        // işlemsizlikte oturum kapanır (dakika)
  absHours: 12,       // en uzun oturum süresi (saat)
  rememberDays: 90,   // "bu cihazda açık kalsın" seçilirse: işlemsizlikte kapanmaz, en çok bu kadar gün
  codeMin: 10,        // e-posta kodu geçerlilik süresi (dakika)
  maxFail: 5,         // kilitlenmeden önceki hatalı deneme sayısı
  lockMin: 15,        // kilit süresi (dakika)
  resendSec: 60,      // yeni kod istemek için bekleme (saniye)
  codesPerHour: 5,    // saatte en fazla kod
  resetMin: 30,       // şifre sıfırlama bağlantısı geçerliliği (dakika)
  ipFailLimit: 20,    // aynı IP'den 15 dakikada en fazla hatalı deneme
};

const DUMMY_HASH = '$2b$12$mB1MQSeqxbXT0VCsNzEff.HTAsVhwveoS07YDtONR19FwW6XvAeve';
const name = (n: string) => (env.cookieSecure ? `__Host-${n}` : n);
const SESSION = 'msy_s';
const PENDING = 'msy_c';
const cookieOpts = (maxAge: number) => ({ httpOnly: true, secure: env.cookieSecure, sameSite: 'strict' as const, path: '/', maxAge });

export type SessionUser = { id: string; email: string; fullName: string; role: Role; sessionId: string; remember: boolean };
type UserRow = { id: string; email: string; full_name: string; password_hash: string; role: Role; is_active: boolean; failed_attempts: number; locked_until: Date | null };

/* ---------------- Oturum ---------------- */

// Aynı sayfa isteğinde oturum yalnızca bir kez sorgulanır (düzen + sayfa ortak kullanır).
export const getSession = cache(async function getSession(): Promise<{ user: SessionUser | null; expired: boolean }> {
  const jar = await cookies();
  const t = jar.get(name(SESSION))?.value;
  if (!t) return { user: null, expired: false };
  const [r] = await sql`
    select s.id as sid, s.last_seen_at, s.expires_at, s.ip, s.remember, u.id, u.email, u.full_name, u.role, u.is_active
    from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${sha256(t)} and s.revoked_at is null`;
  if (!r) return { user: null, expired: true };
  const now = Date.now();
  const idle = !r.remember && now - new Date(r.last_seen_at).getTime() > POLICY.idleMin * 60_000;
  if (!r.is_active || idle || new Date(r.expires_at).getTime() < now) {
    const upd = await sql`update sessions set revoked_at = now() where id = ${r.sid} and revoked_at is null returning id`;
    if (upd.length) await audit('oturum_zaman_asimi', { userId: r.id, email: r.email, detail: { neden: idle ? 'islemsizlik' : 'sure_doldu' } });
    return { user: null, expired: true };
  }
  if (now - new Date(r.last_seen_at).getTime() > 60_000) await sql`update sessions set last_seen_at = now() where id = ${r.sid}`;
  return { user: { id: r.id, email: r.email, fullName: r.full_name, role: r.role, sessionId: r.sid, remember: !!r.remember }, expired: false };
});

export async function requireUser(perm?: Perm): Promise<SessionUser> {
  const { user, expired } = await getSession();
  if (!user) redirect(expired ? '/giris?neden=zaman-asimi' : '/giris');
  if (perm && !can(user.role, perm)) {
    await audit('yetkisiz_erisim', { userId: user.id, email: user.email, detail: { alan: perm } });
    redirect('/yetkisiz');
  }
  return user;
}

async function createSession(userId: string, ip: string, ua: string, remember = false) {
  const token = newToken();
  const hours = remember ? POLICY.rememberDays * 24 : POLICY.absHours;
  await sql`insert into sessions (user_id, token_hash, expires_at, ip, user_agent, remember)
    values (${userId}, ${sha256(token)}, now() + make_interval(hours => ${hours}), ${ip}, ${ua.slice(0, 300)}, ${remember})`;
  (await cookies()).set(name(SESSION), token, cookieOpts(hours * 3600));
}

export async function endSession(reason: 'cikis' | 'zaman-asimi') {
  const jar = await cookies();
  const t = jar.get(name(SESSION))?.value;
  if (t) {
    const [r] = await sql`update sessions set revoked_at = now() where token_hash = ${sha256(t)} and revoked_at is null
      returning user_id, (select email from users where id = user_id) as email`;
    if (r) await audit(reason === 'cikis' ? 'cikis' : 'oturum_zaman_asimi', { userId: r.user_id, email: r.email, detail: { neden: reason } });
  }
  jar.delete(name(SESSION));
}

/* ---------------- Şifre kuralları ---------------- */

const COMMON = ['123456789012', 'password1234', 'sifre1234567', 'qwerty123456', 'msyprofessional', 'salihhirdavat'];
export function passwordProblem(pw: string, email: string): string | null {
  if (pw.length < 12) return 'Şifre en az 12 karakter olmalı.';
  if (pw.length > 128) return 'Şifre en fazla 128 karakter olabilir.';
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(pw) || !/\d/.test(pw)) return 'Şifrede en az bir harf ve bir rakam olmalı.';
  const local = email.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && pw.toLowerCase().includes(local)) return 'Şifre e-posta adınızı içermemeli.';
  if (COMMON.some(c => pw.toLowerCase().includes(c))) return 'Bu şifre çok kolay tahmin edilir.';
  return null;
}
export const hashPassword = (pw: string) => bcrypt.hash(pw, 12);

/* ---------------- Hatalı deneme ve kilit ---------------- */

async function registerFailure(u: Pick<UserRow, 'id' | 'email'>, ip: string, ua: string, kind: 'sifre' | 'kod'): Promise<{ locked: boolean; left: number }> {
  await audit(kind === 'sifre' ? 'giris_basarisiz' : 'kod_hatali', { userId: u.id, email: u.email, ip, ua });
  const [r] = await sql`update users set failed_attempts = failed_attempts + 1 where id = ${u.id} returning failed_attempts`;
  if (r.failed_attempts >= POLICY.maxFail) {
    await sql`update users set failed_attempts = 0, locked_until = now() + make_interval(mins => ${POLICY.lockMin}) where id = ${u.id}`;
    await sql`update login_challenges set consumed_at = now() where user_id = ${u.id} and purpose = 'login' and consumed_at is null`;
    await audit('hesap_kilitlendi', { userId: u.id, email: u.email, ip, ua, detail: { dakika: POLICY.lockMin } });
    await sendMail({
      to: u.email, subject: 'Güvenlik uyarısı: hesabınız geçici olarak kilitlendi',
      text: `${POLICY.maxFail} hatalı giriş denemesi nedeniyle hesabınız ${POLICY.lockMin} dakika kilitlendi. IP: ${ip}. Bu siz değilseniz şifrenizi değiştirin.`,
      html: layout('Hesabınız geçici olarak kilitlendi', `<p>${POLICY.maxFail} hatalı giriş denemesi nedeniyle hesabınız <b>${POLICY.lockMin} dakika</b> kilitlendi.</p><p style="color:#5b6169;font-size:13px">IP adresi: ${esc(ip)}</p><p>Bu denemeleri siz yapmadıysanız kilit açıldıktan sonra şifrenizi değiştirin.</p>`),
    }).catch(() => {});
    return { locked: true, left: 0 };
  }
  return { locked: false, left: POLICY.maxFail - r.failed_attempts };
}

const lockMessage = (until: Date) => `Hesap güvenlik nedeniyle kilitli. ${Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000))} dakika sonra tekrar deneyin.`;

/* ---------------- Giriş adımları ---------------- */

export type FormState = { error?: string; ok?: string; restart?: boolean } | undefined;
const GENERIC = 'E-posta veya şifre hatalı.';

export async function passwordStep(email: string, password: string, ip: string, ua: string): Promise<FormState | 'code-sent'> {
  const [{ n }] = await sql`select count(*)::int as n from audit_log where ip = ${ip} and action in ('giris_basarisiz','kod_hatali') and at > now() - interval '15 minutes'`;
  if (n >= POLICY.ipFailLimit) return { error: 'Bu bağlantıdan çok fazla hatalı deneme yapıldı. 15 dakika sonra tekrar deneyin.' };
  const [u] = await sql<UserRow[]>`select * from users where lower(email) = ${email.toLowerCase()}`;
  if (!u || !u.is_active) {
    await bcrypt.compare(password, DUMMY_HASH);
    await audit('giris_basarisiz', { email, ip, ua, detail: { neden: 'bilinmeyen_hesap' } });
    return { error: GENERIC };
  }
  if (u.locked_until && u.locked_until.getTime() > Date.now()) return { error: lockMessage(u.locked_until) };
  if (!(await bcrypt.compare(password, u.password_hash))) {
    const f = await registerFailure(u, ip, ua, 'sifre');
    return { error: f.locked ? `${POLICY.maxFail} hatalı deneme nedeniyle hesap ${POLICY.lockMin} dakika kilitlendi.` : GENERIC };
  }
  const r = await sendLoginCode(u, ip, ua);
  return r ?? 'code-sent';
}

async function sendLoginCode(u: Pick<UserRow, 'id' | 'email' | 'full_name'>, ip: string, ua: string, resend = false): Promise<FormState | null> {
  const [lim] = await sql`select count(*)::int as hour,
      coalesce(extract(epoch from now() - max(created_at)), 99999)::int as since
    from login_challenges where user_id = ${u.id} and purpose = 'login' and created_at > now() - interval '1 hour'`;
  if (resend && lim.since < POLICY.resendSec) return { error: `Yeni kod için ${POLICY.resendSec - lim.since} saniye bekleyin.` };
  if (lim.hour >= POLICY.codesPerHour) return { error: 'Son bir saatte çok fazla kod istendi. Lütfen daha sonra tekrar deneyin.', restart: true };
  await sql`update login_challenges set consumed_at = now() where user_id = ${u.id} and purpose = 'login' and consumed_at is null`;
  const id = randomUUID(), token = newToken(), code = newCode();
  await sql`insert into login_challenges (id, user_id, purpose, token_hash, code_hash, expires_at, ip, user_agent)
    values (${id}, ${u.id}, 'login', ${sha256(token)}, ${codeHash(code, id)}, now() + make_interval(mins => ${POLICY.codeMin}), ${ip}, ${ua.slice(0, 300)})`;
  try { await sendMail({
    to: u.email, subject: `MSY İthalat giriş kodunuz: ${code}`,
    text: `Giriş kodunuz: ${code}\nKod ${POLICY.codeMin} dakika geçerlidir ve yalnızca bir kez kullanılabilir.\nBu girişi siz yapmıyorsanız şifrenizi hemen değiştirin.`,
    html: layout('Giriş doğrulama kodu', `<p>Merhaba ${esc(u.full_name)},</p><p>MSY İthalat sistemine giriş için doğrulama kodunuz:</p>
      <p style="font-size:34px;letter-spacing:10px;font-weight:bold;background:#f6f7f9;border-left:5px solid #d0101a;padding:14px 18px;margin:16px 0">${code}</p>
      <p>Kod <b>${POLICY.codeMin} dakika</b> geçerlidir ve yalnızca bir kez kullanılabilir. Kodu kimseyle paylaşmayın.</p><p style="color:#5b6169;font-size:13px">İstek yapılan IP: ${esc(ip)}</p>`),
  }); } catch (e) {
    console.error('Kod e-postası gönderilemedi', e);
    await sql`update login_challenges set consumed_at = now() where id = ${id}`;
    return { error: 'Doğrulama kodu e-postası gönderilemedi. Birkaç dakika sonra tekrar deneyin.', restart: true };
  }
  await audit(resend ? 'kod_yeniden_gonderildi' : 'sifre_dogru_kod_gonderildi', { userId: u.id, email: u.email, ip, ua });
  (await cookies()).set(name(PENDING), token, cookieOpts(POLICY.codeMin * 60 + 300));
  return null;
}

async function pendingChallenge() {
  const t = (await cookies()).get(name(PENDING))?.value;
  if (!t) return null;
  const [c] = await sql`select c.*, u.email, u.full_name, u.locked_until, u.is_active from login_challenges c join users u on u.id = c.user_id
    where c.token_hash = ${sha256(t)} and c.purpose = 'login'`;
  return c ?? null;
}

export async function pendingEmail(): Promise<string | null> {
  const c = await pendingChallenge();
  if (!c || c.consumed_at || new Date(c.expires_at).getTime() < Date.now()) return null;
  const [a, d] = c.email.split('@');
  return a.slice(0, 2) + '•••@' + d;
}

export async function codeStep(code: string, ip: string, ua: string, remember = false): Promise<FormState | 'ok'> {
  const c = await pendingChallenge();
  if (!c || c.consumed_at || new Date(c.expires_at).getTime() < Date.now() || !c.is_active)
    return { error: 'Kodun süresi doldu veya geçersiz. Lütfen yeniden giriş yapın.', restart: true };
  if (c.locked_until && new Date(c.locked_until).getTime() > Date.now()) return { error: lockMessage(new Date(c.locked_until)), restart: true };
  const clean = code.replace(/\D/g, '');
  if (clean.length !== 6 || !sameBytes(c.code_hash, codeHash(clean, c.id))) {
    await sql`update login_challenges set attempts = attempts + 1 where id = ${c.id}`;
    const f = await registerFailure({ id: c.user_id, email: c.email }, ip, ua, 'kod');
    if (f.locked) return { error: `${POLICY.maxFail} hatalı deneme nedeniyle hesap ${POLICY.lockMin} dakika kilitlendi.`, restart: true };
    return { error: `Kod hatalı. Kalan deneme hakkı: ${f.left}.` };
  }
  const used = await sql`update login_challenges set consumed_at = now() where id = ${c.id} and consumed_at is null returning id`;
  if (!used.length) return { error: 'Bu kod zaten kullanıldı. Lütfen yeniden giriş yapın.', restart: true };
  await sql`update users set failed_attempts = 0, locked_until = null, last_login_at = now() where id = ${c.user_id}`;
  await createSession(c.user_id, ip, ua, remember);
  (await cookies()).delete(name(PENDING));
  await audit('giris', { userId: c.user_id, email: c.email, ip, ua, detail: remember ? { cihazda_acik_kalsin: true } : {} });
  return 'ok';
}

export async function resendStep(ip: string, ua: string): Promise<FormState> {
  const c = await pendingChallenge();
  if (!c || !c.is_active || new Date(c.created_at).getTime() < Date.now() - 30 * 60_000) return { error: 'Lütfen yeniden giriş yapın.', restart: true };
  if (c.locked_until && new Date(c.locked_until).getTime() > Date.now()) return { error: lockMessage(new Date(c.locked_until)), restart: true };
  const r = await sendLoginCode({ id: c.user_id, email: c.email, full_name: c.full_name }, ip, ua, true);
  return r ?? { ok: 'Yeni kod e-postanıza gönderildi. Önceki kod artık geçersiz.' };
}

/* ---------------- Şifre sıfırlama ---------------- */

export async function requestReset(email: string, ip: string, ua: string) {
  const [u] = await sql<UserRow[]>`select * from users where lower(email) = ${email.toLowerCase()} and is_active`;
  if (!u) { await audit('sifre_sifirlama_istendi', { email, ip, ua, detail: { bulundu: false } }); return; }
  const [{ n }] = await sql`select count(*)::int as n from login_challenges where user_id = ${u.id} and purpose = 'password_reset' and created_at > now() - interval '1 hour'`;
  if (n >= 3) return;
  await sql`update login_challenges set consumed_at = now() where user_id = ${u.id} and purpose = 'password_reset' and consumed_at is null`;
  const token = newToken();
  await sql`insert into login_challenges (user_id, purpose, token_hash, expires_at, ip, user_agent)
    values (${u.id}, 'password_reset', ${sha256(token)}, now() + make_interval(mins => ${POLICY.resetMin}), ${ip}, ${ua.slice(0, 300)})`;
  const link = `${env.appUrl}/sifre-yenile?t=${token}`;
  await sendMail({
    to: u.email, subject: 'MSY İthalat şifre sıfırlama bağlantısı',
    text: `Şifrenizi sıfırlamak için: ${link}\nBağlantı ${POLICY.resetMin} dakika geçerlidir. Bu isteği siz yapmadıysanız bu e-postayı yok sayın.`,
    html: layout('Şifre sıfırlama', `<p>Şifrenizi sıfırlamak için aşağıdaki düğmeye tıklayın. Bağlantı <b>${POLICY.resetMin} dakika</b> geçerlidir ve bir kez kullanılabilir.</p>
      <p style="margin:20px 0"><a href="${esc(link)}" style="background:#d0101a;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">Şifremi sıfırla</a></p>
      <p style="color:#5b6169;font-size:13px">Bu isteği siz yapmadıysanız bu e-postayı yok sayın; şifreniz değişmez.</p>`),
  });
  await audit('sifre_sifirlama_istendi', { userId: u.id, email: u.email, ip, ua, detail: { bulundu: true } });
}

export async function resetValid(token: string) {
  if (!token) return null;
  const [c] = await sql`select c.id, c.user_id, u.email from login_challenges c join users u on u.id = c.user_id
    where c.token_hash = ${sha256(token)} and c.purpose = 'password_reset' and c.consumed_at is null and c.expires_at > now() and u.is_active`;
  return c ?? null;
}

export async function doReset(token: string, pw: string, ip: string, ua: string): Promise<FormState | 'ok'> {
  const c = await resetValid(token);
  if (!c) return { error: 'Bağlantının süresi dolmuş veya daha önce kullanılmış. Yeni bağlantı isteyin.' };
  const p = passwordProblem(pw, c.email);
  if (p) return { error: p };
  const used = await sql`update login_challenges set consumed_at = now() where id = ${c.id} and consumed_at is null returning id`;
  if (!used.length) return { error: 'Bağlantı daha önce kullanılmış.' };
  await sql`update users set password_hash = ${await hashPassword(pw)}, password_changed_at = now(), failed_attempts = 0, locked_until = null where id = ${c.user_id}`;
  await sql`update sessions set revoked_at = now() where user_id = ${c.user_id} and revoked_at is null`;
  await audit('sifre_sifirlandi', { userId: c.user_id, email: c.email, ip, ua });
  await notifyPasswordChanged(c.email, ip);
  return 'ok';
}

export async function notifyPasswordChanged(email: string, ip: string) {
  await sendMail({
    to: email, subject: 'Güvenlik bildirimi: şifreniz değiştirildi',
    text: `MSY İthalat şifreniz değiştirildi. IP: ${ip}. Bu işlemi siz yapmadıysanız hemen şifre sıfırlama isteyin.`,
    html: layout('Şifreniz değiştirildi', `<p>MSY İthalat hesabınızın şifresi az önce değiştirildi ve diğer tüm oturumlar kapatıldı.</p><p style="color:#5b6169;font-size:13px">IP adresi: ${esc(ip)}</p><p>Bu işlemi siz yapmadıysanız giriş ekranındaki “Şifremi unuttum” bağlantısıyla hemen yeni şifre belirleyin.</p>`),
  }).catch(() => {});
}
