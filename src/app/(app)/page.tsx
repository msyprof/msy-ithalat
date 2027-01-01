import DosyaNo from '@/components/DosyaNo';
import { belgeNolari } from '@/lib/belge-no';
import { onayGereken } from '@/lib/oto-mevzuat';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { aiBalance } from '@/lib/ai';
import { sql } from '@/lib/db';
import { can } from '@/lib/roles';
import { loadAll } from '@/lib/files';
import { PageHead, StatusPill, Empty } from '@/components/ui';
import { STATUS, fmtUsd, fmtDate, daysUntil, num, todayIst } from '@/lib/domain';
import { docReminder } from '@/lib/declaration';
import { ceCoverage } from '@/lib/doccompare';
import { latestDbBackupAt } from '@/lib/backup';

type Alert = { r: boolean; t: string; s: string; href: string };
export default async function Panel() {
  const me = await requireUser('panel');
  const all = await loadAll(), nos = await belgeNolari();
  // Küçük sayımlar tek sorguda (bağlantı havuzunda her sorgu ayrı gidiş-dönüş demek)
  const [q] = await sql`select
    (select count(*)::int from audit_log where (user_id = ${me.id} or lower(user_email) = ${me.email.toLowerCase()}) and action in ('giris_basarisiz','kod_hatali') and at > now() - interval '7 days') as f7,
    (select count(*)::int from tariff_alerts where resolved_at is null) as ta,
    (select count(*)::int from tariff_versions where is_active) as tv,
    (select coalesce(json_agg(r), '[]') from (select id, title, body from radar_events where seen_at is null and level = 'yuksek' and kind = 'risk' order by id desc limit 5) r) as radar,
    (select value from app_settings where key = 'ai_butce') as budget,
    (select coalesce(sum(cost_usd), 0)::float from ai_usage where at >= date_trunc('month', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul') as spent,
    (select row_to_json(d) from (select status from backup_runs where kind in ('tatbikat', 'deneme') and status in ('bitti', 'hata') order by created_at desc limit 1) d) as drill`;
  const f7 = { n: q.f7 as number };
  const alerts: Alert[] = [];
  for (const x of all) {
    const no = x.f.file_no, ad = nos.get(no) ?? no, base = `/dosyalar/${no}?sekme=`;
    if (x.missing.length) alerts.push({ r: true, t: `${ad}: ${x.missing.length} zorunlu belge eksik`, s: x.missing.slice(0, 3).map(m => m.label).join(', ') + (x.missing.length > 3 ? ` ve ${x.missing.length - 3} belge daha` : ''), href: base + 'belgeler' });
    if (x.A.open.length) alerts.push({ r: true, t: `${ad}: ${x.A.open.length} belge tutarsızlığı karar bekliyor`, s: x.A.open.slice(0, 2).map(c => c.label).join(' · '), href: base + 'kontrol' });
    for (const c of x.A.certBad) alerts.push({ r: true, t: `${ad}: ${c.doc} · ${c.label}`, s: c.note, href: base + 'kontrol' });
    for (const c of x.A.declBad) alerts.push({ r: true, t: `${ad}: Uygunluk beyanı · ${c.label}`, s: c.note, href: base + 'kontrol' });
    for (const c of x.A.labelBad) alerts.push({ r: false, t: c.label === 'Model' ? `${ad}: ${c.doc} · model eşleşmedi` : `${ad}: ${c.doc} · ${c.label} eksik`, s: c.label === 'Model' ? c.note : 'Etiket incelemesi', href: base + 'kontrol' });
    for (const p of x.payments) { const d = daysUntil(p.due_date); if (!p.paid_at && d != null && d <= 10) alerts.push({ r: d <= 5, t: `${ad}: ${p.kind === 'kapora' ? 'Kapora' : p.kind === 'bakiye' ? 'Bakiye' : 'Ödeme'} ${d < 0 ? `${-d} gün gecikti` : `${d} gün içinde`}`, s: `${x.f.short_name} · ${fmtUsd(p.amount)} · vade ${fmtDate(p.due_date)}`, href: base + 'odemeler' }); }
    if (x.f.status === 4 && x.f.eta && (daysUntil(x.f.eta) ?? 0) < -3) alerts.push({ r: false, t: `${ad}: ${-(daysUntil(x.f.eta) ?? 0)} gündür limanda`, s: 'Ardiye süresine dikkat; belgeleri müşavire iletin.', href: base + 'gumruk' });
    { const cov = ceCoverage(x.items, x.docs).filter(c => !c.opt); const rem = cov.length ? docReminder(x.f, todayIst(), cov.every(c => c.doc)) : null; const miss = cov.filter(c => !c.doc).map(c => c.model);
      if (rem === 'hazirla') alerts.push({ r: true, t: `${ad}: yüklemeden önce uygunluk beyanı hazırlayın`, s: `İmzalı beyanı olmayan: ${miss.join(', ')}. Taslak hazır; üreticiye yüklemeden önce imzalatın.`, href: `/dosyalar/${no}/beyan` });
      if (rem === 'eksik') alerts.push({ r: true, t: `${ad}: limana yaklaşıyor, imzalı uygunluk beyanı eksik`, s: `${miss.join(', ')} · TSE başvurusu ve gümrük belgelerini kontrol edin.`, href: base + 'tse' }); }
    const imza = x.docs.filter(d => d.source === 'imza_linki' && !d.approved_at && Date.now() - +new Date(d.uploaded_at) < 14 * 864e5);
    if (imza.length) alerts.push({ r: false, t: `${ad}: fabrikadan ${imza.length} imzalı declaration geldi`, s: 'İmza, kaşe ve tarihi kontrol edin; doğruysa belgenin sayfasından onaylayın.', href: `/belgeler/${imza[0].id}` });
    const err = x.docs.filter(d => d.ai_status === 'hata').length; if (err) alerts.push({ r: false, t: `${ad}: ${err} belge okunamadı`, s: 'Belgeyi yeniden okutun veya değerleri elle girin.', href: base + 'belgeler' });
  }
  if (can(me.role, 'radar')) {
    for (const r of q.radar as { title: string; body: string }[]) alerts.push({ r: true, t: `Radar: ${r.title}`, s: (String(r.body).split('\n').find(l => /ürünleriniz|ürünlerinizi/i.test(l)) ?? String(r.body).split('\n')[0]).slice(0, 240), href: '/radar' });
    const limit = Number((q.budget as { aylik_usd?: number } | null)?.aylik_usd ?? 15), spent = Number(q.spent ?? 0), over = limit > 0 && spent >= limit;
    const bal = await aiBalance(); if (bal?.low) alerts.push({ r: bal.left <= 1, t: bal.left <= 0 ? 'Yapay zekâ bakiyesi bitti' : 'Yapay zekâ bakiyesi azaldı', s: `Kalan yaklaşık ${bal.left.toFixed(2).replace('.', ',')} $. Bakiye bitince belge okuma ve GTİP sorguları durur.`, href: '/yapay-zeka' });
    if (limit > 0 && spent >= limit * 0.8) alerts.push({ r: over, t: over ? 'Aylık yapay zekâ bütçesi doldu' : 'Yapay zekâ bütçesinin %80’i kullanıldı', s: `${spent.toFixed(2)} $ / ${limit} $. ${over ? 'Radarın yapay zekâ işleri ay sonuna kadar durdu.' : ''}`, href: '/radar?sekme=ayarlar' });
  }
  if (can(me.role, 'gumruk')) { const [o] = await sql`select count(*) filter (where status = 'onay')::int as onay, count(*) filter (where status = 'hata' and kind <> 'deneme' and updated_at > now() - interval '14 days')::int as hata from oto_yukleme`.catch(() => [{ onay: 0, hata: 0 }]);
    const bek = o.onay ? await onayGereken().catch(() => o.onay as number) : 0;
    if (bek) alerts.push({ r: true, t: `${bek} resmî liste onayınızı bekliyor`, s: 'Otomatik okunan listede emin olunamayan yer var. Onaylayana kadar eski liste kullanılır.', href: '/gumruk#otomatik' });
    if (o.hata) alerts.push({ r: false, t: `${o.hata} resmî liste kendiliğinden yüklenemedi`, s: 'Ayrıntı Gümrük ve GTİP sayfasında.', href: '/gumruk#otomatik' }); }
  const ta = { n: q.ta as number }, tv = { n: q.tv as number };
  if (ta.n) alerts.push({ r: true, t: `Tarife değişikliği: ${ta.n} üründe GTİP yeniden kontrol edilmeli`, s: 'Yeni tarife cetvelinde kodu değişen veya kalkan ürünler var. Kodlar otomatik değiştirilmedi.', href: '/gumruk' });
  if (me.role === 'yonetici') {
    const dr = q.drill as { status: string } | null;
    // Gece yedeği 36 saatten uzun süredir alınamadıysa (GitHub'daki son başarılı yedeğe bakılır; cevap 1 saat saklanır)
    const lastDb = await latestDbBackupAt().catch(() => null);
    if (lastDb && Date.now() - Date.parse(lastDb) > 36 * 3600e3) alerts.push({ r: true, t: 'Gece yedeği alınamıyor', s: `Son başarılı veritabanı yedeği: ${new Date(lastDb).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}. Teknik destekle kontrol edin.`, href: '/guvenlik' });
    if (dr?.status === 'hata') alerts.push({ r: true, t: 'Son yedek tatbikatında sorun bulundu', s: 'Yedeğin geri yüklenebildiğinden emin olmak için ayrıntıya bakın.', href: '/guvenlik/geri-yukleme' });
  }
  if (!tv?.n) alerts.push({ r: false, t: 'Resmî tarife cetveli henüz yüklenmedi', s: 'GTİP kontrolünün çalışması için Gümrük ve GTİP sayfasından cetveli yükleyin.', href: '/gumruk' });
  // Genel (tarife) uyarıları önce, sonra kırmızılar; liste kısaltılsa bile görünür kalsınlar
  alerts.sort((a, b) => Number(!b.href.startsWith('/dosyalar')) - Number(!a.href.startsWith('/dosyalar')) || Number(b.r) - Number(a.r));
  const active = all.filter(x => x.f.status < 6), sea = all.filter(x => x.f.status === 3 || x.f.status === 4);
  const openPays = all.flatMap(x => x.payments.filter(p => !p.paid_at).map(p => ({ p, x }))).sort((a, b) => String(a.p.due_date ?? '9').localeCompare(String(b.p.due_date ?? '9')));
  return (<>
    <PageHead title={`Hoş geldiniz, ${me.fullName.split(' ')[0]}`} sub={`Bugün ${fmtDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date()))}`}>
      {can(me.role, 'dosya') && <Link className="btn p" href="/dosyalar/yeni">+ Yeni ithalat</Link>}</PageHead>
    <div className="kpis" style={can(me.role, 'yapayzeka') ? { gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' } : undefined}>
      <div className="kpi"><span>Aktif ithalat dosyası</span><b>{active.length}</b><small>{all.length} dosya içinde</small></div>
      <div className="kpi"><span>Denizde / limanda</span><b>{sea.length}</b><small>sevkiyat</small></div>
      <div className={'kpi' + (alerts.length ? ' r' : '')}><span>Açık uyarı</span><b style={{ color: alerts.length ? 'var(--red)' : undefined }}>{alerts.length}</b><small>incelenmesi gereken</small></div>
      <div className="kpi"><span>Ödenecek bakiye</span><b>{fmtUsd(openPays.reduce((s, o) => s + num(o.p.amount), 0))}</b><small>{openPays.length} ödeme bekliyor</small></div>
      {can(me.role, 'yapayzeka') && (() => { const lim = Number((q.budget as { aylik_usd?: number } | null)?.aylik_usd ?? 15), sp = Number(q.spent ?? 0);
        return <Link className={'kpi' + (lim > 0 && sp >= lim ? ' r' : '')} href="/yapay-zeka" style={{ textDecoration: 'none' }}><span>Yapay zekâ bu ay</span><b>{sp.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $</b><small>{lim > 0 ? `tavan ${lim} $ · ayrıntı →` : 'ayrıntı →'}</small></Link>; })()}
    </div>
    <div className="stp">{STATUS.map((s, i) => { const c = all.filter(x => x.f.status === i).length; return <Link key={s} href={`/dosyalar?durum=${i}`} className={c && i < 6 ? 'h' : ''}><b>{c}</b>{s}</Link>; })}</div>
    <div className="g2">
      <div className="card"><h2 style={{ display: 'flex', justifyContent: 'space-between' }}>Dikkat gerektirenler <span className={'pill ' + (alerts.length ? 'r' : 'ok')}>{alerts.length}</span></h2>
        {!alerts.length ? <Empty>Her şey yolunda görünüyor.</Empty> : alerts.slice(0, 20).map((a, i) => <Link key={i} className={'al' + (a.r ? ' r' : '')} href={a.href}><i /><div><b>{a.t}</b><span>{a.s}</span></div></Link>)}</div>
      <div className="card"><h2 style={{ display: 'flex', justifyContent: 'space-between' }}>Yaklaşan ödemeler {can(me.role, 'odeme') && <Link className="btn sm" href="/odemeler">Tümü</Link>}</h2>
        {!openPays.length ? <Empty>Bekleyen ödeme yok.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Tür</th><th className="n">Tutar</th><th>Vade</th></tr></thead><tbody>
          {openPays.slice(0, 6).map(({ p, x }) => { const d = daysUntil(p.due_date); return <tr key={p.id}><td><Link className="rowlink" href={`/dosyalar/${x.f.file_no}?sekme=odemeler`}><DosyaNo no={x.f.file_no} alt /></Link><div className="sml muted">{x.f.short_name}</div></td><td>{p.kind === 'kapora' ? 'Kapora' : p.kind === 'bakiye' ? 'Bakiye' : 'Diğer'}</td><td className="n">{fmtUsd(p.amount)}</td>
            <td>{fmtDate(p.due_date)} {d != null && <span className={'pill ' + (d <= 5 ? 'r' : d <= 10 ? 'w' : 'n')}>{d < 0 ? `${-d} gün gecikti` : `${d} gün`}</span>}</td></tr>; })}</tbody></table></div>}
        <h2 style={{ marginTop: 20 }}>Denizdeki ve limandaki sevkiyatlar</h2>
        {!sea.length ? <Empty>Yok.</Empty> : <table className="t"><tbody>{sea.map(x => <tr key={x.f.id}><td><Link className="rowlink" href={`/dosyalar/${x.f.file_no}`}><DosyaNo no={x.f.file_no} alt /></Link><div className="sml muted">{x.f.container_no ?? x.f.container_type}</div></td><td className="sml">{x.f.pol} → {x.f.pod}</td><td>ETA {fmtDate(x.f.eta)}</td><td><StatusPill s={x.f.status} /></td></tr>)}</tbody></table>}
      </div>
    </div>
    <p className="note">Güvenlik: son 7 günde {f7.n} hatalı giriş denemesi. Ayrıntılar “Güvenlik ve yedek” ekranında.</p>
  </>);
}
