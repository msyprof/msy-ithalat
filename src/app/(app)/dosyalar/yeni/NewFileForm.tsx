'use client';
import { useRef, useState } from 'react';
import ActionForm from '@/components/ActionForm';
import ShipmentFields from '../ShipmentFields';
import ItemsEditor, { type ItemRow, type Prod } from '../ItemsEditor';
import { createFile } from '../actions';
import { draftUpload, readProforma } from '../proforma';
import { INCOTERMS, fmtUsd } from '@/lib/domain';
import { sameModel } from '@/lib/models';

type Sup = { id: string; short_name: string; name: string };
const words = (s: unknown) => String(s ?? '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length >= 4 && !/^(LTD|LIMITED|COMPANY|CORP|GROUP|TRADING|INDUSTRY|INDUSTRIAL|TECHNOLOGY|MANUFACT\w*|TOOLS?|MACHINERY|IMPORT|EXPORT|YONGKANG|NINGBO|ZHEJIANG|CHINA)$/.test(w));
const numStr = (v: unknown) => typeof v === 'number' && isFinite(v) ? String(v) : '';
type Item = { model?: string | null; description?: string | null; qty?: number | null; unit_price?: number | null; modelsiz?: boolean };

export default function NewFileForm({ sups, prods }: { sups: Sup[]; prods: Prod[] }) {
  const [v, setV] = useState<Record<string, unknown>>({}); const [rows, setRows] = useState<ItemRow[] | undefined>();
  const [n, setN] = useState(0); const [draft, setDraft] = useState(''); const [step, setStep] = useState(''); const [err, setErr] = useState(''); const [info, setInfo] = useState<string[]>([]);
  const inp = useRef<HTMLInputElement>(null), form = useRef<HTMLDivElement>(null);
  const read = async (file: File) => {
    const cur = JSON.parse((form.current?.querySelector('input[name=items]') as HTMLInputElement | null)?.value || '[]') as unknown[];
    if (cur.length && !window.confirm('Girdiğiniz kalemlerin yerine proformadaki kalemler yazılacak. Devam edilsin mi?')) return;
    setErr(''); setInfo([]); setStep('Yükleniyor…');
    try {
      const u = await draftUpload(file.name, file.size); if (!u.url) throw new Error(u.error);
      const put = await fetch(u.url, { method: 'PUT', body: file, headers: { 'content-type': 'application/octet-stream' } }); if (!put.ok) throw new Error('Yükleme başarısız (' + put.status + ')');
      setStep('Yapay zekâ proformayı okuyor…');
      const r = await readProforma(u.token!, draft || undefined); if (!r.data) throw new Error(r.error);
      const d = r.data, note: string[] = [], out: ItemRow[] = [];
      for (const i of d.items as Item[]) {
        const desc = String(i.description ?? '').trim(), raw = String(i.model ?? '').trim(), p = raw ? prods.find(x => sameModel(x.model, raw)) : undefined;
        const model = p?.model ?? (raw.replace(/^MSY[\s-]+(?=[0-9A-Z])/i, '') || desc.slice(0, 40)).toUpperCase(); if (!model) continue;
        if (i.modelsiz) note.push(`“${model}” satırında model numarası yazmıyor; ürün adı kullanıldı, düzeltin.`);
        const same = out.find(x => sameModel(x.model, model) && x.unit_price === numStr(i.unit_price)); if (same) { same.qty = String(Number(same.qty || 0) + Number(i.qty ?? 0)); continue; }
        if (!i.qty || i.unit_price == null) note.push(`${model}: ${!i.qty ? 'adet' : 'birim fiyat'} okunamadı, elle yazın.`);
        out.push({ model, description: p?.description ?? desc, qty: numStr(i.qty), unit_price: numStr(i.unit_price), gtip: p?.gtip ?? '', unit_weight_kg: p?.unit_weight_kg ?? '', needs_cert: !/spare|parts?\b|yedek|par[çc]a|accessor|aksesuar/i.test(p?.description ?? desc) });
      }
      const f = new FormData(form.current!.querySelector('form')!), old = (k: string) => String(f.get(k) ?? '');
      const sw = words(d.seller), sup = old('supplier_id') || sups.find(s => words(s.name + ' ' + s.short_name).some(w => sw.includes(w)))?.id || '';
      const inc = String(d.incoterm ?? '').toUpperCase(), day = (x: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(x)) ? String(x) : '';
      const keep: Record<string, unknown> = {}; for (const k of ['title', 'deposit_pct', 'container_type', 'etd', 'eta', 'notes']) keep[k] = old(k);
      setV({ ...keep, supplier_id: sup, pi_no: d.doc_no ?? old('pi_no'), pi_date: day(d.date) || old('pi_date'), pol: d.port_of_loading ?? old('pol'), pod: d.port_of_discharge ?? old('pod'), incoterm: INCOTERMS.find(x => inc.startsWith(x)) ?? old('incoterm') });
      const sum = out.reduce((t, x) => t + Number(x.qty || 0) * Number(x.unit_price || 0), 0), tot = Number(d.total_amount ?? 0);
      if (d.currency && !/USD|\$/i.test(String(d.currency))) note.push(`Proforma para birimi ${d.currency}. Sistem tutarları USD olarak tutar, fiyatları kontrol edin.`);
      if (tot > 0 && Math.abs(tot - sum) > 0.5) note.push(`Kalemlerin toplamı ${fmtUsd(sum, 2)}, belgedeki toplam ${fmtUsd(tot, 2)}. Eksik ya da yanlış okunan satır olabilir.`);
      if (!sup) note.push('Tedarikçi eşleşmedi, listeden seçin.');
      setRows(out); setDraft(r.draft!); setN(x => x + 1);
      setInfo([`${out.length} kalem dolduruldu${tot > 0 && Math.abs(tot - sum) <= 0.5 ? `, toplam ${fmtUsd(sum, 2)} belgeyle aynı` : ''}. Kaydetmeden önce model, adet ve fiyatları proformayla karşılaştırın.`, ...note]);
    } catch (e) { setErr((e as Error).message || 'Proforma okunamadı.'); }
    setStep('');
  };
  return (<div ref={form}>
    <div className="card" style={{ marginBottom: 16 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 320px' }}><h2 style={{ marginBottom: 4 }}>Proformadan doldur</h2><p className="sml muted" style={{ margin: 0 }}>Proformayı seçin; kalemler, adetler, fiyatlar ve sevkiyat bilgileri kendiliğinden yazılsın. Belge dosyaya da eklenir, ikinci kez okutulmaz. İsterseniz aşağıyı elle doldurun.</p></div>
      <input ref={inp} type="file" hidden aria-label="Proforma seç" accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) read(f); }} />
      <button type="button" className="btn p" disabled={!!step} onClick={() => inp.current?.click()}>{step || (draft ? 'Başka proforma seç' : 'Proforma seç')}</button></div>
      {err && <div className="amsg e" role="alert" style={{ maxWidth: 'none' }}>{err}</div>}
      {info.length > 0 && <div className={'msg ' + (info.length > 1 ? 'w' : '')} role="status" style={{ marginTop: 12 }}>{info.map((x, i) => <div key={i}>{x}</div>)}</div>}</div>
    <ActionForm action={createFile} submit="Dosyayı oluştur"><input type="hidden" name="proforma" value={draft} />
      <div className="card" style={{ marginBottom: 16 }}><h2>Sipariş ve sevkiyat</h2><ShipmentFields key={n} v={v} sups={sups} withSupplier /></div>
      <div className="card"><h2>Ürün kalemleri</h2><ItemsEditor key={n} products={prods} initial={rows} autoAll={n > 0} /></div>
    </ActionForm></div>);
}
