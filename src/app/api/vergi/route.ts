// İthalat Rejimi veya İGV tablolarının zip dosyasını yükler, yeni sürüm olarak etkinleştirir.
import { getSession } from '@/lib/auth';
import { can } from '@/lib/roles';
import { audit } from '@/lib/audit';
import { loadDuty } from '@/lib/liste-yukle';

export const maxDuration = 60;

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
  try { p = await loadDuty(body, kind, name, user.id); } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }
  await audit('vergi_tablosu_yuklendi', { userId: user.id, email: user.email, detail: { tur: kind, surum: name, oran: p.rows } });
  return Response.json({ ok: true, rows: p.rows, files: p.files });
}
