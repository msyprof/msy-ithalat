import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import TabScroll from '@/components/TabScroll';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { can } from '@/lib/roles';
import { loadFile } from '@/lib/files';
import { analyze } from '@/lib/analysis';
import { PageHead, Flow, StatusPill } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import UploadButton from '@/components/UploadButton';
import ShipmentFields from '../ShipmentFields';
import ItemsEditor from '../ItemsEditor';
import DocCompareView from '@/components/DocCompare';
import CostForm from './CostForm';
import ModelSlots from './ModelSlots';
import EksikBilgiler from './EksikBilgiler';
import { eksikBilgiler, DOLDURULUR } from '@/lib/eksik-bilgi';
import RaporSlots, { YenidenOku } from './RaporSlots';
import { raporSlots, yarida } from '@/lib/rapor-slot';
import { priorCe, type Prior } from '@/lib/reuse';
import { customsPack } from '@/lib/customs-docs';
import { trDate } from '@/lib/declaration';
import { updateShipment, saveItems, changeStatus, updateCustoms } from '../actions';
import { savePayment } from '@/app/(app)/odemeler/actions';
import Gerekenler from './beyan/Gerekenler';
import { decide } from '@/app/(app)/kontrol/actions';
import BelgeAc from '@/components/BelgeAc';
import Etiketler from './Etiketler';
import LceSonuc from './LceSonuc';
import { eksikOkuma } from '@/lib/etiket-ce';
import { extraLabels } from '@/lib/models';
import { trashDoc, restoreDoc } from '@/app/(app)/belgeler/actions';
import { ACTION_LABELS } from '@/lib/audit';
import { STATUS, CUSTOMS, DOC_TYPES, docType, missingFor, costInput, fmtUsd, fmtDate, fmtNum, num, daysUntil, containerValid, konteynerler } from '@/lib/domain';

const TABS = [['ozet', 'Özet'], ['kalemler', 'Ürün kalemleri'], ['belgeler', 'Belgeler'], ['kontrol', 'Kontrol'], ['odemeler', 'Ödemeler'], ['tse', 'TSE / Gümrük belgeleri'], ['gumruk', 'Gümrük'], ['maliyet', 'Maliyet'], ['gecmis', 'Geçmiş']] as const;
const AI_PILL: Record<string, [string, string]> = { bekliyor: ['w', 'Okuma bekliyor'], okunuyor: ['w', 'Yapay zekâ okuyor'], okundu: ['ok', 'Okundu'], hata: ['r', 'Okunamadı'], desteklenmiyor: ['n', 'Arşivde'] };
const size = (b: number) => b > 1048576 ? fmtNum(b / 1048576, 1) + ' MB' : fmtNum(b / 1024) + ' KB';

export default async function Page({ params, searchParams }: { params: Promise<{ no: string }>; searchParams: Promise<{ sekme?: string; yeni?: string; urun?: string }> }) {
  const me = await requireUser('dosya');
  const { no } = await params; const sp = await searchParams;
  const d = await loadFile(no);
  if (!d) notFound();
  const { f, items, docs, trash, payments, cost, decisions, approvedCe, prodDirs, have, total, missing } = d;
  const tab = TABS.some(t => t[0] === sp.sekme) ? sp.sekme! : 'ozet';
  const A = analyze(f, items, docs, payments, decisions, approvedCe, prodDirs);
  // Belgeler sekmesinde her uygunluk beyanının onaylı referansa göre durumu
  const cePill = (id: string) => { const c = A.docc.find(x => x.docId === id); if (!c) return null;
    if (c.approved) return <span className="pill ok">Onaylı referans</span>;
    const b = c.rows.filter(r => r.status === 'bad').length, w = c.rows.filter(r => r.status === 'warn').length;
    if (!c.ref) return b ? <span className="pill r">{b} sorun · onaylı referans yok</span> : <span className="pill n">Onaylı referans yok</span>;
    return b ? <span className="pill r">Onaylıya göre {b} sorun</span> : w ? <span className="pill w">Onaylıya göre {w} değişiklik</span> : <span className="pill ok">Onaylıyla aynı</span>; };
  const nextMissing = f.status < 6 ? missingFor(f.status + 1, have).filter(x => !missing.includes(x)) : [];
  const paid = payments.filter(p => p.paid_at).reduce((s, p) => s + num(p.amount), 0);
  const href = (t: string) => `/dosyalar/${no}?sekme=${t}`;
  const prods = tab === 'kalemler' ? await sql<{ model: string; description: string; gtip: string | null; unit_weight_kg: string | null; brand: string | null; specs: string | null; gtip_ok: boolean }[]>`select model, description, gtip, unit_weight_kg::text, brand, specs, (gtip_approved_at is not null) as gtip_ok from products order by model` : [];
  const logs = tab === 'gecmis' ? await sql`select at, action, detail, user_email from audit_log where detail->>'dosya' = ${no} order by at desc limit 200` : [];
  const kn = konteynerler(f.container_no), cv = f.container_no ? (kn.length ? (kn.some(x => containerValid(x) === false) ? false : true) : containerValid(f.container_no)) : null;
  const badCount = A.open.length + A.certBad.length + A.labelBad.length + A.declBad.length;

  const prior: Prior = tab === 'belgeler' && f.status < 6 ? await priorCe(f.id, f.supplier_id, A.slots) : {};

  let body: React.ReactNode = null;
  if (tab === 'ozet') body = (<>{f.status < 6 && !f.is_historic && <EksikBilgiler no={no} E={eksikBilgiler(f, items, docs, STATUS)} />}<div className="g2">
    <div className="card"><h2>Sipariş ve sevkiyat</h2><ActionForm action={updateShipment} submit="Kaydet"><input type="hidden" name="no" value={no} /><ShipmentFields key={DOLDURULUR.map(k => String(f[k] ?? '')).join('|')} v={f} /></ActionForm>
      {cv === false && <div className="amsg e">Konteyner numarasının kontrol hanesi hatalı görünüyor; numarayı kontrol edin.</div>}</div>
    <div>
      <div className="card" style={{ marginBottom: 16 }}><h2>Durum özeti</h2><dl className="kv">
        <dt>Tedarikçi</dt><dd><Link href={`/tedarikciler/${f.supplier_id}`}>{f.supplier_name}</Link></dd><dt>Toplam tutar</dt><dd>{fmtUsd(total, 2)}</dd>
        <dt>Ödenen</dt><dd>{fmtUsd(paid, 2)}</dd><dt>Kalan</dt><dd>{fmtUsd(payments.filter(p => !p.paid_at).reduce((s, p) => s + num(p.amount), 0), 2)}</dd>
        <dt>Belgeler</dt><dd>{docs.length} belge{missing.length ? <> · <span className="pill r">{missing.length} zorunlu eksik</span></> : ''}</dd>
        <dt>Kontroller</dt><dd>{badCount ? <span className="pill r">{badCount} açık sorun</span> : <span className="pill ok">Açık sorun yok</span>}{A.pendingAi ? <> <span className="pill w">{A.pendingAi} belge okunuyor</span></> : null}</dd>
        <dt>Gümrük</dt><dd>{CUSTOMS[f.customs_stage]}{f.customs_line ? ' · ' + f.customs_line : ''}</dd>
        <dt>Varış (ETA)</dt><dd>{fmtDate(f.eta)}{f.eta && f.status < 4 ? ` · ${daysUntil(f.eta)} gün` : ''}</dd></dl></div>
      <div className="card"><h2>Durumu değiştir</h2>
        {f.status < 6 && <ActionForm action={changeStatus} submit={`“${STATUS[f.status + 1]}” durumuna geçir`}><input type="hidden" name="no" value={no} /><input type="hidden" name="dir" value="ileri" />
          {missingFor(f.status + 1, have).length ? <p className="sml" style={{ color: 'var(--rk)', margin: '0 0 6px' }}>Bu geçiş için eksik belge: {missingFor(f.status + 1, have).map(x => x.label).join(', ')}</p> : <p className="sml muted" style={{ margin: '0 0 6px' }}>Gerekli belgeler tamam.</p>}
          <label className="sml" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="force" value="1" /> Eksik belge / ödeme olsa da geçir (işlem kaydına yazılır)</label></ActionForm>}
        {f.status > 0 && <div style={{ marginTop: 12 }}><ActionForm action={changeStatus} confirm={`Durumu “${STATUS[f.status - 1]}” olarak geri almak istiyor musunuz?`}><input type="hidden" name="no" value={no} /><input type="hidden" name="dir" value="geri" /><button className="btn sm">← “{STATUS[f.status - 1]}” durumuna geri al</button></ActionForm></div>}
      </div>
    </div></div></>);

  if (tab === 'kalemler') body = (<div className="card"><h2>Ürün kalemleri</h2><ActionForm action={saveItems} submit="Kalemleri kaydet"><input type="hidden" name="no" value={no} />
    <ItemsEditor products={prods} initial={items.map(i => ({ model: i.model, description: i.description ?? '', qty: String(i.qty), unit_price: String(Number(i.unit_price)), gtip: i.gtip ?? '', unit_weight_kg: i.unit_weight_kg == null ? '' : String(Number(i.unit_weight_kg)), needs_cert: i.needs_cert !== false }))} />
  </ActionForm><p className="note">Kaydettiğinizde ödenmemiş kapora ve bakiye tutarları yeni toplama göre güncellenir. Ödenmiş taksitler değişmez.</p></div>);

  if (tab === 'belgeler') {
    const gun = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), iso10 = (x: unknown) => x ? (x instanceof Date ? x.toISOString() : String(x)).slice(0, 10) : null;
    const R = raporSlots(items, docs, decisions.filter(x => x.decision === 'kabul').map(x => String(x.check_key)), gun, iso10(f.eta), !!f.is_historic || Number(f.status) >= 6);
    const ad = Object.fromEntries(items.map(i => [String(i.model), i.description ?? '']));
    const done = DOC_TYPES.filter(t => t.required && have.has(t.code)).length, req = DOC_TYPES.filter(t => t.required).length;
    const row = (t: typeof DOC_TYPES[number]) => {
      const list = docs.filter(x => x.doc_type === t.code);
      const per = t.code === 'CE' || t.code === 'UB' || t.code === 'ET' ? t.code : null;   // bu türler kalem kalem istenir
      const ok = have.has(t.code);
      const k = ok ? 'y' : !t.required ? 'l' : t.stage <= f.status ? 'x' : t.stage === f.status + 1 ? 's' : 'l';
      const eksik = per && A.slots.length ? (per === 'ET' ? A.slots.reduce((n, r) => n + (['urun', 'koli'] as const).filter(z => !r.slots[z].docs.length && !r.slots[z].pending && !r.slots[z].opt).length, 0) : A.slots.filter(r => !r.slots[per].docs.length && !r.slots[per].pending && !r.slots[per].opt).length) : 0;
      const dosya = (l: typeof list) => l.map(x => <div key={x.id} className="sml" style={{ marginTop: 6, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <BelgeAc id={x.id} name={x.original_name} /><span className="muted">{size(Number(x.size_bytes))}</span>
            {yarida(x) ? <><span className="pill r">Okuma yarıda kaldı</span><YenidenOku id={x.id} /></> : <span className={`pill ${AI_PILL[x.ai_status][0]}`}>{AI_PILL[x.ai_status][1]}</span>}
            {x.ai_status !== 'desteklenmiyor' ? <Link href={`/belgeler/${x.id}`}>Okunan bilgiler</Link> : x.mime === 'application/vnd.ms-excel' ? <Link href={`/belgeler/${x.id}`}>Eski Excel biçimi — okunamadı</Link> : null}
            <ActionForm action={trashDoc} confirm="Belge çöp kutusuna taşınsın mı? (Geri alınabilir)"><input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={`/dosyalar/${no}`} /><button className="btn sm">Sil</button></ActionForm>
          </div>);
      const files = dosya(list);
      if (t.code === 'TR' && R.rows.length) { const bos = list.filter(x => R.bos.includes(String(x.id)));
        return (<div key={t.code} className={`rq w ${k}`}><em>{ok ? '✓' : k === 'x' ? '!' : ''}</em>
          <div className="rn"><div className="rt"><div><b>{t.label}</b><span>{t.why}. Her ürünün altında gereken raporlar yazar; “Yükle” düğmesi o rapor içindir.</span></div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{R.eksik ? <span className="pill w">{R.eksik} rapor eksik</span> : <span className="pill ok">Tamam</span>}<UploadButton no={no} type={t.code} label="Toplu yükle" multiple /></div></div>
            <RaporSlots no={no} rows={R.rows} names={ad} />
            <p className="sml muted" style={{ margin: '8px 0 0' }}>Bir rapor birkaç modeli kapsıyorsa bir kez yüklemeniz yeter; sistem okuyup öbür modellerin altında da gösterir.</p>
            {bos.length > 0 && <details open><summary>Hiçbir ürünle eşleşmeyen {bos.length} rapor</summary>{dosya(bos)}</details>}
            {list.length > 0 && <details><summary>Yüklenen {list.length} raporun tamamı</summary>{files}</details>}</div>
        </div>); }
      if (per) {
        const used = new Set(A.slots.flatMap(r => Object.values(r.slots).flatMap(c => c.docs.map(d => d.id))));
        const lone = list.filter(x => !used.has(x.id) && x.ai_status !== 'bekliyor' && x.ai_status !== 'okunuyor').length;
        return (<div key={t.code} className={`rq w ${k}`}><em>{ok ? '✓' : k === 'x' ? '!' : ''}</em>
          <div className="rn"><div className="rt"><div><b>{t.label}</b><span>{t.why}</span></div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{eksik > 0 ? <span className={'pill ' + (k === 'x' ? 'r' : k === 's' ? 'w' : 'n')}>{eksik} belge eksik</span> : ok ? <span className="pill ok">Tamam</span> : !list.length ? <span className={'pill ' + (k === 'x' ? 'r' : 'n')}>Yüklenmedi</span> : null}
              <UploadButton no={no} type={t.code} label="Toplu yükle" multiple /></div></div>
            {per === 'ET' && A.slots.length ? <Etiketler icinde={Object.fromEntries(docs.filter(x => x.doc_type === 'ET' && x.ai_data).map(x => [String(x.id), [x.ai_data.model, ...extraLabels(x).map(l => l.model)].filter(Boolean).map(String)]))} eski={eksikOkuma(docs)} lce={A.lce} no={no} rows={A.slots} names={Object.fromEntries(items.map(i => [String(i.model), i.description ?? '']))} /> : <ModelSlots no={no} late={k === 'x' || k === 's'} type={per} rows={A.slots} prior={per === 'CE' ? prior : undefined} names={Object.fromEntries(items.map(i => [String(i.model), i.description ?? '']))} extra={per === 'UB' ? cePill : undefined} />}
            {list.length > 0 && (per !== 'ET' || lone > 0 || !A.slots.length) && <details open={lone > 0 || !A.slots.length}><summary>Yüklenen {list.length} dosya{lone > 0 ? ` (${lone} tanesi hiçbir kalemle eşleşmedi)` : ''}</summary>{files}</details>}</div>
        </div>);
      }
      return (<div key={t.code} className={`rq ${k}`}><em>{ok ? '✓' : k === 'x' ? '!' : ''}</em>
        <div className="rn"><b>{t.label}</b><span>{t.why}</span>{files}</div>
        <div>{list.length ? <UploadButton no={no} type={t.code} label="+ Ek sürüm" /> : k === 'x' ? <UploadButton no={no} type={t.code} primary /> : <UploadButton no={no} type={t.code} />}
          {!list.length && <div className="sml" style={{ textAlign: 'right', marginTop: 4 }}><span className={'pill ' + (k === 'x' ? 'r' : k === 's' ? 'w' : 'n')}>{k === 'x' ? 'Eksik' : k === 's' ? 'Sıradaki aşamada gerekli' : t.required ? 'İleride' : 'Gerekirse'}</span></div>}</div>
      </div>);
    };
    body = (<>
      {sp.yeni && <div className="amsg o" style={{ maxWidth: 'none', marginBottom: 16 }}>Dosya oluşturuldu ve ödeme planı hazırlandı. {sp.yeni === '2' ? 'Proforma da dosyaya eklendi.' : 'İlk adım: Proforma Invoice’ı yükleyin.'}{sp.urun ? <><br />{String(sp.urun).slice(0, 600)}</> : null}</div>}
      <div className="card"><h2 style={{ display: 'flex', justifyContent: 'space-between' }}>Yüklenmesi gereken belgeler <span className={'pill ' + (missing.length ? 'r' : 'ok')}>{done}/{req} yüklendi</span></h2>
        <div className="rbar"><i style={{ width: `${done / req * 100}%` }} /></div>
        <p className="sml muted" style={{ margin: '8px 0 0' }}>{missing.length ? <b style={{ color: 'var(--rk)' }}>{missing.length} belge şu anki aşama ({STATUS[f.status]}) için eksik. </b> : 'Şu anki aşama için zorunlu belgeler tamam. '}{nextMissing.length ? `“${STATUS[f.status + 1]}” aşaması için ${nextMissing.length} belge daha gerekecek.` : ''} Dosyalar tarayıcınızdan şifreli bağlantıyla yüklenir, depoda ayrıca şifrelenir. En fazla 25 MB; PDF, JPG, PNG, WEBP, XLSX/XLS, DOCX.</p>
        {STATUS.map((s, i) => { const rs = DOC_TYPES.filter(t => (t.required || t.code === 'MS' || t.code === 'SG' || t.code === 'BD') && t.stage === i); return rs.length ? <div key={s}><div className="rg">“{s}” aşaması için</div>{rs.map(row)}</div> : null; })}
      </div>
      <div className="card" style={{ marginTop: 16 }}><h2 style={{ display: 'flex', justifyContent: 'space-between' }}>Ek belgeler <UploadButton no={no} type="EK" label="+ Ek belge yükle" /></h2>
        {docs.filter(x => x.doc_type === 'EK').map(x => <div key={x.id} className="sml" style={{ display: 'flex', gap: 8, padding: '6px 0', alignItems: 'center' }}><a href={`/belge/${x.id}`} target="_blank" rel="noopener">{x.original_name}</a><span className="muted">{size(Number(x.size_bytes))}</span>
          <ActionForm action={trashDoc}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={`/dosyalar/${no}`} /><button className="btn sm">Sil</button></ActionForm></div>)}
        {!docs.some(x => x.doc_type === 'EK') && <p className="sml muted" style={{ margin: 0 }}>Yazışmalar, fotoğraflar, numune raporları gibi zorunlu olmayan belgeler.</p>}</div>
      {trash.length > 0 && <div className="card" style={{ marginTop: 16 }}><h2>Çöp kutusu</h2>{trash.map(x => <div key={x.id} className="sml" style={{ display: 'flex', gap: 8, padding: '6px 0', alignItems: 'center' }}><span>{docType(x.doc_type)?.label} · {x.original_name}</span>
        <ActionForm action={restoreDoc}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={`/dosyalar/${no}`} /><button className="btn sm">Geri al</button></ActionForm></div>)}</div>}
    </>);
  }

  if (tab === 'kontrol') {
    const groups = [...new Set(A.checks.map(c => c.group))];
    const cols = ['SİSTEM', 'PI', 'CI', 'PL', 'BL', 'Plan', 'Dekont', ''];
    body = (<>
      {A.pendingAi > 0 && <div className="amsg o" style={{ maxWidth: 'none', marginBottom: 12 }}>{A.pendingAi} belge yapay zekâ tarafından okunuyor; sayfayı birazdan yenileyin.</div>}
      {!A.checks.length ? <div className="card"><p className="muted" style={{ margin: 0 }}>Karşılaştırma için en az bir belgenin (Proforma, Commercial Invoice, Packing List veya B/L) yüklenip okunmuş olması gerekir.</p></div> :
      groups.map(g => { const cs = A.checks.filter(c => c.group === g); const used = cols.filter(c => cs.some(x => c in x.values));
        return (<div className="card" key={g} style={{ marginBottom: 16 }}><h2>{g}</h2><div className="scroll"><table className="t"><thead><tr><th>Kontrol</th>{used.map(c => <th key={c}>{c === 'SİSTEM' ? 'Sistem kaydı' : c}</th>)}<th>Sonuç</th></tr></thead><tbody>
          {cs.map(c => { const de = A.dec.get(c.key);
            return (<tr key={c.key}><td><b>{c.label}</b>{c.note && <div className="sml" style={{ color: de || c.status === 'eksik' ? 'var(--mu)' : 'var(--rk)' }}>{c.note}</div>}</td>
              {used.map(col => <td key={col} className={c.status === 'bad' && !de ? 'bad' : ''}>{c.values[col] ?? '—'}</td>)}
              <td style={{ whiteSpace: 'nowrap' }}>{c.status === 'ok' ? <span className="pill ok">Uyumlu</span> : c.status === 'eksik' ? <span className="pill n">Bilgi</span> : de ? <><span className={'pill ' + (de.decision === 'kabul' ? 'ok' : 'w')}>{de.decision === 'kabul' ? 'Kabul edildi' : 'Tedarikçiye soruldu'}</span>
                <ActionForm action={decide}><input type="hidden" name="no" value={no} /><input type="hidden" name="key" value={c.key} /><input type="hidden" name="decision" value="" /><button className="btn sm" style={{ marginTop: 4 }}>Geri al</button></ActionForm></>
                : <div style={{ display: 'flex', gap: 4, flexDirection: 'column' }}><span className="pill r">Tutarsız</span>
                  <ActionForm action={decide}><input type="hidden" name="no" value={no} /><input type="hidden" name="key" value={c.key} /><input type="hidden" name="decision" value="kabul" /><button className="btn sm k">Doğru kabul et</button></ActionForm>
                  <ActionForm action={decide}><input type="hidden" name="no" value={no} /><input type="hidden" name="key" value={c.key} /><input type="hidden" name="decision" value="sor" /><button className="btn sm p">Tedarikçiye sor</button></ActionForm></div>}</td></tr>); })}
        </tbody></table></div></div>); })}
      <div className="g2">
        <div className="card"><h2>Uygunluk Beyanı · önceki onaylı beyanla karşılaştırma</h2>{A.docc.length ? A.docc.map((c, i) => <div key={c.docId} style={i ? { marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--ln)' } : undefined}><DocCompareView c={c} /></div>) : <DocCompareView c={null} />}
          {A.cov.some(c => !c.doc && !c.pending && !c.opt) && <div className="msg w" style={{ marginTop: 12 }}>Uygunluk beyanı olmayan model(ler): <b>{A.cov.filter(c => !c.doc && !c.pending && !c.opt).map(c => c.model).join(', ')}</b>. <Link href={href('belgeler')}>Belgeler sekmesinden yükleyin.</Link></div>}</div>
        <div className="card"><h2>Sertifika ve test raporları</h2>{A.slots.some(r => !r.slots.CE.docs.length && !r.slots.CE.pending && !r.slots.CE.opt) && docs.some(d => d.doc_type === 'CE') && <div className="msg w" style={{ marginBottom: 10 }}>CE belgesi henüz yüklenmemiş kalem: <b>{A.slots.filter(r => !r.slots.CE.docs.length && !r.slots.CE.pending && !r.slots.CE.opt).map(r => r.model).join(', ')}</b>. <Link href={href('belgeler')}>Yükle</Link></div>}
          {A.noTest.length > 0 && <p className="sml muted">Yüklenen test raporlarında geçmeyen kalem: {A.noTest.join(', ')}. Bu kalemlerin raporu ayrıysa onu da yükleyin.</p>}{!A.cert.length ? <p className="sml muted">CE sertifikası, uygunluk beyanı veya test raporu yüklenip okunduğunda burada kontrol edilir.</p> :
          <table className="t"><tbody>{A.cert.map((c, i) => <tr key={i}><td className="sml">{c.doc}<div className="muted">{c.name}</div></td><td><b>{c.label}</b><div className="sml">{c.note}</div></td><td><span className={'pill ' + (c.status === 'ok' ? 'ok' : c.status === 'bad' ? 'r' : 'w')}>{c.status === 'ok' ? 'Uygun' : c.status === 'bad' ? 'Sorunlu' : 'Kontrol et'}</span></td></tr>)}</tbody></table>}</div>
        {A.lce.length > 0 && <div className="card"><h2>Ürün etiketi ↔ CE belgesi</h2><p className="sml muted" style={{ marginTop: 0 }}>Etikette yazan üretici, marka ve voltaj; aynı modelin CE sertifikası, declaration’ı ve test raporuyla karşılaştırılır.</p><div className="scroll"><table className="t"><tbody>{A.lce.map(x => <tr key={x.model}><td style={{ width: 120 }}><b>{x.model}</b></td><td><LceSonuc x={x} /></td></tr>)}</tbody></table></div></div>}
        <div className="card"><h2>Etiket kontrolü</h2>{docs.some(d => d.doc_type === 'ET') && (['urun', 'koli'] as const).map(z => { const m = A.slots.filter(r => !r.slots[z].docs.length && !r.slots[z].pending && !r.slots[z].opt).map(r => r.model); return m.length ? <div key={z} className="msg w" style={{ marginBottom: 10 }}>{z === 'urun' ? 'Ürün' : 'Koli'} etiketi henüz yüklenmemiş kalem: <b>{m.join(', ')}</b>. <Link href={href('belgeler')}>Yükle</Link></div> : null; })}{!A.label.length ? <p className="sml muted">Ürün veya koli etiketi fotoğrafı yüklenip okunduğunda burada kontrol edilir.</p> :
          <table className="t"><tbody>{A.label.map((c, i) => <tr key={i}><td className="sml">{c.doc}</td><td><b>{c.label}</b><div className="sml">{c.note}</div></td><td><span className={'pill ' + (c.status === 'ok' ? 'ok' : c.status === 'bad' ? 'r' : 'w')}>{c.status === 'ok' ? '✓' : c.status === 'bad' ? (c.label === 'Model' ? 'Sorunlu' : 'Eksik') : 'Kontrol et'}</span></td></tr>)}</tbody></table>}</div>
      </div>
      <p className="note">Yapay zekâ bir uyarı sistemidir; resmî uygunluk kararı yerine geçmez. Son kontrol sizde ve gümrük müşavirinizdedir.</p>
    </>);
  }

  if (tab === 'odemeler') {
    const dekonts = docs.filter(x => x.doc_type === 'KD' || x.doc_type === 'BD' || (x.doc_type === 'EK' && x.source !== 'taslak'));
    const canPay = can(me.role, 'odeme');
    const pform = (p?: Record<string, any>) => (<ActionForm action={savePayment} submit={p ? 'Kaydet' : 'Ödeme ekle'}>
      <input type="hidden" name="no" value={no} /><input type="hidden" name="id" value={p?.id ?? ''} />
      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>
        <div><label>Tutar (USD)</label><input name="amount" className="fi" inputMode="decimal" defaultValue={p ? Number(p.amount) : ''} required /></div>
        <div><label>Vade</label><input name="due_date" type="date" className="fi" defaultValue={p?.due_date ?? ''} /></div>
        <div><label>Ödeme tarihi</label><input name="paid_at" type="date" className="fi" defaultValue={p?.paid_at ?? ''} /></div>
        <div><label>Banka referansı</label><input name="bank_ref" className="fi" defaultValue={p?.bank_ref ?? ''} /></div>
        <div className="full" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <label className="sml" style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}><input type="checkbox" name="paid" value="1" defaultChecked={!!p?.paid_at} /> Ödendi</label>
          <select name="document_id" className="fi" defaultValue={p?.document_id ?? ''} aria-label="Dekont"><option value="">Dekont bağla…</option>{dekonts.map(x => <option key={x.id} value={x.id}>{docType(x.doc_type)?.label}: {x.original_name}</option>)}</select>
          {!p && <input name="notes" className="fi" placeholder="Açıklama (ör. ek navlun farkı)" />}</div>
      </div></ActionForm>);
    body = (<>
      {f.status < 6 && payments.some(p => !p.paid_at) && <div className={'amsg ' + (f.status >= 3 ? 'e' : 'w')} style={{ maxWidth: 'none', marginTop: 0, marginBottom: 12 }}>Mal bedelinin tamamı, gümrük beyannamesi tescil edilmeden önce yurt dışına ödenmiş ve banka belgesiyle gösterilmiş olmalı. Yoksa ithalat vadeli sayılır ve <b>%6 KKDF</b> ödenir.</div>}
      <div className="card" style={{ marginBottom: 16 }}><h2>Ödeme planı · %{fmtNum(f.deposit_pct)} kapora, kalan yükleme öncesi</h2><div className="scroll"><table className="t"><thead><tr><th>Tür</th><th className="n">Tutar</th><th>Vade</th><th>Durum</th><th>Dekont</th></tr></thead><tbody>
        {payments.map(p => { const dd = daysUntil(p.due_date); return <tr key={p.id}><td><b>{p.kind === 'kapora' ? `Kapora %${fmtNum(f.deposit_pct)}` : p.kind === 'bakiye' ? 'Bakiye' : 'Diğer'}</b>{p.notes && <div className="sml muted">{p.notes}</div>}</td><td className="n">{fmtUsd(p.amount, 2)}</td><td>{fmtDate(p.due_date)}</td>
          <td>{p.paid_at ? <span className="pill ok">Ödendi · {fmtDate(p.paid_at)}</span> : dd == null ? <span className="pill n">Vade yok</span> : dd < 0 ? <span className="pill r">{-dd} gün gecikti</span> : <span className={'pill ' + (dd <= 5 ? 'r' : dd <= 10 ? 'w' : 'n')}>{dd} gün kaldı</span>}</td>
          <td>{p.document_id ? <a href={`/belge/${p.document_id}`} target="_blank" rel="noopener">Aç</a> : '—'}</td></tr>; })}
      </tbody></table></div></div>
      {canPay && <div className="g2">{payments.map(p => <div className="card" key={p.id}><h2>{p.kind === 'kapora' ? 'Kapora' : p.kind === 'bakiye' ? 'Bakiye' : 'Diğer ödeme'} · düzenle</h2>{pform(p)}</div>)}
        <div className="card"><h2>Ek ödeme ekle</h2>{pform()}</div></div>}
      {A.checks.filter(c => c.group === 'Ödemeler').map(c => <div key={c.key} className={'amsg ' + (c.status === 'ok' ? 'o' : 'e')} style={{ maxWidth: 'none' }}>{c.label}: {c.status === 'ok' ? 'plan ile uyumlu.' : c.note}</div>)}
    </>);
  }

  if (tab === 'tse') {
    const kararlar = decisions.filter(x => x.decision === 'kabul').map(x => String(x.check_key));
    const P = await customsPack(f, items, docs, approvedCe, prodDirs, kararlar);
    const [ith] = await sql`select value from app_settings where key = 'ithalatci'`;
    const PILL: Record<string, [string, string]> = { var: ['ok', 'Dosyada var'], eksik: ['r', 'Eksik'], hazirlanir: ['w', 'Sistem taslak hazırlar'], gerekmez: ['n', 'Gerekmez'], kontrol: ['w', 'Kontrol edin'] };
    const steps = (list: typeof P.tse) => <ol className="steps">{list.map(x => <li key={x.no}><div className="st-h"><b>{x.title}</b> <span className={'pill ' + PILL[x.status][0]}>{PILL[x.status][1]}</span></div>
      <div className="sml muted">{x.why}</div>{x.note && <div className="sml" style={{ marginTop: 2 }}>{x.note}</div>}
      {(x.docs.length > 0 || x.action) && <div className="sml" style={{ marginTop: 4, display: 'flex', gap: 10, flexWrap: 'wrap' }}>{x.docs.map(d => <a key={d.id} href={`/belge/${d.id}`} target="_blank" rel="noopener noreferrer">📄 {d.name}</a>)}{x.action && <Link className="btn sm k" href={x.action.href}>{x.action.label}</Link>}</div>}</li>)}</ol>;
    // Aynı belge birden çok başvuruda geçebilir; bir kez sayılır
    const miss = new Set([...P.tse, ...P.bat, ...P.gumruk].filter(x => x.status === 'eksik').map(x => /konşimento/i.test(x.title) ? 'BL' : /^(ticari )?fatura/i.test(x.title) ? 'CI' : x.title)).size;
    body = (<div style={{ display: 'grid', gap: 16 }}>
      {P.missingGtip.length > 0 && <div className="amsg e" style={{ maxWidth: 'none', marginTop: 0 }}>GTİP'i girilmemiş kalemler: {P.missingGtip.join(', ')}. TSE ve gümrük kontrolleri bu kalemler için yapılamaz; “Ürün kalemleri” sekmesinden GTİP girin.</div>}
      {P.stale && <div className="amsg w" style={{ maxWidth: 'none', marginTop: 0 }}>{P.stale}</div>}
      <Gerekenler no={no} P={P} docs={docs as never} kararlar={kararlar} adres={!!((ith?.value as Record<string, string> | undefined)?.adres || P.importerHint)} eta={!!f.eta} status={Number(f.status)} />
      <div className="card"><h2>Özet</h2><p className="sml" style={{ margin: 0 }}>{P.needTareks && <>TSE denetimi (TAREKS) <b>gerekli</b>: {P.tseModels.join(', ')}. </>}{P.needBat && <>Akü denetimi (TAREKS, Ticaret Bakanlığı) <b>gerekli</b>: {P.batModels.join(', ')}. </>}{P.otherTareks.length > 0 && <>Diğer TAREKS denetimi: {P.otherTareks.join('; ')}. </>}{!P.needTareks && !P.needBat && !P.otherTareks.length && <>Kalemlerin hiçbiri sistemdeki ürün güvenliği (TAREKS) listelerinde yok. </>}{miss ? <>Dosyada <b>{miss} zorunlu belge eksik</b>.</> : 'Zorunlu belgeler dosyada.'}</p>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}><Link className="btn p" href={`/dosyalar/${no}/beyan`}>Uygunluk beyanı taslakları</Link><a className="btn" href={`/dosyalar/${no}/belge-listesi`} target="_blank" rel="noopener noreferrer">Müşavire belge listesi (yazdır)</a><a className="btn" href={`/dosyalar/${no}/musavir-paketi`}>Belgeleri sıralı indir (ZIP)</a></div></div>
      {P.needTareks && <div className="card"><h2>1. TSE (TAREKS) başvurusu için belgeler</h2><p className="sml muted" style={{ marginTop: 0 }}>Başvuruyu müşaviriniz TAREKS sistemine bu sırayla yükler. Başvuru, gümrük beyannamesi tescil edilmeden yapılır. Fiili denetime düşerse belgeler 20 iş günü içinde yüklenir.</p>{steps(P.tse)}</div>}
      {P.needBat && <div className="card"><h2>{P.needTareks ? '2.' : '1.'} Akü ithalat denetimi için belgeler ({P.batModels.join(', ')})</h2><p className="sml muted" style={{ marginTop: 0 }}>Aküler TSE’ye değil, Ticaret Bakanlığı Ürün Güvenliği Denetimleri birimine gider. Başvuru yine TAREKS üzerinden yapılır.</p>{steps(P.bat)}</div>}
      <div className="card"><h2>{1 + Number(P.needTareks) + Number(P.needBat)}. Gümrük beyannamesi için müşavire verilecek belgeler</h2>{steps(P.gumruk)}</div>
      <div className="card"><h2>Belge tarihleri</h2>{P.dateRows.length ? <table className="t"><tbody>{P.dateRows.map((r, i) => <tr key={i}><td><b>{r.label}</b><div className="sml">{r.note}</div></td><td><span className={'pill ' + (r.status === 'ok' ? 'ok' : r.status === 'bad' ? 'r' : 'w')}>{r.status === 'ok' ? 'Uygun' : r.status === 'bad' ? 'Aykırı' : 'Kontrol et'}</span></td></tr>)}</tbody></table> : <p className="sml muted">Fatura, çeki listesi ve konşimento yüklenince tarihleri burada karşılaştırılır.</p>}
        {P.drafts[0] && <p className="sml" style={{ marginBottom: 0 }}>Fatura {trDate(P.drafts[0].draft.dates.ci)} · Çeki listesi {trDate(P.drafts[0].draft.dates.pl)} · Konşimento {trDate(P.drafts[0].draft.dates.bl)} · ETD {trDate(P.drafts[0].draft.dates.etd)} · ETA {trDate(P.drafts[0].draft.dates.eta)}</p>}</div>
    </div>);
  }
  if (tab === 'gumruk') body = (<div className="card"><h2>Gümrük süreci</h2><Flow labels={CUSTOMS.slice(1)} current={f.customs_stage - 1} />
    <ActionForm action={updateCustoms} submit="Kaydet"><input type="hidden" name="no" value={no} /><div className="form-grid">
      <div><label>Aşama</label><select name="customs_stage" className="fi" defaultValue={f.customs_stage}>{CUSTOMS.map((c, i) => <option key={c} value={i}>{c}</option>)}</select></div>
      <div><label>Beyanname no</label><input name="customs_decl_no" className="fi" defaultValue={f.customs_decl_no ?? ''} /></div>
      <div><label>Hat</label><select name="customs_line" className="fi" defaultValue={f.customs_line ?? ''}><option value="">—</option>{['Yeşil hat', 'Mavi hat', 'Sarı hat', 'Kırmızı hat'].map(x => <option key={x}>{x}</option>)}</select></div></div></ActionForm>
    <h2 style={{ marginTop: 20 }}>GTİP özeti</h2><table className="t"><thead><tr><th>Model</th><th>GTİP</th><th className="n">Adet</th><th className="n">Tutar</th></tr></thead><tbody>
      {items.map(i => <tr key={i.id}><td>{i.model}</td><td>{i.gtip ?? <span className="pill w">GTİP girilmemiş</span>}</td><td className="n">{fmtNum(i.qty)}</td><td className="n">{fmtUsd(num(i.qty) * num(i.unit_price), 2)}</td></tr>)}</tbody></table>
    <p className="note">Müşavir sisteme girmez. Beyanname ve vergi dekontunu Belgeler sekmesinden siz yüklersiniz; vergi tutarlarını Maliyet sekmesine girersiniz.</p></div>);

  if (tab === 'maliyet') body = (<div className="card"><h2>Geliş maliyeti {cost?.is_final ? <span className="pill ok">Kesin</span> : <span className="pill w">Tahmini</span>}</h2>
    <CostForm no={no} isFinal={!!cost?.is_final} items={items.map(i => ({ model: i.model, qty: num(i.qty), unit_price: num(i.unit_price), unit_weight_kg: num(i.unit_weight_kg) || num(i.prod_kg) }))}
      init={costInput(cost as never)} saved={!!cost} />
    <div style={{ marginTop: 12 }}><a className="btn" href={`/rapor/dosya/${no}`} target="_blank" rel="noopener">Yazdırılabilir dosya raporu</a></div></div>);

  if (tab === 'gecmis') body = (<div className="card"><h2>Dosya geçmişi</h2><div className="scroll"><table className="t"><tbody>
    {logs.map((l, i) => <tr key={i}><td className="sml" style={{ whiteSpace: 'nowrap' }}>{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(l.at)}</td><td>{ACTION_LABELS[l.action] ?? l.action}<div className="sml muted">{Object.entries(l.detail).filter(([k]) => k !== 'dosya').map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' · ')}</div></td><td className="sml">{l.user_email}</td></tr>)}
    {!logs.length && <tr><td className="muted">Kayıt yok.</td></tr>}</tbody></table></div></div>);

  return (<>
    <PageHead title={<><DosyaNo no={no} /> <span style={{ fontWeight: 500, color: 'var(--mu)' }}>· {f.title}</span></>} sub={`${no} · ${f.short_name} · ${f.container_type ?? 'konteyner ?'} · ${f.pol ?? '?'} → ${f.pod ?? '?'} · ${fmtUsd(total)}`}>
      <StatusPill s={f.status} /><Link className="btn" href="/dosyalar">← Dosyalar</Link></PageHead>
    <div className="card" style={{ marginBottom: 16, paddingBottom: 8 }}><Flow labels={STATUS} current={f.status} /></div>
    {missing.length > 0 && tab !== 'belgeler' && <div className="miss"><div><b>Bu aşama için {missing.length} zorunlu belge eksik</b><span>{missing.map(x => x.label).join(', ')}</span></div><Link className="btn p" href={href('belgeler')}>Belgeleri yükle →</Link></div>}
    <TabScroll /><nav className="tabs">{TABS.map(([k, l]) => <Link key={k} href={href(k)} className={tab === k ? 'on' : ''}>{l}
      {k === 'belgeler' && missing.length ? <> <span className="pill r">{missing.length} eksik</span></> : null}
      {k === 'kontrol' && badCount ? <> <span className="pill r">{badCount}</span></> : null}</Link>)}</nav>
    {body}
  </>);
}
