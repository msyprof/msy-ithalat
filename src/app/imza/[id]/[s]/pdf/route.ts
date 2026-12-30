import { openIstek } from '@/lib/imza';
import { gecerliMod } from '@/lib/imza-hazirla';
import { declarationPdf } from '@/lib/beyan-pdf';
export async function GET(req: Request, { params }: { params: Promise<{ id: string; s: string }> }) {
  const p = await params, i = await openIstek(p.id, p.s); if (!i || (await gecerliMod(i)) !== 'yeni') return new Response('Not available', { status: 404 });
  const n = new URL(req.url).searchParams.get('n'), g = n == null ? i.gruplar : i.gruplar.filter((_, k) => String(k) === n);
  if (!g.length) return new Response('Not available', { status: 404 });
  const pdf = await declarationPdf(g, 'EU Declaration of Conformity');
  return new Response(new Uint8Array(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="Declaration${n == null ? 's' : '-' + g[0].name.replace(/[^A-Za-z0-9]+/g, '-')}.pdf"`, 'cache-control': 'private, no-store' } });
}
