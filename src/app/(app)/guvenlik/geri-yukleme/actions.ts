'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, s } from '@/lib/act';
import { newToken, newCode, sha256, codeHash, sameBytes } from '@/lib/crypto';
import { sendMail, layout, esc } from '@/lib/mail';
import { dispatchBackupJob, listFullBackups } from '@/lib/backup';
import type { AState } from '@/components/ActionForm';

const P = '/guvenlik/geri-yukleme';
async function admin() { const c = await ctx('kullanici'); if (c.me.role !== 'yonetici') throw new Error('Yalnız yönetici'); return c; }
const trDT = (d: string) => new Date(d).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
async function findBackup(id: number) { return (await listFullBackups()).find(b => b.id === id) ?? null; }
async function busy() { const [r] = await sql`select count(*)::int as n from backup_runs where status in ('bekliyor', 'calisiyor') and created_at > now() - interval '2 hours'`; return r.n > 0; }

/** Canlıya dokunmayan işlemler: yedeği deneme ve eksik belge dosyalarını yedekten tamamlama. */
export async function startSafeJob(_: AState, fd: FormData): Promise<AState> {
  const c = await admin();
  const kind = s(fd, 'kind', 20) as 'deneme' | 'belge_tamamla'; const id = Number(s(fd, 'artifact_id', 20)) || null;
  if (!['deneme', 'belge_tamamla'].includes(kind)) return { error: 'Geçersiz işlem.' };
  if (await busy()) return { error: 'Şu an başka bir yedek işlemi sürüyor. Bitince tekrar deneyin.' };
  const b = id ? await findBackup(id) : null; if (id && !b) return { error: 'Seçilen yedek bulunamadı (süresi dolmuş olabilir).' };
  const [row] = await sql`insert into backup_runs (kind, artifact_id, artifact_date, requested_by, requested_email) values (${kind}, ${b?.id ?? null}, ${b?.createdAt ?? null}, ${c.me.id}, ${c.me.email}) returning id`;
  const err = await dispatchBackupJob(kind, b?.id ?? null, row.id);
  if (err) { await sql`update backup_runs set status = 'hata', message = ${err}, finished_at = now() where id = ${row.id}`; return { error: err }; }
  await c.log(kind === 'deneme' ? 'yedek_denemesi_baslatildi' : 'belge_tamamlama_baslatildi', { yedek_tarihi: b?.createdAt ?? 'en son' });
  revalidatePath(P);
  return { ok: kind === 'deneme' ? 'Deneme başladı. 3-6 dakika sürer; sonuç aşağıda görünecek.' : 'Eksik belge tamamlama başladı. Sonuç aşağıda görünecek.' };
}

/** Geri yükleme 1. adım: e-postaya doğrulama kodu gönderilir. */
export async function requestRestoreCode(_: AState, fd: FormData): Promise<AState> {
  const c = await admin();
  const id = Number(s(fd, 'artifact_id', 20)); const b = await findBackup(id);
  if (!b) return { error: 'Önce listeden bir yedek seçin.' };
  const [lim] = await sql`select count(*)::int as n from login_challenges where user_id = ${c.me.id} and purpose = 'restore' and created_at > now() - interval '1 hour'`;
  if (lim.n >= 5) return { error: 'Son bir saatte çok fazla kod istendi. Daha sonra tekrar deneyin.' };
  await sql`update login_challenges set consumed_at = now() where user_id = ${c.me.id} and purpose = 'restore' and consumed_at is null`;
  const cid = randomUUID(), code = newCode();
  await sql`insert into login_challenges (id, user_id, purpose, token_hash, code_hash, expires_at, ip, user_agent)
    values (${cid}, ${c.me.id}, 'restore', ${sha256(newToken())}, ${codeHash(code + ':' + b.id, cid)}, now() + interval '10 minutes', ${c.ip}, ${c.ua.slice(0, 300)})`;
  try {
    await sendMail({ to: c.me.email, subject: `MSY İthalat GERİ YÜKLEME kodu: ${code}`,
      text: `Veritabanını ${trDT(b.createdAt)} tarihli yedeğe döndürme isteği için kodunuz: ${code}\nKod 10 dakika geçerlidir. Bu isteği siz yapmadıysanız kodu kimseye vermeyin ve şifrenizi hemen değiştirin.`,
      html: layout('Geri yükleme onay kodu', `<p><b>${esc(trDT(b.createdAt))}</b> tarihli yedeğe geri dönme isteği yapıldı. Bu işlem o tarihten sonra girilen bütün kayıtları geri alır.</p>
        <p style="font-size:34px;letter-spacing:10px;font-weight:bold;background:#f6f7f9;border-left:5px solid #d0101a;padding:14px 18px;margin:16px 0">${code}</p>
        <p>Kod <b>10 dakika</b> geçerlidir. Bu isteği siz yapmadıysanız kodu kimseye vermeyin ve şifrenizi hemen değiştirin.</p><p style="color:#5b6169;font-size:13px">IP: ${esc(c.ip)}</p>`) });
  } catch { return { error: 'Kod e-postası gönderilemedi. Biraz sonra tekrar deneyin.' }; }
  await c.log('geri_yukleme_kodu_istendi', { yedek_tarihi: b.createdAt });
  return { ok: `Kod ${c.me.email} adresine gönderildi (10 dakika geçerli).` };
}

/** Geri yükleme 2. adım: kod + yedek tarihinin elle yazılması; doğruysa işlem başlar. */
export async function confirmRestore(_: AState, fd: FormData): Promise<AState> {
  const c = await admin();
  const id = Number(s(fd, 'artifact_id', 20)); const b = await findBackup(id);
  if (!b) return { error: 'Yedek bulunamadı.' };
  const want = new Date(b.createdAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });
  if (s(fd, 'onay', 20).replace(/\s/g, '') !== want) return { error: `Onay için yedeğin tarihini aynen yazın: ${want}` };
  const [ch] = await sql`select * from login_challenges where user_id = ${c.me.id} and purpose = 'restore' and consumed_at is null and expires_at > now() order by created_at desc limit 1`;
  if (!ch) return { error: 'Geçerli kod yok. Yeni kod isteyin.' };
  if (ch.attempts >= 5) { await sql`update login_challenges set consumed_at = now() where id = ${ch.id}`; return { error: 'Çok fazla hatalı deneme. Yeni kod isteyin.' }; }
  if (!sameBytes(ch.code_hash, codeHash(s(fd, 'code', 10) + ':' + b.id, ch.id))) {
    await sql`update login_challenges set attempts = attempts + 1 where id = ${ch.id}`;
    await c.log('geri_yukleme_kodu_hatali', {}); return { error: 'Kod hatalı.' };
  }
  await sql`update login_challenges set consumed_at = now() where id = ${ch.id}`;
  if (await busy()) return { error: 'Şu an başka bir yedek işlemi sürüyor. Bitince tekrar deneyin.' };
  const [row] = await sql`insert into backup_runs (kind, artifact_id, artifact_date, requested_by, requested_email) values ('geri_yukle', ${b.id}, ${b.createdAt}, ${c.me.id}, ${c.me.email}) returning id`;
  const err = await dispatchBackupJob('geri_yukle', b.id, row.id);
  if (err) { await sql`update backup_runs set status = 'hata', message = ${err}, finished_at = now() where id = ${row.id}`; return { error: err }; }
  await c.log('geri_yukleme_baslatildi', { yedek_tarihi: b.createdAt });
  revalidatePath(P);
  return { ok: 'Geri yükleme başladı. Önce şu anki hâlin yedeği alınır, sonra veritabanı seçilen yedeğe döner (5-10 dakika). Bu sürede site kısa süre hata verebilir.' };
}

/** Anahtar kontrol listesi: hangi gizli bilginin kasaya kopyalandığı (yalnızca işaret ve tarih; değerler asla saklanmaz). */
export async function saveKeyChecklist(_: AState, fd: FormData): Promise<AState> {
  const c = await admin();
  const keys = fd.getAll('k').map(String).filter(k => /^[A-Z_]{3,40}$/.test(k));
  await sql`insert into app_settings (key, value, updated_by) values ('anahtar_kontrol', ${sql.json({ keys, at: new Date().toISOString(), by: c.me.email })}, ${c.me.id})
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await c.log('anahtar_listesi_isaretlendi', { sayi: keys.length });
  revalidatePath(P); return { ok: 'Kaydedildi.' };
}
