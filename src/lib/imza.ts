import 'server-only';
// Fabrikaya gönderilen imza bağlantısı: /imza/<numara>/<gizli>. Gizli kısım sunucu anahtarından türetilir, veritabanında tutulmaz.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { sql } from './db';
import { env } from './env';
import type { Fields, Importer } from './beyan-alan';

export type Grup = { key: string; models: string[]; name: string; fields: Fields; importer: Importer; moduleA: boolean; needsTechFile: boolean };
export type Istek = { id: string; file_id: string; file_no: string; mode: 'yeni' | 'eski'; gruplar: Grup[]; expires_at: string; revoked_at: string | null; uploads: number; ship: string | null };
export const MAX_IMZA = 15 * 1024 * 1024, MAX_ADET = 20;
const sig = (id: string) => createHmac('sha256', env.authSecret).update('imza-linki:' + id).digest('base64url').slice(0, 32);
export const imzaUrl = (id: string) => `${env.appUrl}/imza/${id}/${sig(id)}`;
/** Bağlantı geçerliyse isteği döndürür; süresi dolmuş, iptal edilmiş veya uydurma bağlantıda null. */
export async function openIstek(id: string, s: string): Promise<Istek | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null; const a = Buffer.from(sig(id)), b = Buffer.from(String(s)); if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const [r] = await sql`select i.*, f.file_no from imza_istekleri i join import_files f on f.id = i.file_id where i.id = ${id} and i.revoked_at is null and i.expires_at > now()`;
  return (r as unknown as Istek) ?? null;
}
export const kaynak = (id: string, key: string) => `imza:${id}:${key}`.slice(0, 300);
/** Bağlantıdan gelen, silinmemiş belgeler: grup anahtarı → belgeler. */
export async function gelenler(id: string) {
  const rows = await sql`select id, original_name, source_path, uploaded_at, ai_status, ai_data from documents where source = 'imza_linki' and source_path like ${`imza:${id}:%`} and deleted_at is null order by uploaded_at`;
  const m: Record<string, { id: string; name: string; at: Date; ai: string; date: string | null; signed: boolean }[]> = {};
  for (const r of rows) { const k = String(r.source_path).slice(`imza:${id}:`.length); (m[k] ??= []).push({ id: r.id, name: r.original_name, at: r.uploaded_at, ai: r.ai_status, date: r.ai_data?.issue_date ?? null, signed: r.ai_data?.signed === true }); }
  return m;
}
