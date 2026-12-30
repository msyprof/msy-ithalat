import { getSession } from '@/lib/auth';
import { can } from '@/lib/roles';
import { audit } from '@/lib/audit';
import { hazirla } from '@/lib/imza-hazirla';
import { declarationPdf } from '@/lib/beyan-pdf';
const no200 = (t: string, status: number) => new Response(t, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
export async function GET(req: Request, { params }: { params: Promise<{ no: string }> }) {
  const { user } = await getSession(); if (!user) return Response.redirect(new URL('/giris', req.url), 303);
  if (!can(user.role, 'dosya')) return no200('Yetkiniz yok', 403);
  const { no } = await params, keys = new URL(req.url).searchParams.getAll('g');
  const h = await hazirla(no, keys.length ? keys : null);
  if (!h || !h.gruplar.length) return no200('İmzalatılacak declaration yok.', 404);
  if (h.gec) return no200('Fatura kesildikten veya mal yüklendikten sonra yeni declaration hazırlanmaz. Fabrikadan, önceden imzaladığı belgenin aslını isteyin.', 409);
  if (h.bos.length) return no200(`Direktif listesi boş: ${h.bos.join(', ')}. Önce taslağı tamamlayın.`, 409);
  const pdf = await declarationPdf(h.gruplar, `Declaration of Conformity ${no}`);
  await audit('beyan_pdf', { userId: user.id, email: user.email, detail: { dosya: no, gruplar: h.gruplar.map(g => g.name) } });
  return new Response(new Uint8Array(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="Declarations-to-sign-${no.replace(/[^\w-]/g, '')}.pdf"`, 'cache-control': 'private, no-store' } });
}
