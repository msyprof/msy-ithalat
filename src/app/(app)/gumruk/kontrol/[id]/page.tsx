import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead } from '@/components/ui';
import { dotted } from '@/lib/tariff-parse';
import Feasibility from '../../Feasibility';
import Obligations from '../../Obligations';

const RES: Record<string, [string, string]> = { uyumlu: ['ok', 'Uyumlu'], uyumsuz: ['bad', 'GTİP UYUMSUZLUĞU'], oneri: ['w', 'Öneri'], eksik_bilgi: ['w', 'Bilgi eksik'], bulunamadi: ['bad', 'Kod cetvelde yok'] };
const FIT: Record<string, string> = { yuksek: 'En uygun', orta: 'Olası', dusuk: 'Düşük olasılık' };

/** Kayıtlı bir GTİP sorgusunu tüm ayrıntılarıyla yeniden gösterir. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('gumruk');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [c] = await sql`select c.*, v.name as vname, u.full_name, d.full_name as dname, p.id as pid from gtip_checks c left join tariff_versions v on v.id = c.version_id left join users u on u.id = c.checked_by left join users d on d.id = c.decided_by left join products p on p.id = c.product_id where c.id = ${id}`;
  if (!c) notFound();
  const line = async (code: string | null) => { if (!code) return null; const [l] = await sql`select full_desc from tariff_lines where version_id = ${c.version_id} and code = ${code}`; return l?.full_desc ?? null; };
  const inp = c.input as { name?: string; brand?: string; model?: string; specs?: string };
  const free = c.model === 'SERBEST SORGU';
  const code: string | null = c.decision_code ?? (c.result === 'uyumlu' ? c.user_code : c.result === 'eksik_bilgi' ? null : c.suggested_code);
  const [cls] = RES[c.result] ?? ['w', c.result];
  const alts = (c.alternatives ?? []) as { code: string; desc: string; fit: string; reason: string }[];
  const hist = (c.history ?? []) as { code: string; source: string; checked: boolean }[];
  const q = new URLSearchParams({ tekrar: c.id }).toString();
  return (<>
    <PageHead title={free ? `Serbest sorgu · ${inp.name ?? ''}` : `GTİP kontrolü · ${c.model}`} sub={`${new Date(c.checked_at).toLocaleString('tr-TR')} · ${c.full_name ?? '—'} · ${c.vname ?? ''}`}>
      <Link className="btn" href="/gumruk">← Gümrük ve GTİP</Link>
      <Link className="btn k" href={`/gumruk?${q}#serbest`}>Bu bilgilerle yeniden sorgula</Link>
      {c.pid && <Link className="btn" href={`/urunler/${c.pid}#gtip-kontrol`}>Ürüne git</Link>}
    </PageHead>
    <div className="card" style={{ marginBottom: 16 }}>
      <h2>Sorgulanan ürün</h2>
      <dl className="kv"><dt>Ürün adı</dt><dd>{inp.name || '—'}</dd><dt>Marka</dt><dd>{inp.brand || '—'}</dd><dt>Model</dt><dd>{free ? (inp.model || '—') : c.model}</dd><dt>Teknik özellikler</dt><dd>{inp.specs || '—'}</dd><dt>Girilen GTİP</dt><dd className="mono">{c.user_code ? dotted(c.user_code) : '—'}</dd></dl>
      <div className={`gres ${cls}`}>
        <h3>{c.result === 'uyumlu' ? '✓ GTİP kontrol edildi. Tarife açıklaması ve ürün bilgileri uyumlu.' : c.result === 'uyumsuz' ? '⚠ GTİP UYUMSUZLUĞU TESPİT EDİLDİ' : c.result === 'bulunamadi' ? '⚠ GTİP UYUMSUZLUĞU: kod resmî cetvelde yok veya 12 hane değil' : c.result === 'oneri' ? `Önerilen GTİP: ${dotted(c.suggested_code)}` : 'Otomatik onay verilemedi: teknik bilgi yetersiz'}</h3>
        {c.user_code && <div className="sml"><b className="mono">{dotted(c.user_code)}</b> · {(await line(c.user_code)) ?? 'Resmî cetvelde bulunamadı'}</div>}
        {c.reasoning && <p className="sml">{c.reasoning}</p>}
        {c.result === 'eksik_bilgi' && <ul className="sml">{(c.missing as string[]).map(m => <li key={m}>{m}</li>)}</ul>}
      </div>
      {alts.length > 0 && <><h3 style={{ fontSize: 14.5, margin: '10px 0 4px' }}>Öneri ve alternatifler</h3>
        {alts.map(a => <div className="galt" key={a.code}><b className="mono">{dotted(a.code)}</b> <span className={`pill ${a.fit === 'yuksek' ? 'ok' : 'n'}`}>{FIT[a.fit] ?? a.fit}</span><div className="sml">{a.desc}</div>{a.reason && <div className="sml muted">{a.reason}</div>}</div>)}</>}
      {hist.length > 0 && <div className="ghist"><b>Geçmiş kayıtlar (karşılaştırma için):</b> {hist.map(h => `${dotted(h.code)} — ${h.source}${h.checked ? '' : ' (kontrol edilmemiş)'}`).join(' · ')}</div>}
      <p className="sml muted" style={{ marginBottom: 0 }}>Karar: {c.decision ? `${c.decision === 'onaylandi' ? 'Onaylandı' : 'Kullanıcı kendi kodunda kaldı'} · ${dotted(c.decision_code)} · ${new Date(c.decided_at).toLocaleString('tr-TR')} · ${c.dname ?? ''}${c.decision_note ? ` · Gerekçe: ${c.decision_note}` : ''}` : free ? 'Serbest sorgu (ürüne kaydedilmez)' : 'Karar verilmedi'}</p>
    </div>
    {code && <div className="card" style={{ marginBottom: 16 }}><Feasibility code={code} checkId={c.id} initial={c.feas ?? null} model={free ? (inp.model ?? '') : c.model} /><Obligations code={code} name={inp.name ?? ''} specs={inp.specs ?? ''} model={free ? (inp.model ?? '') : c.model} brand={inp.brand ?? ''} /></div>}
  </>);
}
