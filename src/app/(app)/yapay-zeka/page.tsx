import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, Empty } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import { aiBalance, aiBudget, aiProvider } from '@/lib/ai';
import { fmtNum, fmtDate } from '@/lib/domain';
import { saveBudget } from '../radar/actions';
import { setBalance, addCredit } from './actions';

const BUY = 'https://platform.claude.com/settings/billing';

export const dynamic = 'force-dynamic';
const FEAT: Record<string, string> = { belge: 'Belge okuma', gtip: 'GTİP kontrolü', yukumluluk: 'Yükümlülük araştırması', foto: 'Fotoğraftan ürün tanıma', radar_mevzuat: 'Radar: Resmî Gazete yorumu', radar_haber: 'Radar: günlük haber özeti', diger: 'Diğer' };
const usd = (n: number, d = 2) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' $';
const TZ = sql`'Europe/Istanbul'`;

export default async function Page({ searchParams }: { searchParams: Promise<{ ay?: string }> }) {
  const me = await requireUser('yapayzeka');
  const sp = await searchParams;
  const months = await sql`select to_char(gs, 'YYYY-MM') as m from generate_series(date_trunc('month', now() at time zone ${TZ}) - interval '5 months', date_trunc('month', now() at time zone ${TZ}), interval '1 month') gs order by gs desc`;
  const cur = months[0].m as string;
  const ay = /^\d{4}-\d{2}$/.test(sp.ay ?? '') ? sp.ay! : cur;
  const from = sql`(${ay + '-01'}::date::timestamp at time zone ${TZ})`, to = sql`((${ay + '-01'}::date + interval '1 month')::timestamp at time zone ${TZ})`;
  const b = await aiBudget(), bal = await aiBalance();
  const [k] = await sql`select
    coalesce(sum(cost_usd) filter (where at >= ${from} and at < ${to}), 0)::float as month,
    count(*) filter (where at >= ${from} and at < ${to})::int as calls,
    coalesce(sum(cost_usd) filter (where at >= (now() at time zone ${TZ})::date::timestamp at time zone ${TZ}), 0)::float as today,
    coalesce(sum(cost_usd) filter (where at > now() - interval '30 days'), 0)::float as d30,
    coalesce(sum(cost_usd), 0)::float as all_time, min(at) as first from ai_usage`;
  const day = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', day: 'numeric' }).format(new Date()));
  const [yy, mm] = cur.split('-').map(Number); const dim = new Date(yy, mm, 0).getDate();
  const forecast = ay === cur && day > 0 ? b.spent / day * dim : null;
  const daily = await sql`select to_char(d, 'YYYY-MM-DD') as d, coalesce(sum(u.cost_usd), 0)::float as c, count(u.id)::int as n
    from generate_series((now() at time zone ${TZ})::date - 29, (now() at time zone ${TZ})::date, interval '1 day') d
    left join ai_usage u on (u.at at time zone ${TZ})::date = d::date group by d order by d`;
  const byFeat = await sql`select feature, count(*)::int as n, sum(input_tokens)::int as i, sum(output_tokens)::int as o, sum(web_searches)::int as w, sum(cost_usd)::float as c from ai_usage where at >= ${from} and at < ${to} group by feature order by c desc`;
  const byFile = await sql`select f.file_no, f.title, count(*)::int as n, sum(u.cost_usd)::float as c from ai_usage u join import_files f on f.id = u.file_id group by f.file_no, f.title order by c desc limit 30`;
  const byUser = await sql`select coalesce(us.full_name, 'Otomatik (radar, sabah taraması)') as who, count(*)::int as n, sum(u.cost_usd)::float as c from ai_usage u left join users us on us.id = u.user_id where u.at >= ${from} and u.at < ${to} group by 1 order by c desc`;
  const lastCalls = await sql`select u.at, u.feature, u.ref, u.input_tokens, u.output_tokens, u.web_searches, u.cost_usd::float as c, f.file_no, us.full_name from ai_usage u left join import_files f on f.id = u.file_id left join users us on us.id = u.user_id order by u.at desc limit 20`;
  const [pr] = await sql`select value from app_settings where key = 'ai_fiyat'`;
  const p = (pr?.value ?? {}) as { girdi_mtok?: number; cikti_mtok?: number; arama_adet?: number; kaynak?: string };
  const max = Math.max(0.01, ...daily.map(d => d.c as number));
  const pctUsed = b.limit ? Math.min(100, b.spent / b.limit * 100) : 0;
  return <>
    <PageHead title="Yapay zekâ maliyeti" sub="Paneldeki tüm yapay zekâ işlerinin harcaması: belge okuma, GTİP kontrolü, yükümlülük araştırması, fotoğraftan tanıma ve ekonomik radar." />
    {aiProvider() !== 'anthropic' && <div className="msg w" style={{ marginBottom: 14 }}>Yapay zekâ anahtarı tanımlı değil; harcama oluşmaz.</div>}
    <div className="card"><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <div><div className="sml muted">Kalan bakiye (tahmini)</div>
        <div style={{ fontSize: 32, fontWeight: 700, lineHeight: 1.25, color: bal?.low ? 'var(--red)' : undefined }}>{bal ? usd(bal.left) : 'Henüz yazılmadı'}</div>
        <div className="sml muted">{!bal ? 'Anthropic sayfasındaki bakiyenizi bir kez yazın, program harcadıkça düşer.' : <>{bal.low ? 'Bakiye azaldı, kredi almanız iyi olur. ' : ''}{bal.days == null ? '' : `Son iki haftanın hızıyla yaklaşık ${fmtNum(bal.days)} gün yeter. `}Son güncelleme: {bal.at.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}</>}</div></div>
      <a className="btn p" href={BUY} target="_blank" rel="noopener noreferrer">Kredi satın al</a></div>
      {me.role === 'yonetici' && <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', marginTop: 16, paddingTop: 10, borderTop: '1px solid var(--ln)' }}>
        {bal && <ActionForm action={addCredit} submit="Bakiyeye ekle" resetOnOk><label htmlFor="ekle">Kredi aldınız mı? Aldığınız tutar ($)</label><input id="ekle" name="tutar" className="fi" inputMode="decimal" required placeholder="ör. 25" /></ActionForm>}
        <ActionForm action={setBalance} submit={bal ? 'Bakiyeyi düzelt' : 'Kaydet'} resetOnOk><label htmlFor="bakiye">Anthropic’te görünen bakiye ($)</label><input id="bakiye" name="tutar" className="fi" inputMode="decimal" required placeholder="ör. 18,40" /></ActionForm></div>}
    </div>
    <div className="kpis">
      <div className={'kpi' + (b.over ? ' r' : '')}><span>Bu ay</span><b>{usd(b.spent)}</b><small>{b.limit ? `tavan ${usd(b.limit, 0)} · %${fmtNum(pctUsed, 0)}` : 'tavan yok'}</small></div>
      <div className="kpi"><span>Ay sonu tahmini</span><b>{forecast == null ? '—' : usd(forecast)}</b><small>bugüne kadarki hızla</small></div>
      <div className="kpi"><span>Bugün</span><b>{usd(k.today)}</b><small>İstanbul saatiyle</small></div>
      <div className="kpi"><span>Son 30 gün</span><b>{usd(k.d30)}</b><small>{k.first ? `kayıt ${fmtDate(new Date(k.first).toISOString().slice(0, 10))} tarihinden beri` : 'henüz kayıt yok'}</small></div>
    </div>
    {b.limit > 0 && <div className="card" style={{ padding: '12px 16px' }}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}><span>Aylık bütçe kullanımı</span><b>{usd(b.spent)} / {usd(b.limit, 0)}</b></div>
      <div style={{ height: 10, background: 'var(--nb)', borderRadius: 6, marginTop: 6, overflow: 'hidden' }}><div style={{ width: `${pctUsed}%`, height: '100%', background: pctUsed >= 100 ? 'var(--red)' : pctUsed >= 80 ? 'var(--wk)' : 'var(--ok)' }} /></div></div>}
    <div className="card"><h2>Son 30 gün (günlük)</h2>
      {!daily.some(d => d.c > 0) ? <Empty>Bu dönemde yapay zekâ kullanılmadı.</Empty> :
        <svg viewBox="0 0 600 140" style={{ width: '100%', height: 170 }} role="img" aria-label="Günlük yapay zekâ harcaması">
          {daily.map((d, i) => { const h = (d.c as number) / max * 95; return <g key={d.d as string}><rect x={i * 20 + 2} y={120 - h} width={16} height={Math.max(h, d.c ? 1 : 0)} fill="#d0021b" rx={2}><title>{`${fmtDate(d.d as string)}: ${usd(d.c as number)} (${d.n} çağrı)`}</title></rect>
            {i % 5 === 0 && <text x={i * 20 + 10} y={136} fontSize="10" textAnchor="middle" fill="#777">{(d.d as string).slice(8, 10)}.{(d.d as string).slice(5, 7)}</text>}</g>; })}
          <text x="2" y="11" fontSize="10" fill="#777">en yüksek gün: {usd(max)}</text></svg>}
    </div>
    <div className="card"><h2 style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>İşleve göre <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{months.map(m => <Link key={m.m} className={'btn sm' + (m.m === ay ? ' k' : '')} href={`/yapay-zeka?ay=${m.m}`}>{(m.m as string).slice(5)}.{(m.m as string).slice(0, 4)}</Link>)}</span></h2>
      {!byFeat.length ? <Empty>Bu ay yapay zekâ kullanılmadı.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>İşlev</th><th className="n">Çağrı</th><th className="n">Girdi (token)</th><th className="n">Çıktı (token)</th><th className="n">Web araması</th><th className="n">Tutar</th><th className="n">Pay</th></tr></thead><tbody>
        {byFeat.map(r => <tr key={r.feature}><td>{FEAT[r.feature] ?? r.feature}</td><td className="n">{r.n}</td><td className="n">{fmtNum(r.i)}</td><td className="n">{fmtNum(r.o)}</td><td className="n">{r.w}</td><td className="n"><b>{usd(r.c)}</b></td><td className="n">%{fmtNum(k.month ? r.c / k.month * 100 : 0, 0)}</td></tr>)}
        <tr><td><b>Toplam</b></td><td className="n"><b>{k.calls}</b></td><td colSpan={3} /><td className="n"><b>{usd(k.month)}</b></td><td /></tr></tbody></table></div>}</div>
    <div className="g2">
      <div className="card"><h2>İthalat dosyasına göre</h2>{!byFile.length ? <Empty>Dosyaya bağlı harcama henüz yok. Belge okumaları dosyasıyla birlikte kaydedilir.</Empty> : <table className="t"><thead><tr><th>Dosya</th><th className="n">Çağrı</th><th className="n">Tutar</th></tr></thead><tbody>
        {byFile.map(r => <tr key={r.file_no}><td><Link href={`/dosyalar/${r.file_no}`}><DosyaNo no={r.file_no} alt /></Link><div className="sml muted">{r.title}</div></td><td className="n">{r.n}</td><td className="n">{usd(r.c)}</td></tr>)}</tbody></table>}
        <p className="sml muted">Tüm zamanlar. GTİP, yükümlülük ve radar işleri bir dosyaya bağlı olmadığı için burada görünmez.</p></div>
      <div className="card"><h2>Kim başlattı (bu ay)</h2>{!byUser.length ? <Empty>Kayıt yok.</Empty> : <table className="t"><thead><tr><th>Kullanıcı</th><th className="n">Çağrı</th><th className="n">Tutar</th></tr></thead><tbody>
        {byUser.map(r => <tr key={r.who}><td>{r.who}</td><td className="n">{r.n}</td><td className="n">{usd(r.c)}</td></tr>)}</tbody></table>}</div>
    </div>
    <div className="card"><h2>Son 20 çağrı</h2>{!lastCalls.length ? <Empty>Kayıt yok.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Zaman</th><th>İşlev</th><th>İş</th><th>Dosya</th><th>Kullanıcı</th><th className="n">Token (girdi/çıktı)</th><th className="n">Tutar</th></tr></thead><tbody>
      {lastCalls.map((r, i) => <tr key={i}><td className="sml">{new Date(r.at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}</td><td>{FEAT[r.feature] ?? r.feature}</td><td className="sml">{r.ref ?? '—'}{r.web_searches ? ` · ${r.web_searches} arama` : ''}</td><td>{r.file_no ? <Link href={`/dosyalar/${r.file_no}`}><DosyaNo no={r.file_no} alt /></Link> : '—'}</td><td className="sml">{r.full_name ?? 'Otomatik'}</td><td className="n sml">{fmtNum(r.input_tokens)} / {fmtNum(r.output_tokens)}</td><td className="n">{usd(r.c, 3)}</td></tr>)}</tbody></table></div>}</div>
    <div className="card"><h2>Aylık bütçe</h2>
      <ActionForm action={saveBudget} submit="Kaydet"><div className="form-grid">
        <div><label htmlFor="aylik_usd">Aylık tavan (USD, 0 = sınırsız)</label><input id="aylik_usd" name="aylik_usd" className="fi" inputMode="decimal" defaultValue={String(b.limit)} /></div>
        <div className="full"><label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" name="tum_isleri_durdur" value="1" defaultChecked={b.stopAll} />Tavan dolunca belge okuma, GTİP ve yükümlülük sorgularını da durdur</label>
          <p className="sml muted" style={{ margin: '4px 0 0' }}>İşaretli değilse tavan dolunca yalnızca radarın yapay zekâ işleri durur; belge okuma ve GTİP sorguları devam eder. %80’e gelince ana panelde uyarı çıkar.</p></div></div></ActionForm></div>
    <p className="note">Tutarlar her çağrının kelime (token) sayısından hesaplanan tahmindir: girdi {p.girdi_mtok ?? 2} $ / 1 milyon token, çıktı {p.cikti_mtok ?? 10} $ / 1 milyon token, web araması {p.arama_adet ?? 0.01} $ / adet ({p.kaynak ?? 'Anthropic fiyat listesi'}). Kesin fatura Anthropic Console’dadır (platform.claude.com → Billing). Kayıt 22.12.2026’da başladı; daha önceki kullanım yalnızca Console’da görünür.</p>
  </>;
}
