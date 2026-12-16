// İthalat Rejimi veya İGV tablolarının zip dosyasını yükler, yeni sürüm olarak etkinleştirir.
import { createHash } from 'node:crypto';
import { getSession } from '@/lib/auth';
import { can } from '@/lib/roles';
import { sql } from '@/lib/db';
import { audit } from '@/lib/audit';
import { parseDutyZip } from '@/lib/duty-parse';

export const maxDuration = 60;
const SRC = { rejim: 'Ticaret Bakanlığı · İthalat Rejimi Kararı (3350) ekli listeler, konsolide', igv: 'Ticaret Bakanlığı · İthalatta İlave Gümrük Vergisi Kararı (3351) ekli tablolar, konsolide' } as const;

export async function POST(req: Request) {
  const origin = req.headers.get('origin'), host = req.headers.get('host');
  if (!origin || !host || new URL(origin).host !== host) return new Response(null, { status: 403 });
  const { user } = await getSession();
  if (!user || !can(user.role, 'gumruk')) return new Response(null, { status: 401 });
  const u = new URL(req.url);
  const kind = u.searchParams.get('tur') === 'igv' ? 'igv' : u.searchParams.get('tur') === 'rejim' ? 'rejim' : null;
  const name = (u.searchParams.get('ad') ?? '').trim().slice(0, 120);
  if (!kind || !name) return Response.json({ error: 'Tablo türü ve sürüm adı gerekli.' }, { status: 400 });
  const body = Buffer.from(await req.arrayBuffer());
  if (!body.length || body.length > 20 * 1024 * 1024) return Response.json({ error: 'Dosya boş veya 20 MB’den büyük.' }, { status: 400 });
  let p;
  try { p = await parseDutyZip(body, kind); } catch (e) { return Response.json({ error: 'Zip okunamadı: ' + (e as Error).message }, { status: 400 }); }
  const min = kind === 'rejim' ? 5000 : 500;
  if (p.rows.length < min) return Response.json({ error: `Dosyada yalnızca ${p.rows.length} oran bulundu. ${kind === 'rejim' ? 'İthalat Rejimi “Ekler için tıklayınız” zip dosyasını' : 'İGV “Ek-1, Ek-2 ve Ek-3” zip dosyasını'} yüklediğinizden emin olun.` }, { status: 400 });
  const sha = createHash('sha256').update(body).digest('hex');
  await sql.begin(async t => {
    const [s] = await t`insert into duty_sets ${t({ kind, name, source: SRC[kind], file_sha256: sha, row_count: p.rows.length, loaded_by: user.id })} returning id`;
    const rows = p.rows.map(r => ({ set_id: s.id, code: r.code, rate_text: r.text.slice(0, 200), rate_pct: r.pct, list_name: r.list }));
    for (let i = 0; i < rows.length; i += 2000) await t`insert into duty_rates ${t(rows.slice(i, i + 2000))}`;
    await t`update duty_sets set is_active = (id = ${s.id}) where kind = ${kind}`;
  });
  await audit('vergi_tablosu_yuklendi', { userId: user.id, email: user.email, detail: { tur: kind, surum: name, oran: p.rows.length } });
  return Response.json({ ok: true, rows: p.rows.length, files: p.files });
}
