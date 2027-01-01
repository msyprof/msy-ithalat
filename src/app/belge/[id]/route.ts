// Belgeyi güvenli biçimde açar: oturum ve yetki kontrolü, şifre çözme, işlem kaydı.
import { getSession } from '@/lib/auth';
import { can } from '@/lib/roles';
import { sql } from '@/lib/db';
import { getDecrypted } from '@/lib/storage';
import { audit } from '@/lib/audit';
import { clientInfo } from '@/lib/request';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user } = await getSession();
  if (!user) return Response.redirect(new URL('/giris', req.url), 303);
  if (!can(user.role, 'belge') && !can(user.role, 'dosya')) return new Response('Yetkiniz yok', { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const [d] = await sql`select d.*, f.file_no from documents d join import_files f on f.id = d.file_id where d.id = ${id}`;
  if (!d) return new Response(null, { status: 404 });
  const buf = await getDecrypted(d.storage_key);
  const { ip, ua } = await clientInfo();
  await audit('belge_goruntulendi', { userId: user.id, email: user.email, ip, ua, detail: { dosya: d.file_no, ad: d.original_name } });
  const inline = /^(application\/pdf|image\/)/.test(d.mime) && !new URL(req.url).searchParams.has('indir');
  const enc = encodeURIComponent(d.original_name);
  return new Response(new Uint8Array(buf), { headers: {
    'Content-Type': d.mime, 'Content-Length': String(buf.length),
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="belge.${d.original_name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin'}"; filename*=UTF-8''${enc}`,
    // Chrome ve Edge, "sandbox" ile gelen PDF'i "sayfa engellendi" diyerek açmaz. PDF tarayıcının kendi yalıtılmış görüntüleyicisinde açılır (tür dosya içeriğinden doğrulanmıştır); diğer türlerde sandbox kalır.
    'Content-Security-Policy': d.mime === 'application/pdf' ? "default-src 'none'; object-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'" : "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'",
    'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
  } });
}
