// Müşavire verilecek belgeleri sırasıyla numaralandırıp tek ZIP dosyası olarak indirir (oturum ve yetki kontrolü, işlem kaydı).
import { getSession } from '@/lib/auth';
import { can } from '@/lib/roles';
import { loadFile } from '@/lib/files';
import { customsPack } from '@/lib/customs-docs';
import { getDecrypted } from '@/lib/storage';
import { audit } from '@/lib/audit';
import { clientInfo } from '@/lib/request';
import { makeZip } from '@/lib/zip';
import { sql } from '@/lib/db';

export const maxDuration = 60;
const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 90);
export async function GET(req: Request, { params }: { params: Promise<{ no: string }> }) {
  const { user } = await getSession();
  if (!user) return Response.redirect(new URL('/giris', req.url), 303);
  if (!can(user.role, 'dosya')) return new Response('Yetkiniz yok', { status: 403 });
  const { no } = await params; const d = await loadFile(no); if (!d) return new Response(null, { status: 404 });
  const P = await customsPack(d.f, d.items, d.docs, d.approvedCe, d.prodDirs);
  const keys = new Map((await sql`select id, original_name, storage_key from documents where file_id = ${d.f.id} and deleted_at is null`).map(x => [x.id as string, x]));
  const files: { name: string; data: Buffer }[] = []; const seen = new Set<string>();
  const add = async (folder: string, n: number, title: string, ids: string[]) => {
    let k = 0;
    for (const id of ids) {
      if (seen.has(folder + id)) continue; seen.add(folder + id); const doc = keys.get(id); if (!doc) continue;
      const ext = String(doc.original_name).split('.').pop() ?? 'pdf';
      files.push({ name: `${folder}/${String(n).padStart(2, '0')}${ids.length > 1 ? '-' + (++k) : ''} ${safe(title)}.${ext}`, data: await getDecrypted(doc.storage_key) });
    }
  };
  if (P.needTareks) for (const s of P.tse) await add('1 TSE-TAREKS', s.no, s.title.split('(')[0], s.docs.map(x => x.id));
  if (P.needBat) for (const s of P.bat) await add(P.needTareks ? '2 Aku-TAREKS' : '1 Aku-TAREKS', s.no, s.title.split('(')[0], s.docs.map(x => x.id));
  for (const s of P.gumruk) await add(`${1 + Number(P.needTareks) + Number(P.needBat)} Gumruk`, s.no, s.title.split('(')[0], s.docs.map(x => x.id));
  if (!files.length) return new Response('Dosyada indirilecek belge yok.', { status: 404 });
  const zip = makeZip(files);
  const { ip, ua } = await clientInfo();
  await audit('musavir_paketi_indirildi', { userId: user.id, email: user.email, ip, ua, detail: { dosya: no, belge: files.length } });
  return new Response(new Uint8Array(zip), { headers: { 'Content-Type': 'application/zip', 'Content-Length': String(zip.length), 'Content-Disposition': `attachment; filename="${no}-musavir-paketi.zip"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
