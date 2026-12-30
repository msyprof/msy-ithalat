import 'server-only';
// TSE (TAREKS) başvurusu ve gümrük beyannamesi için gereken belgeler: sırasıyla, dosyada olup olmadıkları ve sistemin hazırlayabildikleri.
import { sql } from './db';
import { ugdFor, dutyFor } from './feasibility';
import { measuresFor } from './measures';
import { ceCoverage } from './doccompare';
import { modelSlots, slotMissing } from './models';
import { groupKey } from './doc-rules';
import { buildDraft, checkDates, dateWindow, normModel, type DateRow } from './declaration';
import { todayIst, num } from './domain';

type AnyRec = Record<string, any>;
export type Step = { no: number; title: string; why: string; status: 'var' | 'eksik' | 'hazirlanir' | 'gerekmez' | 'kontrol'; docs: { id: string; name: string }[]; action?: { label: string; href: string }; note?: string };

export async function customsPack(f: AnyRec, items: AnyRec[], docs: AnyRec[], approvedUb: AnyRec[], prodDirs: Record<string, string[]>) {
  const live = docs.filter(d => !d.deleted_at);
  const by = (t: string) => live.filter(d => d.doc_type === t).map(d => ({ id: d.id as string, name: d.original_name as string }));
  const codes = [...new Set(items.map(i => String(i.gtip ?? '').replace(/\D/g, '')).filter(c => c.length >= 8))];
  // GTİP bazında resmî listeler (veritabanı sorguları sırayla: bağlantı havuzu eşzamanlı sorguda takılıyor)
  const per: Record<string, { tareks: string[]; igv: number; dmp: boolean; goz: AnyRec[] }> = {};
  for (const c of codes) {
    const u = await ugdFor(c).catch(() => null); const d = await dutyFor(c).catch(() => null); const m = await measuresFor(c).catch(() => null);
    per[c] = { tareks: (u?.hits ?? []).map(h => `ÜGD ${h.teblig}${h.ek ? ' ' + h.ek : ''}`), igv: num(d?.igv?.pct), dmp: !!(m?.damping.length || m?.korunma.length), goz: m?.gozetim ?? [] };
  }
  const tareksModels = [...new Set(items.filter(i => per[String(i.gtip ?? '').replace(/\D/g, '')]?.tareks.length).map(i => String(i.model)))];
  const needTareks = tareksModels.length > 0;
  const needOrigin = Object.values(per).some(p => p.igv > 0 || p.dmp);
  const gozItems = items.filter(i => per[String(i.gtip ?? '').replace(/\D/g, '')]?.goz.length);
  const missingGtip = items.filter(i => String(i.gtip ?? '').replace(/\D/g, '').length < 8).map(i => String(i.model));

  // Uygunluk beyanı: imzalı beyan dosyada yoksa sistem taslak hazırlar
  const cov = ceCoverage(items, live), slots = modelSlots(items, live);
  const noCe = slotMissing(slots, 'CE'), noLabel = [...new Set([...slotMissing(slots, 'urun'), ...slotMissing(slots, 'koli')])];
  const products = await sql`select model, description, brand, gtip, required_directives from products where upper(model) = any(${items.map(i => String(i.model).toUpperCase())})`;
  const obl: Record<string, AnyRec> = {};
  for (const c of codes) { const [o] = await sql`select extra from gtip_obligations where code = ${c} and extra is not null order by created_at desc limit 1`; if (o) obl[c] = o.extra; }
  const today = todayIst();
  // Aynı tür ürünün bütün modelleri tek beyanda toplanır (ör. Cordless Drill: 7116, 7113, 7118)
  const groups = new Map<string, AnyRec[]>();
  for (const c of cov) { const it = items.find(i => String(i.model) === c.model)!; const p = products.find(x => String(x.model).toUpperCase() === c.model.toUpperCase()); const k = groupKey(it.description || p?.description, c.model); groups.set(k, [...(groups.get(k) ?? []), it]); }
  const drafts = [...groups.values()].map(g => {
    const ps = g.map(i => products.find(x => String(x.model).toUpperCase() === String(i.model).toUpperCase())).filter(Boolean) as AnyRec[];
    const pd = [...new Set(g.flatMap(i => prodDirs[normModel(i.model)] ?? []).concat(ps.flatMap(p => p.required_directives ?? [])))];
    const ai = g.map(i => obl[String(i.gtip ?? '').replace(/\D/g, '')]).find(Boolean) ?? ps.map(p => obl[String(p.gtip ?? '').replace(/\D/g, '')]).find(Boolean) ?? null;
    const dr = buildDraft(f, g, ps, live, approvedUb, pd, ai, today);
    const unsigned = cov.filter(c => dr.models.includes(c.model) && !c.doc).map(c => c.model);
    return { model: dr.model, unsigned, draft: dr, window: dateWindow(dr.dates) };
  });
  const allDates = drafts[0]?.draft.dates ?? null;
  const dateRows: DateRow[] = allDates ? checkDates(allDates, null, today) : [];

  const has = (t: string) => by(t).length > 0;
  const st = (ok: boolean): Step['status'] => ok ? 'var' : 'eksik';
  const ubAll = drafts.length > 0 && drafts.every(d => !d.unsigned.length);
  const fob = ['FOB', 'EXW'].includes(String(f.incoterm ?? 'FOB'));
  const insBuyer = ['FOB', 'EXW', 'CFR'].includes(String(f.incoterm ?? 'FOB'));
  const href = (x: string) => `/dosyalar/${f.file_no}${x}`;

  const tse: Step[] = needTareks ? [
    { no: 1, title: 'Ticari fatura (Commercial Invoice)', why: 'TAREKS başvurusuna eklenir; ürün, adet ve değer bilgisi buradan alınır.', status: st(has('CI')), docs: by('CI') },
    { no: 2, title: 'Konşimento (Bill of Lading)', why: 'Malın gemiye yüklendiğini ve varış bilgisini gösterir.', status: st(has('BL')), docs: by('BL') },
    { no: 3, title: 'AB Uygunluk Beyanı (her ürün grubu için, üretici imzalı)', why: 'TSE denetiminde ilk bakılan belge. Tarihi gemiye yüklemeden önce olmalı.', status: ubAll ? 'var' : 'hazirlanir', docs: by('UB'),
      action: { label: 'Taslakları aç', href: href('/beyan') }, note: ubAll ? undefined : `İmzalı beyanı olmayan model: ${drafts.flatMap(d => d.unsigned).join(', ')}. Sistem taslak hazırlar; üreticiye imzalatıp yükleyin.` },
    { no: 4, title: 'CE sertifikası ve test raporları', why: 'Beyanın dayanağı (EMC, makine, LVD, RoHS vb. raporlar).', status: st(has('CE') || has('TR')), docs: [...by('CE'), ...by('TR')], note: noCe.length && has('CE') ? `CE belgesi olmayan kalem: ${noCe.join(', ')}` : undefined },
    { no: 5, title: 'Ürün ve koli etiketi fotoğrafları', why: 'CE işareti, ithalatçı unvanı ve adresi, model ve seri/parti bilgisi görünmeli.', status: st(has('ET')), docs: by('ET'), note: noLabel.length && has('ET') ? `Ürün veya koli etiketi eksik kalem: ${noLabel.join(', ')}` : undefined },
    { no: 6, title: 'Türkçe kullanım kılavuzu ve garanti belgesi (gerekiyorsa)', why: 'Ürün güvenliği denetiminde istenebilir. Gerekip gerekmediği “Gümrük ve GTİP → tabi olduğu belgeler”de ürün bazında yazar.', status: 'kontrol', docs: [] },
  ] : [];

  const gumruk: Step[] = ([
    { no: 1, title: 'Ticari fatura (asıl, imzalı ve kaşeli)', why: 'Gümrük kıymetinin ve beyannamenin temeli.', status: st(has('CI')), docs: by('CI') },
    { no: 2, title: 'Çeki listesi (Packing List)', why: 'Koli sayısı, brüt/net ağırlık; fatura ile aynı tarih ve numara olmalı.', status: st(has('PL')), docs: by('PL') },
    { no: 3, title: 'Konşimento (asıl veya “telex release”)', why: 'Malın teslim alınması için; ordinonun alınmasında kullanılır.', status: st(has('BL')), docs: by('BL') },
    { no: 4, title: 'Varış ihbarı (acentadan)', why: 'Ordino ve liman işlemleri için.', status: st(has('VI')), docs: by('VI') },
    { no: 5, title: 'Navlun faturası', why: fob ? `Teslim şekli ${f.incoterm ?? 'FOB'}: navlun gümrük kıymetine eklenir, faturası istenir.` : 'Navlun satıcıya ait; ayrıca gerekmez.', status: (fob ? 'kontrol' : 'gerekmez') as Step['status'], docs: [], note: fob ? 'Acentadan alıp “Ek belge” olarak yükleyin.' : undefined },
    { no: 6, title: 'Sigorta poliçesi', why: insBuyer ? 'Sigorta bedeli gümrük kıymetine eklenir.' : 'Sigorta satıcıya ait.', status: insBuyer ? st(has('SG')) : 'gerekmez', docs: by('SG') },
    { no: 7, title: 'Menşe şahadetnamesi (Certificate of Origin)', why: needOrigin ? 'İlave gümrük vergisi veya damping menşeye göre uygulandığından istenir.' : 'Menşeye bağlı ek vergi görünmüyor; müşavir isterse ekleyin.', status: needOrigin ? st(has('MS')) : 'kontrol', docs: by('MS') },
    ...(gozItems.length ? [{ no: 9, title: 'Gözetim belgesi', why: `Gözetime tabi modeller: ${gozItems.map(i => i.model).join(', ')}. CIF birim kıymeti eşiğin altındaysa Ticaret Bakanlığından alınır.`, status: 'kontrol' as const, docs: [] }] : []),
  ] as Step[]).map((x, i) => ({ ...x, no: i + 1 }));

  return { needTareks, tareksModels, needOrigin, missingGtip, tse, gumruk, drafts, dateRows, per };
}
export type CustomsPack = Awaited<ReturnType<typeof customsPack>>;
