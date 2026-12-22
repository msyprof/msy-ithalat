// Arka plan yapay zekâ işleri. Not: Netlify arka plan fonksiyonunda da kullanılır ('server-only' yok).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { sql } from './db';
import { checkGtip, type GtipInput } from './gtip';
import { obligationsFor, recognizeImage } from './feasibility';
import { withAi } from './ai';

export type JobKind = 'gtip' | 'yukumluluk' | 'foto';
const secret = () => process.env.AUTH_SECRET || 'yerel';
export const signJob = (id: string) => createHmac('sha256', secret()).update('ai-job:' + id).digest('hex');
export const verifyJob = (id: string, sig: string) => { const a = Buffer.from(signJob(id)), b = Buffer.from(String(sig)); return a.length === b.length && timingSafeEqual(a, b); };

/** İşi çalıştırır ve sonucu kaydeder. Yalnızca "bekliyor" durumundaki iş alınır (aynı iş iki kez çalışmaz). */
export async function runJob(id: string) {
  const [j] = await sql`update ai_jobs set status = 'calisiyor', started_at = now() where id = ${id} and status = 'bekliyor' returning *`;
  if (!j) return;
  try {
    let result: unknown;
    const i = j.input as Record<string, unknown>;
    const ref = j.kind === 'gtip' ? `GTİP kontrolü: ${i.model ?? i.name ?? ''}` : j.kind === 'yukumluluk' ? `Yükümlülük: ${i.code ?? ''} ${String(i.name ?? '').slice(0, 60)}` : 'Fotoğraftan ürün tanıma';
    result = await withAi({ ref, user_id: j.user_id }, async () => {
      if (j.kind === 'gtip') return checkGtip(i as unknown as GtipInput, j.user_id);
      if (j.kind === 'yukumluluk') return obligationsFor(String(i.code), String(i.name ?? ''), String(i.specs ?? ''), j.user_id, !!i.fresh);
      return recognizeImage(String(i.b64), String(i.mime));
    });
    // Fotoğraf işi bitince fotoğrafın kendisi silinir (saklanmaz)
    await sql`update ai_jobs set status = 'bitti', result = ${sql.json(result as never)}, finished_at = now(), input = case when kind = 'foto' then '{}'::jsonb else input end where id = ${id}`;
  } catch (e) {
    await sql`update ai_jobs set status = 'hata', error = ${String((e as Error).message ?? e).slice(0, 500)}, finished_at = now(), input = case when kind = 'foto' then '{}'::jsonb else input end where id = ${id}`;
  }
}

export async function createJob(kind: JobKind, input: Record<string, unknown>, userId: string) {
  await sql`delete from ai_jobs where created_at < now() - interval '2 days'`;
  const [j] = await sql`insert into ai_jobs ${sql({ kind, input: sql.json(input as never), user_id: userId })} returning id`;
  return j.id as string;
}
