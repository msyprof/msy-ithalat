import 'server-only';
// TSE (TAREKS) başvurusu ve gümrük beyannamesi için gereken belgeler: sırasıyla, dosyada olup olmadıkları ve sistemin hazırlayabildikleri.
import { sql } from './db';
import { ugdFor, dutyFor, listYearNote } from './feasibility';
import { measuresFor } from './measures';
import { ceCoverage } from './doccompare';
import { modelSlots, slotMissing } from './models';
import { groupKey } from './doc-rules';
import { buildDraft, checkDates, dateWindow, normModel, type DateRow } from './declaration';
import { todayIst, num } from './domain';

type AnyRec = Record<string, any>;
export type Step = { no: number; title: string; why: string; status: 'var' | 'eksik' | 'hazirlanir' | 'gerekmez' | 'kontrol'; docs: { id: string; name: string }[]; action?: { label: string; href: string }; note?: string };

export async function customsPack(f: AnyRec, items: AnyRec[], docs: AnyRec[], approvedUb: AnyRec[], prodDirs: Record<string, string[]>, kararlar: string[] = []) {
  const live = docs.filter(d => !d.deleted_at);
  const by = (t: string) => live.filter(d => d.doc_type === t).map(d => ({ id: d.id as string, name: d.original_name as string }));
  const codes = [...new Set(items.map(i => String(i.gtip ?? '').replace(/\D/g, '')).filter(c => c.length >= 8))];
  // GTİP bazında resmî listeler (veritabanı sorguları sırayla: bağlantı havuzu eşzamanlı sorguda takılıyor)
  const per: Record<string, { tareks: string[]; ids: { id: string; ek: string }[]; igv: number; dmp: boolean; goz: AnyRec[] }> = {};
  for (const c of codes) {
    const u = await ugdFor(c).catch(() => null); const d = await dutyFor(c).catch(() => null); const m = await measuresFor(c).catch(() => null);
    per[c] = { tareks: (u?.hits ?? []).map(h => `ÜGD ${h.teblig}${h.ek ? ' ' + h.ek : ''}`), ids: (u?.hits ?? []).map(h => ({ id: h.teblig, ek: h.ek ?? '' })), igv: num(d?.igv?.pct), dmp: !!(m?.damping.length || m?.korunma.length), goz: m?.gozetim ?? [] };
  }
  // Denetimi yapan birim tebliğe göre değişir: makine, CE, standart ve telsiz tebliğleri TSE; pil tebliği (…/15) Ticaret Bakanlığı
  const TSE_IDS = /\/(1|9|32)$/, BAT = /\/15$/;
  const withIds = (re: RegExp) => [...new Set(items.filter(i => per[String(i.gtip ?? '').replace(/\D/g, '')]?.ids.some(x => re.test(x.id))).map(i => String(i.model)))];
  const tseModels = withIds(TSE_IDS), batModels = withIds(BAT);
  const needTareks = tseModels.length > 0, needBat = batModels.length > 0;
  const otherTareks = [...new Set(items.flatMap(i => { const x = per[String(i.gtip ?? '').replace(/\D/g, '')]; return (x?.ids ?? []).filter(y => !TSE_IDS.test(y.id) && !BAT.test(y.id)).map(y => `ÜGD ${y.id} (${i.model})`); }))];
  const preModels = [...new Set(items.filter(i => per[String(i.gtip ?? '').replace(/\D/g, '')]?.ids.some(x => /\/32$/.test(x.id) && /2\/A/.test(x.ek))).map(i => String(i.model)))];
  const stale = await listYearNote();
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
  for (const c of cov) { const it = items.find(i => String(i.model) === c.model)!; const p = products.find(x => String(x.model).toUpperCase() === c.model.toUpperCase()); const k = groupKey(it.description || p?.description, c.model, it.gtip ?? p?.gtip); groups.set(k, [...(groups.get(k) ?? []), it]); }
  // Çöp kutusundaki declaration yalnızca firma bilgisi (unvan, adres, imza yetkilisi) için okunur; imzalı belge sayılmaz
  // Aynı tedarikçinin bütün dosyalarındaki imzalı declaration'lar, kayıtlı taslaklar ve faturalar: adres, imza yetkilisi, yer
  const known = f.supplier_id ? await sql`select d.doc_type as t, d.ai_data as a from documents d join import_files x on x.id = d.file_id where x.supplier_id = ${f.supplier_id} and (d.deleted_at is null or d.doc_type = 'UB') and d.ai_data is not null and d.doc_type in ('UB', 'PI', 'CI') order by (d.deleted_at is null) desc, (d.doc_type = 'UB') desc, d.uploaded_at desc limit 80` : [];
  const savedD = f.supplier_id ? await sql`select g.fields as a from doc_drafts g join import_files x on x.id = g.file_id where x.supplier_id = ${f.supplier_id} order by g.updated_at desc limit 40` : [];
  const bilinen: AnyRec[] = [
    ...savedD.map(r => r.a).filter(a => a?.manufacturer).map(a => ({ manufacturer: a.manufacturer, manufacturer_address: a.address, signatory: a.signName ? a.signName + (a.signTitle ? ` (${a.signTitle})` : '') : null, brand: a.brand, place_of_issue: a.place, tech_file_person: a.techFile })),
    ...known.map(r => r.t === 'UB' ? r.a : { manufacturer: r.a.seller, manufacturer_address: r.a.seller_address }),
  ];
  const importerHint = String(known.find(r => r.t !== 'UB' && r.a.buyer_address && /msy/i.test(String(r.a.buyer)))?.a.buyer_address ?? '');
  const drafts = [...groups.values()].map(g => {
    const ps = g.map(i => products.find(x => String(x.model).toUpperCase() === String(i.model).toUpperCase())).filter(Boolean) as AnyRec[];
    const pd = [...new Set(g.flatMap(i => prodDirs[normModel(i.model)] ?? []).concat(ps.flatMap(p => p.required_directives ?? [])))];
    const ai = g.map(i => obl[String(i.gtip ?? '').replace(/\D/g, '')]).find(Boolean) ?? ps.map(p => obl[String(p.gtip ?? '').replace(/\D/g, '')]).find(Boolean) ?? null;
    const dr = buildDraft(f, g, ps, live, approvedUb, pd, ai, today, bilinen, kararlar, items.map(i => String(i.model)).filter(m => !g.some(i => String(i.model) === m)));
    const optional = cov.filter(c => dr.models.includes(c.model)).every(c => c.opt);
    const unsigned = cov.filter(c => dr.models.includes(c.model) && !c.doc && !c.opt).map(c => c.model);
    return { model: dr.model, unsigned, optional, draft: dr, window: dateWindow(dr.dates) };
  });
  const allDates = drafts[0]?.draft.dates ?? null;
  const dateRows: DateRow[] = allDates ? checkDates(allDates, null, today) : [];

  const has = (t: string) => by(t).length > 0;
  const st = (ok: boolean): Step['status'] => ok ? 'var' : 'eksik';
  const ubAll = drafts.length > 0 && drafts.some(d => !d.optional) && drafts.every(d => !d.unsigned.length);
  const fob = ['FOB', 'EXW'].includes(String(f.incoterm ?? 'FOB'));
  const insBuyer = ['FOB', 'EXW', 'CFR'].includes(String(f.incoterm ?? 'FOB'));
  const href = (x: string) => `/dosyalar/${f.file_no}${x}`;

  const tse: Step[] = needTareks ? ([
    ...(preModels.length ? [{ no: 0, title: 'İthalat Denetim Ön İzni', why: `Ön izne tabi modeller: ${preModels.join(', ')}. Mal yola çıkmadan, çıkış ülkesindeki Ticaret Müşavirliği onaylı belgelerle TAREKS’ten alınır.`, status: 'kontrol' as const, docs: [] }] : []),
    { no: 1, title: 'Ticari fatura (Commercial Invoice)', why: 'TAREKS başvurusuna eklenir; ürün, adet ve değer bilgisi buradan alınır.', status: st(has('CI')), docs: by('CI') },
    { no: 2, title: 'Konşimento (Bill of Lading)', why: 'Malın gemiye yüklendiğini ve varış bilgisini gösterir.', status: st(has('BL')), docs: by('BL') },
    { no: 3, title: 'AB Uygunluk Beyanı (her ürün grubu için, üretici imzalı)', why: 'TSE denetiminde ilk bakılan belge. Tarihi fatura ve konşimentodan sonra olamaz. İngilizce kabul edilir; onaylı Türkçe tercümesi istenebilir, hazır bulundurun.', status: ubAll ? 'var' : 'hazirlanir', docs: by('UB'),
      action: { label: 'Taslakları aç', href: href('/beyan') }, note: ubAll ? undefined : `İmzalı beyanı olmayan model: ${drafts.flatMap(d => d.unsigned).join(', ')}. Sistem taslak hazırlar; üreticiye imzalatıp yükleyin.` },
    { no: 4, title: 'CE sertifikası ve test raporları', why: 'Beyanın dayanağı (EMC, makine, RoHS raporları). Rapor tarihi de konşimentodan sonra olamaz. Akredite laboratuvar raporu tercih edin.', status: st(has('CE') || has('TR')), docs: [...by('CE'), ...by('TR')], note: noCe.length && has('CE') ? `CE belgesi olmayan kalem: ${noCe.join(', ')}` : undefined },
    { no: 5, title: 'Ürün ve koli etiketi fotoğrafları', why: 'CE işareti (en az 5 mm), üretici ve ithalatçı unvanı ile adresi, model, yapım yılı ve seri/parti bilgisi ürün üzerinde görünmeli.', status: st(has('ET')), docs: by('ET'), note: noLabel.length && has('ET') ? `Ürün veya koli etiketi eksik kalem: ${noLabel.join(', ')}` : undefined },
    { no: 6, title: 'Türkçe kullanım kılavuzu ve garanti belgesi (gerekiyorsa)', why: 'Ürün güvenliği denetiminde istenebilir. Gerekip gerekmediği “Gümrük ve GTİP → tabi olduğu belgeler”de ürün bazında yazar.', status: 'kontrol', docs: [] },
  ] as Step[]).map((x, i) => ({ ...x, no: i + 1 })) : [];
  const tr = live.filter(d => d.doc_type === 'TR').map(d => ({ id: d.id as string, name: d.original_name as string, k: String(d.ai_data?.cert_kind ?? '') + ' ' + String(d.original_name) }));
  const sds = tr.filter(d => /msds|sds|un ?38/i.test(d.k)).map(({ id, name }) => ({ id, name }));
  const bat: Step[] = needBat ? [
    { no: 1, title: 'Çevre Uyum İzni (firmanız adına)', why: 'Akü ithal eden firmanın bu izni almış olması gerekir. TAREKS’te “Ön İzin” bölümünden başvurulur. İzniniz yoksa mal gelmeden başvurun.', status: 'kontrol', docs: [] },
    { no: 2, title: 'Taşıma belgesi (konşimento) veya gümrük belgesi', why: 'Başvuruya eklenir.', status: st(has('BL')), docs: by('BL') },
    { no: 3, title: 'Fatura veya proforma fatura', why: 'Başvuruya eklenir.', status: st(has('CI') || has('PI')), docs: has('CI') ? by('CI') : by('PI') },
    { no: 4, title: 'Taşıma güvenliği: MSDS ve UN 38.3 test özeti', why: 'Lityum akü tehlikeli madde kurallarıyla taşınır; armatör ve liman isteyebilir. TAREKS belgesi değildir.', status: sds.length ? 'var' : 'kontrol', docs: sds },
  ] : [];

  // Yalnızca fiili denetime düşerse istenir: ana listede değil, “duruma göre gerekebilecekler”de durur
  const ekstra: Step[] = needBat ? [{ no: 1, title: 'Akredite laboratuvar raporu (zararlı madde oranları)', why: 'Akü tipinin Atık Pil ve Akümülatörlerin Kontrolü Yönetmeliği sınırlarına uyduğunu gösterir. Fiili denetime düşerse 20 iş günü içinde yüklenir; üreticiden önceden isteyin.', status: 'kontrol', docs: [] }] : [];
  const gumruk: Step[] = ([
    { no: 1, title: 'Ticari fatura (asıl, imzalı ve kaşeli)', why: 'Gümrük kıymetinin ve beyannamenin temeli.', status: st(has('CI')), docs: by('CI') },
    { no: 2, title: 'Çeki listesi (Packing List)', why: 'Koli sayısı, brüt/net ağırlık; fatura ile aynı tarih ve numara olmalı.', status: st(has('PL')), docs: by('PL') },
    { no: 3, title: 'Konşimento (asıl veya “telex release”)', why: 'Malın teslim alınması için; ordinonun alınmasında kullanılır.', status: st(has('BL')), docs: by('BL') },
    { no: 4, title: 'Varış ihbarı (acentadan)', why: 'Ordino ve liman işlemleri için.', status: st(has('VI')), docs: by('VI') },
    { no: 5, title: 'Navlun faturası', why: fob ? `Teslim şekli ${f.incoterm ?? 'FOB'}: navlun gümrük kıymetine eklenir, faturası istenir.` : 'Navlun satıcıya ait; ayrıca gerekmez.', status: (fob ? 'kontrol' : 'gerekmez') as Step['status'], docs: [], note: fob ? 'Acentadan alıp “Ek belge” olarak yükleyin.' : undefined },
    { no: 6, title: 'Sigorta poliçesi', why: insBuyer ? 'Sigorta yaptırdıysanız yükleyin; bedeli gümrük kıymetine eklenir. Zorunlu değildir.' : 'Sigorta satıcıya ait.', status: has('SG') ? 'var' : insBuyer ? 'kontrol' : 'gerekmez', docs: by('SG') },
    { no: 7, title: 'Menşe şahadetnamesi (Certificate of Origin)', why: needOrigin ? 'Mal Çin menşeli beyan edilip ilave vergi veya önlem ödeniyorsa genelde aranmaz. Başka menşe beyan edilecekse ya da damping gibi menşe bazlı önlem varsa gerekir; müşavirinize sorun.' : 'Menşeye bağlı ek vergi görünmüyor; müşavir isterse ekleyin.', status: has('MS') ? 'var' : 'kontrol', docs: by('MS') },
    { no: 8, title: 'Ödeme belgeleri (banka transfer dekontları)', why: 'Bedelin tamamı beyanname tescilinden önce ödenmiş olmalı; yoksa ithalat vadeli sayılır ve %6 KKDF çıkar.', status: !has('KD') ? 'eksik' : has('BD') ? 'var' : 'kontrol', docs: [...by('KD'), ...by('BD')] },
    ...(gozItems.length ? [{ no: 9, title: 'Gözetim belgesi', why: `Gözetime tabi modeller: ${gozItems.map(i => i.model).join(', ')}. CIF birim kıymeti eşiğin altındaysa Ticaret Bakanlığından alınır.`, status: 'kontrol' as const, docs: [] }] : []),
    { no: 10, title: 'İthalattan sonra: GEKAP beyanı', why: 'Elektrikli alet, akü ve ambalaj ithal eden firma Geri Kazanım Katılım Payı beyannamesi verir ve öder. Mali müşavirinize ithalat miktarlarını (kg) iletin.', status: 'kontrol' as const, docs: [] },
  ] as Step[]).map((x, i) => ({ ...x, no: i + 1 }));

  return { needTareks, tseModels, needBat, batModels, otherTareks, stale, bat, ekstra, needOrigin, missingGtip, tse, gumruk, drafts, dateRows, per, importerHint, slots };
}
export type CustomsPack = Awaited<ReturnType<typeof customsPack>>;
