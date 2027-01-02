'use client';
import { useMemo, useState } from 'react';
import ActionForm from '@/components/ActionForm';
import Karar from './Karar';
import { dirKey } from '@/lib/directives';
import { saveDraft } from './actions';
import { checkDates, dirName, trDate, type Draft } from '@/lib/declaration';
import { initialFields, lines, otoAlanlar, OTO } from '@/lib/beyan-alan';

type Win = { lo: string | null; hi: string | null; suggest: string | null };

export default function DocDraftEditor({ no, today, draft, window: w, saved, importer, imzali }: {
  no: string; today: string; draft: Draft; window: Win; imzali: boolean;
  saved: { date: string | null; fields: Record<string, string> } | null; importer: Record<string, string> | null;
}) {
  const sf = saved?.fields ?? {}, oto = otoAlanlar(draft, today);
  // Eski usulde kaydedilmiş taslakta hangi satırın elle yazıldığı bilinmez: raporlardan yenilenir, eski hâli tek tuşla geri gelir
  const eskiListe = !('oto' in sf) && (['directives', 'standards', 'basis'] as const).some(k => sf[k] != null && sf[k] !== oto[k]) ? sf : null;
  // Beyan imzalandığı gün tarihlenir: varsayılan bugün. Mal gemiye yüklendiyse yeni beyana yükleme öncesi tarih verilmez (geriye tarih atılmaz).
  const shipD = draft.dates.bl ?? draft.dates.etd;
  const [v, setV] = useState(() => initialFields(draft, sf, today, importer?.teknik ?? ''));
  const [date, setDate] = useState(shipD && today > shipD ? (saved?.date && saved.date >= today ? saved.date : '') : saved?.date ?? today);
  const [imp, setImp] = useState({ unvan: 'MSY Professional', adres: '', tel: '', eposta: '', web: '', vergi: '', teknik: '', ...(importer ?? {}) });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const setI = (k: keyof typeof imp) => (e: React.ChangeEvent<HTMLInputElement>) => setImp({ ...imp, [k]: e.target.value });
  const rows = useMemo(() => checkDates(draft.dates, date || null, today), [draft.dates, date, today]);
  const ship = shipD;
  const empty = ([['address', 'üretici adresi'], ['brand', 'marka'], ['place', 'düzenlendiği yer'], ['signName', 'imzalayan'], ['signTitle', 'görevi'], ['standards', 'standartlar']] as [keyof typeof v, string][]).filter(([k]) => !v[k].trim()).map(x => x[1]).concat(draft.needsTechFile && !v.techFile.trim() ? ['teknik dosya yetkilisi'] : []).concat(imp.adres.trim() ? [] : ['ithalatçı adresi (siz)']);
  const lateNow = !!ship && today > ship;
  // Tarih kuralı uyarı olarak görünür, yazdırmayı engellemez. Tek engel: yüklenmiş malın yeni beyanına eski tarih yazmak (geriye tarih atmak)
  const geri = lateNow && !!date && date < today, bad = !lines(v.directives).length || geri;

  const inp = (k: keyof typeof v, label: string, wide = false) => <div className={wide ? 'full' : ''}><label htmlFor={'dd-' + k}>{label}</label><input id={'dd-' + k} className="fi" value={v[k]} onChange={set(k)} /></div>;
  const ta = (k: keyof typeof v, label: string) => <div className="full"><label htmlFor={'dd-' + k}>{label}</label><textarea id={'dd-' + k} className="fi" rows={Math.max(3, lines(v[k]).length + (k === 'directives' ? 4 : 1))} value={v[k]} onChange={set(k)} /></div>;

  return (<div className="dd-grid">
    <div className="no-print">
      {draft.signedDocs.length > 0 && <div className="card" style={{ marginBottom: 12 }}><h2>Dosyadaki imzalı beyanlar</h2>
        <table className="t"><tbody>{draft.signedDocs.map(d => <tr key={d.id}><td><a href={`/belge/${d.id}`} target="_blank" rel="noopener noreferrer">{d.name}</a><div className="sml">Model: {d.models.join(', ')} · Tarih: {trDate(d.issue)}</div>{d.notes.map((n, i) => <div key={i} className={'sml' + (d.kabul ? ' muted' : '')} style={d.kabul ? undefined : { color: 'var(--rk)' }}>{n}</div>)}{d.infos.map((n, i) => <div key={'i' + i} className="sml muted">{n}</div>)}</td><td><span className={'pill ' + (d.yedek ? 'n' : !d.notes.length || d.kabul ? 'ok' : 'w')}>{d.yedek ? 'Yedek' : !d.notes.length ? 'Uygun' : d.kabul ? 'Kabul ettiniz' : 'Kontrol et'}</span>{!d.yedek && d.notes.length > 0 && !d.ciddi && <div style={{ marginTop: 6 }}><Karar no={no} k={'beyan:' + d.id} geri={d.kabul} label={d.kabul ? 'Geri al' : 'Böyle kabul et'} /></div>}</td></tr>)}</tbody></table></div>}
      {lateNow && !imzali && <div className="amsg w" style={{ maxWidth: 'none', marginTop: 0, marginBottom: 12 }}>Mal {trDate(ship)} tarihinde yüklenmiş ve bu ürünün imzalı declaration’ı dosyada yok. Fabrikada yüklemeden önce imzalanmış belge varsa onu yükleyin. Yoksa yenisini hazırlayabilirsiniz; TSE yükleme sonrası tarihi kabul etmeyebilir, müşavirinize sorun.</div>}
      <div className="card" style={{ marginBottom: 12 }}><h2>Direktifler ve dayanakları</h2>
        <table className="t"><tbody>{draft.evidence.map(e => <tr key={e.dir}><td><b>{e.name}</b><div className="sml">{e.docs.length ? <>Dosyada: {e.docs.join(', ')}</> : null}</div>{e.status === 'beyan' ? <div className="sml muted">Belgenin sizde olduğunu işaretlediniz. Dosyada yok; denetimde istenirse hazır bulundurun.</div> : e.status !== 'ok' && <div className={'sml' + (e.status === 'bilgi' ? ' muted' : '')}>{e.status === 'kismi' && e.missing.length ? <>Yeterli belgesi olmayan model: {e.missing.join(', ')}. </> : null}{e.ask}</div>}</td><td><span className={'pill ' + (e.status === 'ok' || e.status === 'beyan' ? 'ok' : e.status === 'bilgi' ? 'n' : e.status === 'yok' ? 'r' : 'w')}>{e.status === 'ok' ? 'Belge var' : e.status === 'beyan' ? 'Sizde var' : e.status === 'bilgi' ? 'Bilgi' : e.status === 'yok' ? 'Belge yok' : e.status === 'teyit' ? 'Teyit alın' : 'Eksik'}</span>{(e.status === 'yok' || e.status === 'kismi' || e.status === 'beyan') && <div style={{ marginTop: 6 }}><Karar no={no} k={'belgem:' + dirKey(e.dir)} geri={e.status === 'beyan'} label={e.status === 'beyan' ? 'Geri al' : 'Belge bende var'} /></div>}</td></tr>)}</tbody></table>
        {draft.partStd.length > 0 && <div className="amsg w" style={{ marginTop: 8 }}>Dosyadaki test raporu standartların tamamını kapsamıyor: {draft.partStd.join('; ')}. Üreticiden tam test raporu isteyin.</div>}
        {draft.droppedDirs.length + draft.droppedStds.length > 0 && <p className="sml muted" style={{ marginBottom: 0 }}>Belgelerde geçtiği hâlde bu ürüne ait olmadığı için yazılmadı: {[...draft.droppedDirs.map(d => dirName(d)[0]), ...draft.droppedStds].join(', ')}.</p>}
        {draft.notified && <div className="amsg w" style={{ marginTop: 8 }}>Zincirli testerede onaylanmış kuruluş belgesi gerekebilir; tip inceleme sertifikasını isteyin.</div>}
        {!draft.kind && <div className="amsg w" style={{ marginTop: 8 }}>Ürün türü açıklamadan anlaşılamadı; direktifler belgelerden alındı. Listeyi kontrol edin.</div>}
      </div>
      <div className="card">
        <h2>Tarih</h2>
        <div className="form-grid">
          <div><label htmlFor="dd-date">Beyan tarihi</label><input id="dd-date" type="date" className="fi" value={date} min={lateNow ? today : undefined} onChange={e => setDate(e.target.value)} /></div>
          <div className="sml" style={{ alignSelf: 'end' }}>Uygun aralık: <b>{trDate(w.lo)}</b> (son sertifika/rapor) – <b>{trDate(w.hi)}</b> (fatura / gemiye yükleme)</div>
        </div>
        <table className="t" style={{ marginTop: 10 }}><tbody>{rows.map((r, i) => <tr key={i}><td><b>{r.label}</b><div className="sml">{r.note}</div></td><td><span className={'pill ' + (r.status === 'ok' ? 'ok' : r.status === 'bad' ? 'r' : 'w')}>{r.status === 'ok' ? 'Uygun' : r.status === 'bad' ? 'Aykırı' : 'Kontrol et'}</span></td></tr>)}</tbody></table>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>Üretici ve ürün</h2>
        {eskiListe && <div className="amsg o" style={{ maxWidth: 'none' }}>Bu taslak daha önce kaydedilmişti. Mevzuat, standart ve rapor listeleri dosyadaki güncel belgelerden yenilendi. <button type="button" className="btn sm" onClick={() => setV({ ...v, directives: eskiListe.directives ?? v.directives, standards: eskiListe.standards ?? v.standards, basis: eskiListe.basis ?? v.basis })}>Eski listeleri geri getir</button></div>}
        {!eskiListe && OTO.some(k => k !== 'docNo' && v[k] !== oto[k]) && <div className="amsg w" style={{ maxWidth: 'none' }}>Bazı satırları elle değiştirdiniz; bunlar yeni raporlarla kendiliğinden değişmez. <button type="button" className="btn sm" onClick={() => setV({ ...v, ...oto })}>Raporlardan yeniden doldur</button></div>}
        <div className="form-grid">{inp('manufacturer', 'Üretici unvanı', true)}{inp('address', 'Üretici adresi', true)}{inp('productName', 'Ürün adı (İngilizce)', true)}{inp('brand', 'Marka')}{inp('model', 'Modeller', true)}{inp('serial', 'Seri no aralığı / parti')}{inp('year', 'Üretim yılı')}</div>
        {draft.suggested && <div className="amsg w" style={{ marginTop: 8 }}>Dosyada bu model için sertifika veya onaylı beyan olmadığından yönetmelik ve standartlar GTİP araştırmasının önerisinden alındı. Tedarikçinin test raporlarıyla karşılaştırıp düzeltin.</div>}
        {!lines(v.directives).length && <div className="amsg e" style={{ marginTop: 8 }}>Yönetmelik listesi boş. Ürün kartında zorunlu direktifleri seçin, CE / test raporunu yükleyin ya da bu ürünün GTİP'ini “Gümrük ve GTİP” sayfasında sorgulayın.</div>}
        <div className="form-grid" style={{ marginTop: 8 }}>{ta('directives', 'Direktif / yönetmelikler (her satıra bir)')}{ta('standards', 'Uyumlaştırılmış standartlar (her satıra bir, yılıyla)')}{ta('basis', 'Dayanak sertifika ve test raporları')}{draft.noise && ta('noise', 'Gürültü değerleri (ürün üzerindeki LwA etiketiyle aynı olmalı)')}</div>
        <div className="form-grid" style={{ marginTop: 8 }}>{inp('docNo', 'Beyan no')}{inp('place', 'Düzenlendiği yer (şehir, ülke)')}{inp('signName', 'İmzalayan (üretici yetkilisi)')}{inp('signTitle', 'Görevi')}{draft.needsTechFile && inp('techFile', 'Teknik dosyayı hazırlamaya yetkili kişi (ad, adres)', true)}</div>
        {draft.needsTechFile && <p className="sml muted" style={{ marginBottom: 0 }}>2006/42 beyanında zorunludur. Kimi yazacağını üretici belirler; adını yazmadan önce o kişinin onayını alın.</p>}
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>İthalatçı (sizin firma bilgileriniz)</h2>
        <div className="form-grid">
          <div><label htmlFor="im-u">Unvan</label><input id="im-u" className="fi" value={imp.unvan} onChange={setI('unvan')} /></div>
          <div className="full"><label htmlFor="im-a">Adres</label><input id="im-a" className="fi" value={imp.adres} onChange={setI('adres')} /></div>
          <div><label htmlFor="im-t">Telefon</label><input id="im-t" className="fi" value={imp.tel} onChange={setI('tel')} /></div>
          <div><label htmlFor="im-e">E-posta</label><input id="im-e" className="fi" value={imp.eposta} onChange={setI('eposta')} /></div>
          <div><label htmlFor="im-w">Web</label><input id="im-w" className="fi" value={imp.web} onChange={setI('web')} /></div>
          <div className="full"><label htmlFor="im-k">Teknik dosya yetkilisi (ad, adres)</label><input id="im-k" className="fi" value={imp.teknik} onChange={setI('teknik')} /></div>
        </div>
        <p className="sml muted" style={{ marginBottom: 0 }}>Bir kez kaydedince tüm dosyalarda kullanılır.</p>
      </div>
      <ActionForm action={saveDraft} submit="Taslağı kaydet">
        <input type="hidden" name="no" value={no} /><input type="hidden" name="model" value={draft.key} /><input type="hidden" name="doc_date" value={date} />
        <input type="hidden" name="fields" value={JSON.stringify({ ...v, oto })} /><input type="hidden" name="importer" value={JSON.stringify(imp)} />
      </ActionForm>
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn k" disabled={bad} onClick={() => window.print()}>Yazdır / PDF olarak kaydet</button>
        {bad ? <span className="sml" style={{ color: 'var(--rk)' }}>{geri ? 'Mal yüklenmiş; yeni hazırlanan belgeye bugünden eski tarih yazılamaz. Bugünü yazın veya boş bırakın, tarihi fabrika imzaladığı gün yazsın.' : 'Yönetmelik listesi boşken yazdırılamaz.'}</span> : lateNow ? <span className="sml muted">Mal yüklenmiş. TSE yüklemeden sonraki tarihi kabul etmeyebilir; fabrikada önceden imzalanmış belge varsa onu kullanın.</span> : null}
        {empty.length > 0 && <span className="sml" style={{ color: 'var(--rk)' }}>Üretici tamamlamalı: {empty.join(', ')}.</span>}
      </div>
      <p className="sml muted">Beyan üreticinin belgesidir: üretici yetkilisi imzalar ve kaşeler. Taslağı tedarikçinize gönderin, imzalı halini yüklemeden önce tarihiyle birlikte “Belgeler” sekmesine ekleyin.</p>
    </div>

    <div className="doc-a4" aria-label="Uygunluk beyanı önizleme">
      <div className="doc-h"><div>EU DECLARATION OF CONFORMITY</div><div className="tr">AB UYGUNLUK BEYANI</div><div className="doc-no">No: {v.docNo}</div></div>
      <ol className="doc-ol">
        <li><b>Product / Ürün:</b> {v.productName || '…'}<br /><b>Brand / Marka:</b> {v.brand || '…'} · <b>Model / Type:</b> {v.model}{v.serial ? <> · <b>Serial / Batch:</b> {v.serial}</> : null} · <b>Year / Yıl:</b> {v.year}</li>
        <li><b>Manufacturer / Üretici:</b> {v.manufacturer || '…'}<br />{v.address || 'Address / Adres: …'}</li>
        <li><b>Importer in Türkiye / Türkiye'deki ithalatçı:</b> {imp.unvan || '…'}{imp.adres ? <>, {imp.adres}</> : null}{imp.tel ? <> · Tel: {imp.tel}</> : null}{imp.eposta ? <> · {imp.eposta}</> : null}</li>
        {draft.needsTechFile && <li><b>Person authorised to compile the technical file / Teknik dosyayı hazırlamaya yetkili kişi:</b> {v.techFile || '…'}</li>}
        <li>This declaration of conformity is issued under the sole responsibility of the manufacturer.<br /><span className="tr">Bu uygunluk beyanı yalnızca üreticinin sorumluluğu altında düzenlenmiştir.</span></li>
        <li>The object of the declaration described above is in conformity with the relevant Union harmonisation legislation:<br /><span className="tr">Yukarıda tanımlanan beyan konusu ürün aşağıdaki ilgili mevzuata uygundur:</span>
          <ul>{lines(v.directives).map((d, i) => <li key={i}>{d}{dirName(d)[1] !== d ? <span className="tr"> — {dirName(d)[1]}</span> : null}</li>)}</ul></li>
        <li>References to the relevant harmonised standards used / Uygulanan uyumlaştırılmış standartlar:<ul>{lines(v.standards).map((d, i) => <li key={i}>{d}</li>)}</ul></li>
        {draft.moduleA && <li>Conformity assessment under Regulation (EU) 2023/1230: internal production control (Module A).<br /><span className="tr">2023/1230/AB kapsamında uygunluk değerlendirmesi: iç üretim kontrolü (Modül A).</span></li>}
        {lines(v.basis).length > 0 && <li>Certificates and test reports / Sertifika ve test raporları:<ul>{lines(v.basis).map((d, i) => <li key={i}>{d}</li>)}</ul></li>}
        {v.noise?.trim() && <li><b>Noise emission / Gürültü emisyonu (2000/14/EC):</b> {v.noise}</li>}
      </ol>
      <div className="doc-sign">
        <div>Signed for and on behalf of / Adına imzalayan: <b>{v.manufacturer || '…'}</b></div>
        <div>Place and date of issue / Yer ve tarih: <b>{v.place || '…'}, {date ? trDate(date) : '____ / ____ / ________'}</b></div>
        <div className="sig-row"><div>Name, function / Ad, görev:<br /><b>{v.signName || '…'}</b>, {v.signTitle || '…'}</div><div className="sig-box">Signature and company stamp<br />İmza ve kaşe</div></div>
      </div>
    </div>
  </div>);
}
