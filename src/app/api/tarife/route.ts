// Resmî tarife cetveli zip dosyasını yükler: okur, yeni sürüm olarak kaydeder, etkin yapar, kayıtlı ürünleri yeniden kontrol eder.
import { createHash } from 'node:crypto';
import { getSession } from '@/lib/auth';
import { can } from '@/lib/roles';
import { sql } from '@/lib/db';
import { audit } from '@/lib/audit';
import { parseTariffZip } from '@/lib/tariff-parse';
import { recheckProducts } from '@/lib/gtip';

export const maxDuration = 60;
const MAX = 20 * 1024 * 1024;

export async function POST(req: Request) {
  const origin = req.headers.get('origin'), host = req.headers.get('host');
  if (!origin || !host || new URL(origin).host !== host) return new Response(null, { status: 403 });
  const { user } = await getSession();
  if (!user || !can(user.role, 'gumruk')) return new Response(null, { status: 401 });
  const name = (new URL(req.url).searchParams.get('ad') ?? '').trim().slice(0, 120);
  if (!name) return Response.json({ error: 'Sürüm adı gerekli (ör. 2026 TGTC).' }, { status: 400 });
  const body = Buffer.from(await req.arrayBuffer());
  if (!body.length || body.length > MAX) return Response.json({ error: 'Dosya boş veya 20 MB’den büyük.' }, { status: 400 });
  let parsed;
  try { parsed = parseTariffZip(body); } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }
  const leaf = parsed.lines.filter(l => l.isLeaf).length;
  if (leaf < 1000) return Response.json({ error: `Dosyada yalnızca ${leaf} GTİP bulundu; tam cetvel değil gibi görünüyor.` }, { status: 400 });
  const sha = createHash('sha256').update(body).digest('hex');
  const vid = await sql.begin(async t => {
    const [v] = await t`insert into tariff_versions ${t({ name, source: 'Ticaret Bakanlığı · İstatistik Pozisyonlarına Bölünmüş Türk Gümrük Tarife Cetveli', file_sha256: sha, line_count: parsed.lines.length, leaf_count: leaf, loaded_by: user.id })} returning id`;
    const rows = parsed.lines.map(l => ({ version_id: v.id, code: l.code, is_leaf: l.isLeaf, heading: l.heading, description: l.description.slice(0, 1000), full_desc: l.fullDesc.slice(0, 3000), unit: l.unit, duty: l.duty }));
    for (let i = 0; i < rows.length; i += 2000) await t`insert into tariff_lines ${t(rows.slice(i, i + 2000))}`;
    await t`update tariff_versions set is_active = (id = ${v.id})`;
    return v.id as number;
  });
  const re = await recheckProducts(vid);
  await audit('tarife_yuklendi', { userId: user.id, email: user.email, detail: { surum: name, gtip: leaf, fasil: parsed.chapters, uyari: re.alerts } });
  return Response.json({ ok: true, leaf, chapters: parsed.chapters, checked: re.checked, alerts: re.alerts });
}
