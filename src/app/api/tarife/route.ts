// Resmî tarife cetveli zip dosyasını yükler: okur, yeni sürüm olarak kaydeder, etkin yapar, kayıtlı ürünleri yeniden kontrol eder.
import { getSession } from '@/lib/auth';
import { can } from '@/lib/roles';
import { audit } from '@/lib/audit';
import { loadTariff } from '@/lib/liste-yukle';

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
  let p;
  try { p = await loadTariff(body, name, user.id); } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }
  await audit('tarife_yuklendi', { userId: user.id, email: user.email, detail: { surum: name, gtip: p.leaf, fasil: p.chapters, uyari: p.alerts } });
  return Response.json({ ok: true, ...p });
}
