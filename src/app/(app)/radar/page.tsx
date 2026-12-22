import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, Empty } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import { aiBudget } from '@/lib/ai';
import { CHINA_HOLIDAYS, CHINA_HOLIDAY_SRC } from '@/lib/radar';
import { landedCost, costInput, num, fmtDate, fmtNum, todayIst, STATUS } from '@/lib/domain';
import { SeenButton, ScanButton } from './Buttons';
import { addQuote, deleteQuote, saveBudget } from './actions';

export const dynamic = 'force-dynamic';
const TABS = [['rapor', 'Günlük rapor'], ['doviz', 'Döviz'], ['cin', 'Çin'], ['gumruk', 'Gümrük ve GTİP'], ['navlun', 'Navlun ve lojistik'], ['etki', 'Dosyalara etki'], ['gecmis', 'Geçmiş'], ['ayarlar', 'Ayarlar ve maliyet']] as const;
const CAT: Record<string, string> = { doviz: 'Döviz', ekonomi: 'Ekonomi', cin: 'Çin', gumruk: 'Gümrük', navlun: 'Navlun', lojistik: 'Lojistik' };
const LVL: Record<string, string> = { yuksek: 'YÜKSEK', orta: 'ORTA', dusuk: 'DÜŞÜK' };
const FEAT: Record<string, string> = { belge: 'Belge okuma', gtip: 'GTİP kontrolü', yukumluluk: 'Yükümlülük araştırması', foto: 'Fotoğraftan ürün tanıma', radar_mevzuat: 'Radar: mevzuat yorumu', radar_haber: 'Radar: günlük haber özeti', diger: 'Diğer' };
const tl = (n: number) => Math.round(n).toLocaleString('tr-TR') + ' ₺';
const usdf = (n: number, d = 0) => n.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' $';
const chg = (a?: number, b?: number) => (a && b ? (a / b - 1) * 100 : null);

type Ev = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function EventCard({ e }: { e: Ev }) {
  const color = e.kind === 'firsat' ? 'var(--ok)' : e.kind === 'risk' ? (e.level === 'yuksek' ? 'var(--red)' : 'var(--wk)') : 'var(--mu)';
  const imp = (e.impact ?? {}) as { files?: string[]; amount_try?: number | null; amount_usd?: number | null };
  return <div style={{ borderLeft: `5px solid ${color}`, background: 'var(--pn)', border: '1px solid var(--ln)', borderLeftWidth: 5, borderLeftColor: color, borderRadius: 6, padding: '10px 12px', marginBottom: 10, opacity: e.seen_at ? 0.7 : 1 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
      <div><span className={'pill ' + (e.kind === 'firsat' ? 'ok' : e.kind === 'risk' ? (e.level === 'yuksek' ? 'r' : 'w') : 'n')}>{e.kind === 'firsat' ? 'FIRSAT' : e.kind === 'risk' ? 'RİSK' : 'BİLGİ'} · {LVL[e.level]}</span>{' '}
        <span className="pill n">{CAT[e.cat]}</span>{' '}{!e.verified && <span className="pill w" title="Resmî kaynaktan gelmedi; haber veya tahmin">doğrulanmamış</span>}</div>
      {!e.seen_at ? <SeenButton ids={[Number(e.id)]} /> : <span className="sml muted">görüldü {fmtDate(String(e.seen_at).slice(0, 10))}</span>}
    </div>
    <b style={{ display: 'block', marginTop: 6 }}>{e.title}</b>
    <div style={{ whiteSpace: 'pre-line', fontSize: 14, marginTop: 4 }}>{e.body}</div>
    {e.effective && <div className="sml" style={{ marginTop: 4 }}><b>Yürürlük:</b> {fmtDate(e.effective)}</div>}
    {(imp.amount_try != null || imp.files?.length) ? <div className="sml" style={{ marginTop: 4 }}>{imp.files?.length ? <>Etkilenen dosyalar: {imp.files.map((f, i) => <span key={f}>{i ? ', ' : ''}<Link href={`/dosyalar/${f}`}>{f}</Link></span>)}. </> : null}{imp.amount_try != null ? <>Tahmini mali etki: <b>{tl(imp.amount_try)}</b>{imp.amount_usd != null ? ` (${usdf(imp.amount_usd)})` : ''}</> : null}</div> : null}
    {e.action && <div className="sml" style={{ marginTop: 4 }}><b>Öneri:</b> {e.action}</div>}
    <div className="sml muted" style={{ marginTop: 4 }}>Kaynak: {e.source_url ? <a href={e.source_url} target="_blank" rel="noopener noreferrer">{e.source_name || 'bağlantı'}</a> : (e.source_name || '—')}{e.source_date ? ` · ${fmtDate(e.source_date)}` : ''} · kaydedildi {new Date(e.created_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}{e.by_ai ? ' · yapay zekâ özeti' : ''}</div>
  </div>;
}
const List = ({ rows, empty }: { rows: Ev[]; empty: string }) => !rows.length ? <Empty>{empty}</Empty> : <>{rows.map(e => <EventCard key={e.id} e={e} />)}</>;

export default async function Page({ searchParams }: { searchParams: Promise<{ sekme?: string; kat?: string }> }) {
  const me = await requireUser('radar');
  const sp = await searchParams;
  const tab = TABS.some(t => t[0] === sp.sekme) ? sp.sekme! : 'rapor';
  const today = todayIst();
  const fx = await sql`select day::text, code, rate::float from radar_fx where day > ${today}::date - 45 order by day desc`;
  const last = (code: string, i = 0) => fx.filter(r => r.code === code)[i] as { day: string; rate: number } | undefined;
  const budget = await aiBudget();
  const [rep] = await sql`select day::text, data, created_at from radar_reports order by day desc limit 1`;
  const levelOrder = sql`case level when 'yuksek' then 0 when 'orta' then 1 else 2 end`;
  const head = <PageHead title="Ekonomik radar" sub="Döviz, mevzuat, Çin piyasası, navlun ve lojistik gelişmelerinin ithalat dosyalarınıza etkisi. Her sabah 07:00'de kendiliğinden taranır; ithalat kayıtlarınızı değiştirmez.">
    <span className="sml muted">Son tarama: {rep ? new Date(rep.created_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' }) : 'henüz yok'}</span></PageHead>;
  const tabs = <nav className="tabs">{TABS.map(([k, l]) => <Link key={k} href={`/radar?sekme=${k}`} className={tab === k ? 'on' : ''}>{l}</Link>)}</nav>;
  const errors = ((rep?.data as { errors?: string[] } | undefined)?.errors ?? []);
  const errBox = errors.length ? <div className="msg w" style={{ marginBottom: 14 }}>Son taramada bazı kaynaklara ulaşılamadı: {errors.join(' · ')}. Bu bölümlerin bilgisi eski olabilir.</div> : null;

  // ───── Günlük rapor
  if (tab === 'rapor') {
    const open = await sql`select ${levelOrder} as lo, * from radar_events where seen_at is null or created_at::date = ${today}::date order by seen_at nulls first, lo, id desc limit 60`;
    const risks = open.filter(e => e.kind === 'risk'), opps = open.filter(e => e.kind === 'firsat'), info = open.filter(e => e.kind === 'bilgi');
    const actions = open.filter(e => e.action && !e.seen_at).slice(0, 8);
    const [{ files }] = await sql`select count(*)::int as files from import_files where status < 6 and not is_historic`;
    const [{ unpaid }] = await sql`select coalesce(sum(p.amount), 0)::float as unpaid from payments p join import_files f on f.id = p.file_id where p.paid_at is null and f.status < 6 and coalesce(p.currency, 'USD') = 'USD'`;
    const k = (code: string) => { const a = last(code), b = last(code, 1); const c = chg(a?.rate, b?.rate); return <div className="kpi"><span>{code}/TL (TCMB satış)</span><b>{a ? a.rate.toLocaleString('tr-TR', { minimumFractionDigits: 4 }) : '—'}</b><small style={{ color: c == null ? undefined : c > 0 ? 'var(--red)' : 'var(--ok)' }}>{c == null ? (a ? fmtDate(a.day) : 'tarama bekleniyor') : `${c > 0 ? '▲' : '▼'} %${fmtNum(Math.abs(c), 2)} · ${fmtDate(a!.day)}`}</small></div>; };
    const unseen = open.filter(e => !e.seen_at).map(e => Number(e.id));
    return <>{head}{tabs}{errBox}
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>{k('USD')}{k('EUR')}{k('CNY')}
        <div className="kpi"><span>Açık ithalat dosyası</span><b>{files}</b><small>teslim edilmemiş</small></div>
        <div className="kpi"><span>Ödenmemiş bakiye</span><b>{usdf(unpaid)}</b><small>{last('USD') ? `≈ ${tl(unpaid * last('USD')!.rate)}` : ''}</small></div>
        <div className={'kpi' + (budget.over ? ' r' : '')}><span>Yapay zekâ bu ay</span><b>{usdf(budget.spent, 2)}</b><small>tavan {budget.limit ? usdf(budget.limit) : 'yok'}</small></div></div>
      {!rep && <div className="msg w" style={{ marginBottom: 14 }}>Radar henüz hiç çalışmadı. İlk taramayı <Link href="/radar?sekme=ayarlar">Ayarlar</Link> sekmesinden başlatabilirsiniz; sonra her sabah kendiliğinden çalışır.</div>}
      <div className="card"><h2 style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>Önemli riskler {unseen.length > 1 && <SeenButton ids={unseen} label={`Tümünü gördüm (${unseen.length})`} />}</h2><List rows={risks} empty="Şu an dikkat gerektiren bir risk yok." /></div>
      <div className="card"><h2>Fırsatlar</h2><List rows={opps} empty="Yeni bir fırsat yok." /></div>
      <div className="card"><h2>Bilgi: mevzuat, ekonomi ve piyasa</h2><List rows={info} empty="Önemli bir gelişme yok." /></div>
      <div className="card"><h2>Yapılması gerekenler</h2>{!actions.length ? <Empty>Şu an önerilen bir işlem yok.</Empty> : <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>{actions.map(e => <li key={e.id}>{e.action} <span className="sml muted">({e.title})</span></li>)}</ol>}</div>
      <p className="note">Raporda yalnızca ithalat kararlarınızı etkileyebilecek gelişmeler yer alır. “Doğrulanmamış” etiketli maddeler haber kaynaklarından gelir; kesin bilgi olarak kullanmadan önce teyit edin. Mali etki hesapları panel verinizle programın kendisi tarafından yapılır.</p></>;
  }

  // ───── Döviz
  if (tab === 'doviz') {
    const days = [...new Set(fx.map(r => r.day as string))].slice(0, 30);
    const get = (d: string, c: string) => fx.find(r => r.day === d && r.code === c)?.rate as number | undefined;
    const usdSeries = days.map(d => get(d, 'USD')).filter(Boolean).reverse() as number[];
    const mn = Math.min(...usdSeries), mx = Math.max(...usdSeries);
    const pts = usdSeries.map((v, i) => `${(i / Math.max(1, usdSeries.length - 1)) * 600},${mx === mn ? 60 : 110 - ((v - mn) / (mx - mn)) * 100}`).join(' ');
    const unpaid = await sql`select f.file_no, p.kind, p.amount::float, coalesce(p.currency, 'USD') as currency, p.due_date::text from payments p join import_files f on f.id = p.file_id where p.paid_at is null and f.status < 6 order by p.due_date nulls last`;
    const wk = (c: string) => fx.filter(r => r.code === c && r.day <= new Date(Date.parse(today) - 7 * 864e5).toISOString().slice(0, 10))[0]?.rate as number | undefined;
    const ev = await sql`select * from radar_events where cat in ('doviz','ekonomi') order by id desc limit 30`;
    return <>{head}{tabs}{errBox}
      <div className="card"><h2>USD/TL son {usdSeries.length} iş günü</h2>{usdSeries.length < 2 ? <Empty>Kur geçmişi ilk taramadan sonra oluşur.</Empty> :
        <svg viewBox="0 0 600 120" style={{ width: '100%', maxWidth: 700, height: 140 }} role="img" aria-label="USD/TL grafiği"><polyline points={pts} fill="none" stroke="#d0021b" strokeWidth="2.5" /><text x="0" y="118" fontSize="11" fill="#666">{mn.toFixed(2)}</text><text x="0" y="12" fontSize="11" fill="#666">{mx.toFixed(2)}</text></svg>}
        <div className="scroll"><table className="t"><thead><tr><th>Tarih</th><th className="n">USD</th><th className="n">EUR</th><th className="n">CNY</th></tr></thead><tbody>
          {days.slice(0, 15).map(d => <tr key={d}><td>{fmtDate(d)}</td><td className="n">{get(d, 'USD')?.toFixed(4) ?? '—'}</td><td className="n">{get(d, 'EUR')?.toFixed(4) ?? '—'}</td><td className="n">{get(d, 'CNY')?.toFixed(4) ?? '—'}</td></tr>)}</tbody></table></div>
        <p className="sml muted">Kaynak: TCMB döviz satış kurları (günlük, resmî).</p></div>
      <div className="card"><h2>Ödenmemiş bakiyelerin kur riski</h2>{!unpaid.length ? <Empty>Ödenmemiş ödeme yok.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Ödeme</th><th className="n">Tutar</th><th>Vade</th><th className="n">Bugünkü TL karşılığı</th><th className="n">Bir haftalık kur farkı</th></tr></thead><tbody>
        {unpaid.map((p, i) => { const r = last(p.currency)?.rate, w = wk(p.currency); return <tr key={i}><td><Link href={`/dosyalar/${p.file_no}?sekme=odemeler`}>{p.file_no}</Link></td><td>{p.kind}</td><td className="n">{fmtNum(p.amount)} {p.currency}</td><td>{fmtDate(p.due_date)}</td><td className="n">{r ? tl(p.amount * r) : '—'}</td><td className="n" style={{ color: r && w ? (r > w ? 'var(--red)' : 'var(--ok)') : undefined }}>{r && w ? (r > w ? '+' : '') + tl(p.amount * (r - w)) : '—'}</td></tr>; })}</tbody></table></div>}</div>
      <div className="card"><h2>Döviz ve ekonomi uyarıları</h2><List rows={ev} empty="Henüz uyarı yok. Günlük %1,5 veya haftalık %3 üzeri kur hareketlerinde uyarı oluşur." /></div></>;
  }

  // ───── Çin
  if (tab === 'cin') {
    const ev = await sql`select * from radar_events where cat = 'cin' order by id desc limit 30`;
    return <>{head}{tabs}{errBox}
      <div className="card"><h2>Çin resmî tatilleri (2027)</h2><div className="scroll"><table className="t"><thead><tr><th>Tatil</th><th>Tarih</th><th>Durum</th><th>Not</th></tr></thead><tbody>
        {CHINA_HOLIDAYS.map(h => { const d = Math.round((Date.parse(h.start) - Date.parse(today)) / 864e5); const past = Date.parse(h.end) < Date.parse(today);
          return <tr key={h.start}><td><b>{h.name}</b></td><td>{fmtDate(h.start)}{h.end !== h.start ? ` – ${fmtDate(h.end)}` : ''}</td><td>{past ? <span className="pill n">geçti</span> : d <= 0 ? <span className="pill r">şu an tatil</span> : <span className={'pill ' + (d <= 30 ? 'w' : 'n')}>{d} gün kaldı</span>}</td><td className="sml">{'note' in h ? h.note : ''}</td></tr>; })}</tbody></table></div>
        <p className="sml muted">Kaynak: <a href={CHINA_HOLIDAY_SRC.url} target="_blank" rel="noopener noreferrer">{CHINA_HOLIDAY_SRC.name}</a>. Yükleme tarihi (ETD) uzun tatillere 3 hafta yakın olan açık dosyalar için otomatik uyarı verilir.</p></div>
      <div className="card"><h2>Çin piyasası gelişmeleri</h2><List rows={ev} empty="Henüz gelişme yok. Üretim, hammadde ve ihracat haberleri günlük haber özetinde toplanır." /></div></>;
  }

  // ───── Gümrük
  if (tab === 'gumruk') {
    const ev = await sql`select * from radar_events where cat = 'gumruk' order by id desc limit 40`;
    const srcs = await sql`select key, value, checked_at, changed_at from radar_sources where key in ('resmigazete','damping_listesi','korunma_listesi')`;
    const ms = await sql`select kind, max(source_name) as n, count(*)::int as c from trade_measures group by kind order by kind`;
    const sname: Record<string, string> = { resmigazete: 'Resmî Gazete (günlük)', damping_listesi: 'Damping/sübvansiyon yürürlükteki önlemler', korunma_listesi: 'Korunma önlemleri' };
    return <>{head}{tabs}{errBox}
      <div className="card"><h2>Takip edilen resmî kaynaklar</h2><div className="scroll"><table className="t"><thead><tr><th>Kaynak</th><th>Son kontrol</th><th>Son değişiklik</th></tr></thead><tbody>
        {Object.keys(sname).map(k => { const r = srcs.find(x => x.key === k); return <tr key={k}><td>{sname[k]}{k === 'resmigazete' && r?.value?.last ? <span className="sml muted"> · {fmtDate(r.value.last)} sayısına kadar okundu</span> : null}</td><td>{r?.checked_at ? new Date(r.checked_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' }) : 'henüz yok'}</td><td>{r?.changed_at ? new Date(r.changed_at).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' }) : '—'}</td></tr>; })}</tbody></table></div>
        <p className="sml muted">Sistemdeki önlem tabloları: {ms.map(m => `${m.kind} (${m.c} kayıt${m.n ? ', ' + m.n : ''})`).join(' · ') || 'yok'}. Resmî Gazete’de yalnızca ithalat, gümrük, vergi, gözetim, damping, TSE/CE ve etiketle ilgili başlıklar yapay zekâya yorumlatılır; diğerleri ücretsiz elenir.</p></div>
      <div className="card"><h2>Mevzuat ve GTİP değişiklikleri</h2><List rows={ev} empty="Henüz ürünlerinizi ilgilendiren bir mevzuat değişikliği bulunmadı." /></div></>;
  }

  // ───── Navlun ve lojistik
  if (tab === 'navlun') {
    const q = await sql`select * from freight_quotes order by quote_date desc, id desc limit 60`;
    const tr = await sql`select avg(eta - etd)::float as avg, min(eta - etd) as mn, max(eta - etd) as mx, count(*)::int as n from import_files where etd is not null and eta is not null and eta > etd and status >= 4`;
    const ev = await sql`select * from radar_events where cat in ('navlun','lojistik') order by id desc limit 30`;
    const isAdmin = me.role === 'yonetici';
    const QT = ({ rows }: { rows: Ev[] }) => <div className="scroll"><table className="t"><thead><tr><th>Tarih</th><th>Firma / endeks</th><th>Rota</th><th>Konteyner</th><th className="n">Tutar</th><th>Geçerlilik</th><th>Transit</th><th>Kaynak</th>{isAdmin && <th />}</tr></thead><tbody>
      {rows.map(r => <tr key={r.id}><td>{fmtDate(r.quote_date)}</td><td>{r.forwarder}{r.note ? <div className="sml muted">{r.note}</div> : null}</td><td>{r.pol} → {r.pod}</td><td>{r.container}</td><td className="n"><b>{usdf(num(r.amount_usd))}</b></td><td>{r.valid_until ? fmtDate(r.valid_until) : '—'}</td><td>{r.transit_days ? `${r.transit_days} gün` : '—'}</td>
        <td className="sml">{r.source_url ? <a href={r.source_url} target="_blank" rel="noopener noreferrer">bağlantı</a> : r.kind === 'teklif' ? 'forwarder teklifi' : '—'}</td>
        {isAdmin && <td><ActionForm action={deleteQuote} confirm="Bu kayıt silinsin mi?"><input type="hidden" name="id" value={r.id} /><button className="btn sm">Sil</button></ActionForm></td>}</tr>)}</tbody></table></div>;
    const real = q.filter(r => r.kind === 'teklif'), idx = q.filter(r => r.kind === 'endeks');
    return <>{head}{tabs}{errBox}
      <div className="card"><h2><span className="pill ok">Gerçek teklifler</span> forwarder’lardan gelen</h2>{!real.length ? <Empty>Henüz teklif girilmedi. Forwarder’dan gelen her teklifi aşağıdan ekleyin; radar bir öncekiyle karşılaştırır.</Empty> : <QT rows={real} />}</div>
      <div className="card"><h2>Navlun teklifi ekle</h2><ActionForm action={addQuote} submit="Teklifi kaydet" resetOnOk><div className="form-grid">
        <div><label htmlFor="quote_date">Teklif tarihi *</label><input id="quote_date" name="quote_date" type="date" className="fi" defaultValue={today} required /></div>
        <div><label htmlFor="valid_until">Geçerlilik (son gün)</label><input id="valid_until" name="valid_until" type="date" className="fi" /></div>
        <div><label htmlFor="forwarder">Forwarder / firma *</label><input id="forwarder" name="forwarder" className="fi" required placeholder="ör. ABC Lojistik" /></div>
        <div><label htmlFor="container">Konteyner *</label><select id="container" name="container" className="fi" defaultValue="40HC"><option>20DC</option><option>40DC</option><option>40HC</option></select></div>
        <div><label htmlFor="pol">Yükleme limanı *</label><input id="pol" name="pol" className="fi" required defaultValue="Ningbo" /></div>
        <div><label htmlFor="pod">Varış limanı *</label><input id="pod" name="pod" className="fi" required defaultValue="Mersin" /></div>
        <div><label htmlFor="amount_usd">Tutar (USD) *</label><input id="amount_usd" name="amount_usd" className="fi" required inputMode="decimal" placeholder="ör. 2750" /></div>
        <div><label htmlFor="transit_days">Transit süresi (gün)</label><input id="transit_days" name="transit_days" className="fi" inputMode="numeric" /></div>
        <div className="full"><label htmlFor="note">Not</label><input id="note" name="note" className="fi" placeholder="ör. THC dahil, serbest gün 14" /></div></div></ActionForm></div>
      <div className="card"><h2><span className="pill n">Piyasa endeksleri</span> tahmin, gerçek teklif değildir</h2>{!idx.length ? <Empty>Endeks değerleri günlük haber özetinde, kaynağıyla birlikte toplanır.</Empty> : <QT rows={idx} />}</div>
      <div className="card"><h2>Sizin geçmiş transit süreleriniz</h2>{!tr[0]?.n ? <Empty>ETD ve ETA’sı girilmiş tamamlanmış dosya yok.</Empty> : <p>{tr[0].n} dosyada ortalama <b>{fmtNum(tr[0].avg, 0)} gün</b> (en kısa {tr[0].mn}, en uzun {tr[0].mx} gün). Kaynak: panel verisi (ETD → ETA).</p>}</div>
      <div className="card"><h2>Navlun ve lojistik uyarıları</h2><List rows={ev} empty="Henüz uyarı yok." /></div></>;
  }

  // ───── Dosyalara etki
  if (tab === 'etki') {
    const usd = last('USD')?.rate ?? 0;
    const files = await sql`select f.id, f.file_no, f.title, f.status, f.container_type, f.etd::text, f.eta::text, c.fx_rate, c.alloc_method, c.lines, c.is_final from import_files f left join import_costs c on c.file_id = f.id where f.status < 6 and not f.is_historic order by f.file_no desc`;
    const items = await sql`select i.file_id, i.model, i.qty, i.unit_price, coalesce(i.unit_weight_kg, p.unit_weight_kg) as unit_weight_kg, p.sale_price from import_items i left join products p on upper(p.model) = upper(i.model) where i.file_id = any(${files.map(f => f.id)})`;
    const evs = await sql`select id, title, kind, level, impact from radar_events where seen_at is null and impact ? 'files' order by id desc limit 200`;
    const quotes = await sql`select distinct on (container) container, amount_usd::float, forwarder, quote_date::text from freight_quotes where kind = 'teklif' order by container, quote_date desc, id desc`;
    return <>{head}{tabs}{errBox}
      <p className="note">Her açık dosya için: maliyet hesabındaki kur ile bugünkü kur ({usd ? usd.toFixed(4) : '—'}) karşılaştırması, satış fiyatı girilmiş ürünlerde kâr marjı ve dosyayı etkileyen radar uyarıları. Hesaplar dosyanın Maliyet sekmesindeki kalemlerle yapılır; dosyalarınız değiştirilmez.</p>
      {!files.length && <div className="card"><Empty>Açık ithalat dosyası yok.</Empty></div>}
      {files.map(f => {
        const ci = costInput(f); const it = items.filter(i => i.file_id === f.id).map(i => ({ model: i.model as string, qty: num(i.qty), unit_price: num(i.unit_price), unit_weight_kg: num(i.unit_weight_kg), sale: i.sale_price == null ? null : num(i.sale_price) }));
        const plan = ci.fx_rate > 0 ? landedCost(it, ci) : null; const now = usd ? landedCost(it, { ...ci, fx_rate: usd }) : null;
        const fe = evs.filter(e => ((e.impact as { files?: string[] }).files ?? []).includes(f.file_no));
        const nav = ci.lines.filter(l => l.cat === 'navlun' && l.cur === 'USD').reduce((s, l) => s + l.amount, 0);
        const ct = String(f.container_type ?? ''); const cnt = Number(ct.match(/^(\d)×/)?.[1] ?? 1); const ctype = /20/.test(ct) ? '20DC' : /HC/.test(ct) ? '40HC' : /40/.test(ct) ? '40DC' : null;
        const q = ctype ? quotes.find(x => x.container === ctype) : null;
        const totalQty = it.reduce((s, i) => s + i.qty, 0);
        return <div className="card" key={f.file_no}><h2 style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}><span><Link href={`/dosyalar/${f.file_no}?sekme=maliyet`}>{f.file_no}</Link> · {f.title}</span><span className="pill n">{STATUS[f.status]}{f.etd ? ` · ETD ${fmtDate(f.etd)}` : ''}</span></h2>
          {now && now.tryExtra === 0 && <div className="msg w" style={{ marginBottom: 10 }}>Bu dosyanın Maliyet sekmesine gümrük vergisi ve Türkiye masrafları (TL) henüz girilmemiş. Aşağıdaki maliyet yalnızca mal bedeli, navlun ve USD masrafları içeriyor; gerçek maliyet daha yüksek, marj daha düşük olacaktır.</div>}
          {fe.length > 0 && <div className="msg w" style={{ marginBottom: 10 }}>{fe.length} radar uyarısı bu dosyayı etkiliyor: {fe.slice(0, 4).map(e => e.title).join(' · ')}{fe.length > 4 ? ' …' : ''}</div>}
          {!it.length ? <Empty>Dosyada kalem yok.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Model</th><th className="n">Adet</th><th className="n">Birim maliyet (maliyet kuru)</th><th className="n">Birim maliyet (bugünkü kur)</th><th className="n">Fark</th><th className="n">Satış fiyatı</th><th className="n">Marj (bugün)</th></tr></thead><tbody>
            {it.map((i, k) => { const a = plan?.rows[k].unitTry, b = now?.rows[k].unitTry; const m = i.sale && b ? (i.sale - b) / i.sale * 100 : null; const ma = i.sale && a ? (i.sale - a) / i.sale * 100 : null;
              return <tr key={k}><td>{i.model}</td><td className="n">{fmtNum(i.qty)}</td><td className="n">{a ? tl(a) : <span className="muted">kur girilmemiş</span>}</td><td className="n">{b ? tl(b) : '—'}</td><td className="n" style={{ color: a && b ? (b > a ? 'var(--red)' : 'var(--ok)') : undefined }}>{a && b ? (b > a ? '+' : '') + tl(b - a) : '—'}</td>
                <td className="n">{i.sale ? tl(i.sale) : <span className="sml muted">girilmemiş</span>}</td><td className="n">{m == null ? '—' : <b style={{ color: m < 10 ? 'var(--red)' : now?.tryExtra === 0 ? 'var(--mu)' : undefined }}>%{fmtNum(m, 1)}{now?.tryExtra === 0 ? '*' : ''}</b>}{m != null && ma != null && Math.abs(m - ma) >= 0.1 ? <div className="sml muted">planda %{fmtNum(ma, 1)}</div> : null}</td></tr>; })}</tbody></table></div>}
          <div className="sml" style={{ marginTop: 8 }}>{f.is_final ? 'Maliyet kesinleşmiş; kur farkı yalnız bilgi amaçlıdır. ' : ''}
            {q && nav > 0 ? <>Navlun: dosyada {usdf(nav)}; son gerçek teklif {usdf(q.amount_usd * cnt)} ({q.forwarder}, {fmtDate(q.quote_date)}){totalQty ? `, ürün başına fark ${usdf((q.amount_usd * cnt - nav) / totalQty, 2)}` : ''}.</> : q ? <>Son gerçek {ctype} teklifi: {usdf(q.amount_usd)} ({q.forwarder}, {fmtDate(q.quote_date)}).</> : null}</div>
        </div>;
      })}
      <p className="note">Kâr marjı için ürün kartlarına <Link href="/urunler">satış fiyatı (KDV hariç)</Link> girin. Marj = (satış fiyatı − birim geliş maliyeti) ÷ satış fiyatı.</p></>;
  }

  // ───── Geçmiş
  if (tab === 'gecmis') {
    const kat = sp.kat && CAT[sp.kat] ? sp.kat : null;
    const ev = kat ? await sql`select * from radar_events where cat = ${kat} order by id desc limit 200` : await sql`select * from radar_events order by id desc limit 200`;
    const reps = await sql`select day::text, data from radar_reports order by day desc limit 14`;
    return <>{head}{tabs}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}><Link className={'btn sm' + (!kat ? ' k' : '')} href="/radar?sekme=gecmis">Tümü</Link>{Object.entries(CAT).map(([k, l]) => <Link key={k} className={'btn sm' + (kat === k ? ' k' : '')} href={`/radar?sekme=gecmis&kat=${k}`}>{l}</Link>)}</div>
      <div className="card"><h2>Kaydedilen gelişmeler ({ev.length})</h2><List rows={ev} empty="Kayıt yok." /></div>
      <div className="card"><h2>Tarama günlüğü</h2>{!reps.length ? <Empty>Henüz tarama yok.</Empty> : reps.map(r => <details key={r.day} style={{ marginBottom: 6 }}><summary>{fmtDate(r.day)}{(r.data.errors ?? []).length ? <span className="pill w" style={{ marginLeft: 8 }}>{r.data.errors.length} kaynak hatası</span> : null}</summary><ul className="sml">{[...(r.data.log ?? []), ...(r.data.errors ?? []).map((e: string) => 'HATA · ' + e)].map((l: string, i: number) => <li key={i}>{l}</li>)}</ul></details>)}</div></>;
  }

  // ───── Ayarlar ve maliyet
  const byFeat = await sql`select feature, count(*)::int as n, sum(input_tokens)::int as i, sum(output_tokens)::int as o, sum(web_searches)::int as w, sum(cost_usd)::float as c from ai_usage where at >= date_trunc('month', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul' group by feature order by c desc`;
  const byMonth = await sql`select to_char(date_trunc('month', at at time zone 'Europe/Istanbul'), 'MM.YYYY') as m, sum(cost_usd)::float as c, count(*)::int as n from ai_usage group by 1, date_trunc('month', at at time zone 'Europe/Istanbul') order by date_trunc('month', at at time zone 'Europe/Istanbul') desc limit 6`;
  const [pr] = await sql`select value from app_settings where key = 'ai_fiyat'`;
  const [first] = await sql`select min(at)::date::text as d from ai_usage`;
  const isAdmin = me.role === 'yonetici';
  const p = (pr?.value ?? {}) as { girdi_mtok?: number; cikti_mtok?: number; arama_adet?: number; kaynak?: string };
  return <>{head}{tabs}{errBox}
    <div className="card"><h2>Taramayı şimdi başlat</h2><p className="sml muted" style={{ marginTop: 0 }}>Normalde her sabah 07:00’de kendiliğinden çalışır. Elle başlatılan taramada haber özeti varsayılan olarak yapılmaz (yapay zekâ maliyetini artırmamak için); kur, Resmî Gazete, önlem listeleri, Çin takvimi ve navlun kontrolleri yapılır.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><ScanButton news={false} />{isAdmin && <ScanButton news />}</div></div>
    <div className="card"><h2>Yapay zekâ bütçesi</h2>
      <p>Bu ay harcanan: <b>{usdf(budget.spent, 2)}</b>{budget.limit ? <> / tavan {usdf(budget.limit)} ({fmtNum(budget.spent / budget.limit * 100, 0)}%)</> : ' (tavan yok)'}{budget.over && <span className="pill r" style={{ marginLeft: 8 }}>tavan doldu</span>}</p>
      {isAdmin ? <ActionForm action={saveBudget} submit="Kaydet"><div className="form-grid">
        <div><label htmlFor="aylik_usd">Aylık tavan (USD, 0 = sınırsız)</label><input id="aylik_usd" name="aylik_usd" className="fi" inputMode="decimal" defaultValue={String(budget.limit)} /></div>
        <div className="full"><label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" name="tum_isleri_durdur" value="1" defaultChecked={budget.stopAll} />Tavan dolunca belge okuma, GTİP ve yükümlülük sorgularını da durdur</label>
          <p className="sml muted" style={{ margin: '4px 0 0' }}>İşaretli değilse tavan dolunca yalnızca radarın yapay zekâ işleri durur; ithalat işleriniz aksamasın diye belge okuma ve GTİP sorguları devam eder, panelde uyarı çıkar. Kur, Resmî Gazete taraması ve hesaplamalar yapay zekâ kullanmadığı için her durumda çalışır.</p></div></div></ActionForm> : <p className="sml muted">Bütçeyi yalnız yönetici değiştirebilir.</p>}</div>
    <div className="card"><h2>Bu ayın harcaması (işleve göre)</h2>{!byFeat.length ? <Empty>Bu ay yapay zekâ kullanılmadı.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>İşlev</th><th className="n">Çağrı</th><th className="n">Girdi</th><th className="n">Çıktı</th><th className="n">Web araması</th><th className="n">Tutar</th></tr></thead><tbody>
      {byFeat.map(r => <tr key={r.feature}><td>{FEAT[r.feature] ?? r.feature}</td><td className="n">{r.n}</td><td className="n">{fmtNum(r.i)}</td><td className="n">{fmtNum(r.o)}</td><td className="n">{r.w}</td><td className="n"><b>{usdf(r.c, 2)}</b></td></tr>)}</tbody></table></div>}
      <p className="sml muted">Tutarlar her çağrının kelime (token) sayısından hesaplanan tahmindir: girdi {p.girdi_mtok ?? 2} $ / 1 milyon, çıktı {p.cikti_mtok ?? 10} $ / 1 milyon, web araması {p.arama_adet ?? 0.01} $ / adet ({p.kaynak ?? 'Anthropic fiyat listesi'}). Kesin fatura Anthropic Console’dadır. {first?.d ? `Kayıt ${fmtDate(first.d)} tarihinde başladı; önceki kullanım burada görünmez.` : ''}</p></div>
    <div className="card"><h2>Aylara göre</h2>{!byMonth.length ? <Empty>Kayıt yok.</Empty> : <table className="t"><thead><tr><th>Ay</th><th className="n">Çağrı</th><th className="n">Tutar</th></tr></thead><tbody>{byMonth.map(r => <tr key={r.m}><td>{r.m}</td><td className="n">{r.n}</td><td className="n">{usdf(r.c, 2)}</td></tr>)}</tbody></table>}</div>
    <div className="card"><h2>Radar nasıl çalışır?</h2><ul className="sml" style={{ lineHeight: 1.7 }}>
      <li><b>Yapay zekâsız (ücretsiz):</b> TCMB kurları, Resmî Gazete başlıkları, Ticaret Bakanlığı önlem listeleri, Çin tatil takvimi, navlun tekliflerinizin karşılaştırması, ETA gecikmeleri ve tüm maliyet/marj hesapları.</li>
      <li><b>Yalnızca değişiklik olunca yapay zekâ:</b> Resmî Gazete’de ithalatı ilgilendiren bir başlık çıkarsa metni yorumlatılır ve ürünlerinizin GTİP’leriyle eşleştirilir.</li>
      <li><b>Günde bir kez:</b> ekonomi, Çin, navlun ve liman haberleri en fazla 5 web aramasıyla özetlenir. Okunmamış (uydurma olabilecek) kaynaklı maddeler kaydedilmez.</li>
      <li>Aynı gelişme ikinci kez bildirilmez. İthalat dosyaları, ürünler ve maliyetler hiçbir zaman değiştirilmez; sipariş veya ödeme başlatılmaz.</li></ul></div></>;
}
