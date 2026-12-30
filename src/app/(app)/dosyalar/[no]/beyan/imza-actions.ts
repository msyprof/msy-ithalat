'use server';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, s } from '@/lib/act';
import { hazirla } from '@/lib/imza-hazirla';
import type { AState } from '@/components/ActionForm';

export async function linkOlustur(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('dosya'); const no = s(fd, 'no', 20), keys = fd.getAll('g').map(String).slice(0, 50);
  if (!keys.length) return { error: 'En az bir ürün grubu seçin.' };
  const h = await hazirla(no, keys); if (!h || !h.gruplar.length) return { error: 'Ürün grubu bulunamadı.' };
  if (h.bos.length) return { error: `Direktif listesi boş: ${h.bos.join(', ')}. Önce taslağı tamamlayın.` };
  const [r] = await sql`insert into imza_istekleri (file_id, mode, gruplar, created_by, expires_at) values (${h.fileId}, ${h.gec ? 'eski' : 'yeni'}, ${sql.json(h.gruplar as never)}, ${c.me.id}, now() + interval '30 days') returning id`;
  await c.log('imza_linki_olusturuldu', { dosya: no, istek: r.id, gruplar: h.gruplar.map(g => g.name) });
  revalidatePath(`/dosyalar/${no}/beyan`);
  return { ok: 'Bağlantı hazır. Mesajı kopyalayıp fabrikaya gönderin.' };
}
export async function linkIptal(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('dosya'); const id = s(fd, 'id', 40), no = s(fd, 'no', 20);
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: 'Bağlantı bulunamadı.' };
  const r = await sql`update imza_istekleri set revoked_at = now() where id = ${id} and revoked_at is null returning id`;
  if (r.length) await c.log('imza_linki_iptal', { dosya: no, istek: id });
  revalidatePath(`/dosyalar/${no}/beyan`); return { ok: 'Bağlantı iptal edildi.' };
}
