// Not: Bu dosya Netlify arka plan fonksiyonunda (netlify/functions/ai-job-background) da kullanıldığı için 'server-only' işaretlenmedi; yalnızca sunucuda içe aktarılır.
// Maliyet fizibilitesi için veri: resmî vergi oranları, geçmiş masraf ortalamaları, yükümlülük araştırması, fotoğraftan tanıma.
import { sql } from './db';
import { aiProvider, callClaude, claudeMessages } from './ai';
import { dotted } from './tariff-parse';
import { measuresFor, measureFacts } from './measures';
import { KILAVUZ_RULE, GARANTI_RULE, ETIKET_RULE } from './consumer-rules';

const digits = (c: unknown) => String(c ?? '').replace(/\D/g, '');
export type Rate = { pct: number | null; text: string; list: string; set: string; loaded: string; approx?: string } | null;

/** GTİP için Çin (Diğer Ülkeler) sütunundaki gümrük vergisi ve ilave gümrük vergisi. */
export async function dutyFor(code: string) {
  const d = digits(code);
  const sets = await sql`select id, kind, name, loaded_at from duty_sets where is_active order by kind desc`; // önce rejim, sonra igv
  const out: { gv: Rate; igv: Rate; gvSet: string | null; igvSet: string | null } = { gv: null, igv: null, gvSet: null, igvSet: null };
  const mk = (r: Record<string, unknown>, s: Record<string, unknown>, approx?: string): Rate => ({ pct: r.rate_pct == null ? null : Number(r.rate_pct), text: String(r.rate_text), list: String(r.list_name), set: String(s.name), loaded: new Date(s.loaded_at as string).toISOString(), approx });
  // Tarife cetveli (TGTC) ile vergi tablosu farklı tarihlerde yayımlandığında 12'li kod bölünmüş/yeniden numaralanmış olabilir.
  // O zaman aynı alt pozisyondaki (10, sonra 8 hane) kodlara bakılır; hepsi aynı orandaysa o oran kullanılır.
  let sibs: string[] | null = null; let sibPrefix = '';
  const dotted = (p: string) => p.replace(/^(\d{4})(\d{2})?(\d{2})?(\d{2})?$/, (_m, a, b, c, e) => [a, b, c, e].filter(Boolean).join('.'));
  for (const s of sets) {
    const isRejim = s.kind === 'rejim';
    if (isRejim) out.gvSet = s.name; else out.igvSet = s.name;
    const [r] = await sql`select rate_text, rate_pct, list_name from duty_rates where set_id = ${s.id} and code = ${d}`;
    let rate: Rate = r ? mk(r, s) : null;
    if (!r && isRejim && d.length === 12) {
      for (const len of [10, 8]) {
        const rows = await sql`select code, rate_text, rate_pct, list_name from duty_rates where set_id = ${s.id} and left(code, ${len}) = ${d.slice(0, len)}`;
        if (!rows.length) continue;
        sibs = rows.map(x => x.code as string); sibPrefix = d.slice(0, len);
        const uniq = [...new Set(rows.map(x => String(x.rate_text)))];
        rate = uniq.length === 1
          ? mk(rows[0], s, `Bu GTİP vergi tablosunda eski numarasıyla yer alıyor; ${dotted(sibPrefix)} altındaki ${rows.length} kodun hepsinde oran aynı (%${rows[0].rate_text}).`)
          : { pct: null, text: uniq.join(' / '), list: String(rows[0].list_name), set: s.name, loaded: new Date(s.loaded_at).toISOString(), approx: `Bu GTİP vergi tablosunda yok; ${dotted(sibPrefix)} altındaki kodlarda oranlar farklı (${rows.map(x => `${x.code}: %${x.rate_text}`).join(', ')}). Müşavirle teyit edip yazın.` };
        break;
      }
    }
    if (!r && !isRejim && sibs) {
      // İGV listesinde olmayan kod İGV'siz demektir; ama kod numarası değiştiyse eski kardeş kodlara bakılır
      const rows = await sql`select code, rate_text, rate_pct, list_name from duty_rates where set_id = ${s.id} and code = any(${sibs})`;
      const uniq = [...new Set(rows.map(x => String(x.rate_text)))];
      if (rows.length === sibs.length && uniq.length === 1) rate = mk(rows[0], s, `Eski numaralı ${rows.length} kodun hepsi İGV listesinde (%${rows[0].rate_text}).`);
      else if (rows.length) rate = { pct: null, text: uniq.join(' / '), list: String(rows[0].list_name), set: s.name, loaded: new Date(s.loaded_at).toISOString(), approx: `Eski numaralı kodların bir kısmı İGV listesinde (${rows.map(x => `${x.code}: %${x.rate_text}`).join(', ')}). Müşavirle teyit edip yazın.` };
    }
    if (isRejim) out.gv = rate; else out.igv = rate;
  }
  return out;
}

/** Merkez Bankası günlük USD döviz satış kuru (gün içinde bellekte saklanır). Ulaşılamazsa null. */
let fxCache: { day: string; rate: number; date: string } | null = null;
export async function tcmbUsd(): Promise<{ rate: number; date: string } | null> {
  const day = new Date().toISOString().slice(0, 10);
  if (fxCache?.day === day) return { rate: fxCache.rate, date: fxCache.date };
  try {
    // Next.js'in fetch önbelleği devre dışı; bağlantı veya gövde okuma 5 sn'de bitmezse vazgeçilir
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 5000);
    let x = '';
    try {
      const r = await fetch('https://www.tcmb.gov.tr/kurlar/today.xml', { signal: ac.signal, cache: 'no-store', headers: { 'User-Agent': 'Mozilla/5.0 (MSY Ithalat)' } });
      if (!r.ok) return null;
      x = await r.text();
    } finally { clearTimeout(t); }
    const m = x.match(/CurrencyCode="USD"[\s\S]*?<ForexSelling>([\d.]+)<\/ForexSelling>/); const d = x.match(/Tarih="([\d.]+)"/);
    if (!m) return null;
    fxCache = { day, rate: Number(m[1]), date: d?.[1] ?? day }; return { rate: fxCache.rate, date: fxCache.date };
  } catch { return null; }
}

/** Ürün sistemde kayıtlıysa: son ithalat birim fiyatı, koli içi adet, koli ağırlığı ve ölçüsü. */
export async function productDefaults(model: string) {
  const m = String(model ?? '').trim(); if (!m) return null;
  const [p] = await sql`select model, units_per_carton, unit_weight_kg, carton_kg, carton_dims from products where lower(model) = lower(${m}) or lower(regexp_replace(model, '^MSY[-\s]*', '', 'i')) = lower(regexp_replace(${m}, '^MSY[-\s]*', '', 'i')) limit 1`;
  if (!p) return null;
  const [last] = await sql`select i.unit_price, f.file_no from import_items i join import_files f on f.id = i.file_id where lower(i.model) = lower(${p.model}) order by f.pi_date desc nulls last, f.created_at desc limit 1`;
  const upc = p.units_per_carton ? Number(p.units_per_carton) : null;
  const ckg = p.carton_kg ? Number(p.carton_kg) : upc && p.unit_weight_kg ? Math.round(upc * Number(p.unit_weight_kg) * 10) / 10 : null;
  return { model: p.model as string, price: last ? Number(last.unit_price) : null, priceFrom: last?.file_no ?? null, upc, ckg, ckgEstimated: !p.carton_kg && ckg != null, dims: (p.carton_dims as string) || null };
}

/** Geçmiş ithalat dosyalarındaki gerçekleşen masrafların konteyner başına ortalaması (TL). Aynı konteyner tipi varsa yalnız onlar. */
export async function costDefaults(container: string) {
  const rows = await sql`select f.container_type, c.fx_rate, c.lines from import_costs c join import_files f on f.id = c.file_id where jsonb_array_length(c.lines) > 0`;
  const norm = (x: unknown) => String(x ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const want = norm(container);
  const same = rows.filter(r => norm(r.container_type).includes(want));
  const use = same.length ? same : rows;
  const sum: Record<string, number> = {};
  for (const r of use) {
    const fx = Number(r.fx_rate) || 0;
    for (const l of r.lines as { cat: string; amount: number; cur: string }[]) {
      const tl = l.cur === 'USD' ? (fx ? l.amount * fx : 0) : l.amount;
      sum[l.cat] = (sum[l.cat] ?? 0) + tl;
    }
  }
  const avg: Record<string, number> = {};
  for (const k in sum) avg[k] = Math.round(sum[k] / use.length);
  // Navlun, sigorta ve banka genelde USD girilir: USD ortalaması ayrıca
  const usd: Record<string, number> = {}; const cnt: Record<string, number> = {};
  for (const r of use) for (const l of r.lines as { cat: string; amount: number; cur: string }[]) if (l.cur === 'USD') { usd[l.cat] = (usd[l.cat] ?? 0) + l.amount; cnt[l.cat] = (cnt[l.cat] ?? 0) + 1; }
  const avgUsd: Record<string, number> = {}; for (const k in usd) avgUsd[k] = Math.round(usd[k] / cnt[k]);
  return { avg, avgUsd, files: use.length, sameType: same.length > 0 };
}

/** Resmî listeler her yıl 31 Aralık'ta yenilenir. Sistemdeki liste geçen yıla aitse (veya yıl değişmek üzereyse) uyarı metni verir. */
export async function listYearNote(): Promise<string | null> {
  const rows = await sql`select split_part(id, '/', 2) as n, max(left(id, 4))::int as y from ugd_tebligler where id ~ '^[0-9]{4}/' group by 1`; if (!rows.length) return null;
  const y = Math.max(...rows.map(r => r.y as number)), d = new Date(Date.now() + 3 * 3600e3), now = d.getUTCFullYear(); let eski = rows.filter(r => r.y < now).map(r => Number(r.n)).sort((a, b) => a - b);
  // Yenisi okunmuş ve ne eskisi ne yenisi kayıtlı ürünlerin grubuna (ilk 6 hane) değiyorsa uyarı yazılmaz
  if (eski.length && eski.length < rows.length) {
    const g = (await sql`select distinct left(regexp_replace(gtip, '\\D', '', 'g'), 6) as g from products where gtip is not null`).map(r => r.g as string).filter(x => x.length === 6);
    const deger = (k: string) => g.some(x => x.startsWith(k.slice(0, 6)));
    const okunan = await sql`select split_part(ref, '/', 2)::int as n, data from oto_yukleme where kind = 'ugd' and status = 'onay' and ref like ${now + '/%'}`;
    const atla = new Set<number>();
    for (const o of okunan) { if (!eski.includes(o.n)) continue; const D = o.data as { codes?: { code: string }[]; invalid?: string[] } | null; if (!D?.codes?.length) continue;
      const eskiKod = (await sql`select distinct k.code from ugd_kodlar k where split_part(k.teblig_id, '/', 2)::int = ${o.n}`).map(r => r.code as string);
      if (![...eskiKod, ...D.codes.map(c => c.code), ...(D.invalid ?? []).map(digits)].some(c => c.length >= 4 && deger(c))) atla.add(o.n); }
    eski = eski.filter(n => !atla.has(n));
  }
  if (eski.length) return `TAREKS listelerinden ${eski.length === rows.length ? 'hiçbiri' : `${eski.length} tanesi (tebliğ no: ${eski.join(', ')})`} ${eski.length === rows.length ? 'henüz' : ''} ${now} yılına yenilenmedi. Sistem Resmî Gazete’yi her sabah kontrol edip yenisini kendiliğinden yükler; o zamana kadar bu listelerdeki sonuçları müşavirinize teyit ettirin.`.replace(/\s+/g, ' ');
  if (now === y && d.getUTCMonth() === 11 && d.getUTCDate() >= 15) return `Sistemdeki TAREKS listeleri ${y} yılına ait. Yeni yılın tebliğleri genellikle 31 Aralık’ta yayımlanır ve 1 Ocak ${y + 1}’de başlar. Yayımlanınca sistem kendiliğinden yükleyecek; bu tarihten sonra beyanname verilecek mal için sonucu müşavirinize teyit ettirin.`;
  return null;
}

/** Her tebliğ numarasının bugün yürürlükte olan en yeni sürümü (ör. 1 Ocak'ta 2026/9 yerine 2027/9). */
const AKTIF = () => sql`select distinct on (split_part(id, '/', 2)) * from ugd_tebligler where coalesce(yururluk, make_date(left(id, 4)::int, 1, 1)) <= (now() at time zone 'Europe/Istanbul')::date order by split_part(id, '/', 2), left(id, 4)::int desc`;

/** GTİP'in hangi ürün güvenliği tebliği listelerinde olduğu (kesin, resmî listeden). */
export async function ugdFor(code: string) {
  const d = digits(code);
  let rows = await sql`select k.code, k.ex, k.ek, t.id, t.name, t.birim, t.source_url, t.notes from ugd_kodlar k join (${AKTIF()}) t on t.id = k.teblig_id where ${d} like k.code || '%' order by length(k.code) desc`;
  // Kayıtlı GTİP yeni cetvelde kapanmışsa aynı gruptaki (ilk 6 hane) kodlara bakılır; ürün yanlışlıkla "denetime tabi değil" görünmesin
  if (!rows.length && d.length === 12) { const [a] = await sql`select exists(select 1 from tariff_versions where is_active) as v, exists(select 1 from tariff_lines l join tariff_versions v on v.id = l.version_id where v.is_active and l.code = ${d}) as var`;
    if (a.v && !a.var) rows = (await sql`select distinct on (t.id) k.code, k.ex, k.ek, t.id, t.name, t.birim, t.source_url, t.notes from ugd_kodlar k join (${AKTIF()}) t on t.id = k.teblig_id where left(k.code, 6) = ${d.slice(0, 6)} order by t.id, k.code desc`).map(r => ({ ...r, notes: `Kayıtlı GTİP yürürlükteki cetvelde yok; aynı gruptaki ${dotted(r.code)} koduna göre gösterildi. Yeni GTİP’i girin. ${r.notes ?? ''}` })) as never; }
  const [{ n }] = await sql`select count(*)::int as n from (${AKTIF()}) t`;
  // OCR ile okunamayan kayıtlardan bu GTİP'e yakın olan var mı (ilk 6 hane)? Varsa kesin "gerekmez" denmez.
  const near = await sql`select id, r from (${AKTIF()}) t, unnest(review) r where regexp_replace(r, '\\D', '', 'g') like ${d.slice(0, 6) + '%'}`;
  // Yüklenmeyi bekleyen yeni listede bu kod varsa da kesin "gerekmez" denmez
  const bekleyen = await sql`select distinct on (o.ref) o.ref as id, c->>'code' as r from oto_yukleme o, jsonb_array_elements(coalesce(o.data->'codes', '[]'::jsonb)) c where o.kind = 'ugd' and o.status = 'onay' and ${d} like (c->>'code') || '%' order by o.ref`;
  for (const b of bekleyen) near.push({ id: b.id, r: `${dotted(b.r)} (yeni liste, henüz yüklenmedi)` } as never);
  const seen = new Set<string>(); const hits: { teblig: string; name: string; birim: string | null; ek: string | null; ex: boolean; listed: string; url: string | null; notes: string | null }[] = [];
  for (const r of rows) { const k = r.id + '|' + (r.ek ?? ''); if (seen.has(k)) continue; seen.add(k); hits.push({ teblig: r.id, name: r.name, birim: r.birim, ek: r.ek, ex: r.ex, listed: r.code, url: r.source_url, notes: r.notes }); }
  return { stale: await listYearNote().catch(() => null), loaded: n, hits, near: near.map(x => `${x.id}: ${x.r}`) };
}

// Bu tarihten önceki araştırmalar eski (belirsiz ifadeli) istemle yapıldı; yeniden araştırılır.
const OB_SINCE = new Date('2026-12-17T00:30:00Z');
export type Obligation = { title: string; status: 'zorunlu' | 'kontrol' | 'yok'; detail: string; source: string; url?: string };
export type DocStandard = { code: string; title: string; regulation: string; note?: string };
export type LabelField = { field: string; example: string; where: string; basis: string };
export type LabelReq = { required: boolean; marks: string[]; fields: LabelField[]; notes: string };
export type ObExtra = { standards: DocStandard[]; regulations: string[]; label: LabelReq | null };
function cleanExtra(j: Record<string, unknown> | null): ObExtra {
  const a = (x: unknown) => Array.isArray(x) ? x : [];
  const s = (x: unknown, n: number) => String(x ?? '').slice(0, n);
  const lab = (j?.label ?? null) as Record<string, unknown> | null;
  return {
    standards: a(j?.standards).slice(0, 20).map((x: Record<string, unknown>) => ({ code: s(x.code, 60), title: s(x.title, 200), regulation: s(x.regulation, 120), note: x.note ? s(x.note, 200) : undefined })).filter(x => x.code),
    regulations: a(j?.regulations).slice(0, 12).map(x => s(x, 160)).filter(Boolean),
    label: lab ? { required: lab.required !== false, marks: a(lab.marks).slice(0, 12).map(x => s(x, 30)).filter(Boolean), fields: a(lab.fields).slice(0, 20).map((x: Record<string, unknown>) => ({ field: s(x.field, 80), example: s(x.example, 160), where: s(x.where, 60), basis: s(x.basis, 160) })).filter(x => x.field), notes: s(lab.notes, 600) } : null,
  };
}
/** Metindeki {"items": [...]} JSON'unu bulur: kod blokları, ön yazı ve boşluklu biçimleri tolere eder. */
function findItemsJson(text: string): { items?: Obligation[]; summary?: string; [k: string]: unknown } | null {
  const t = text.replace(/```(?:json)?/gi, '');
  const end = t.lastIndexOf('}'); if (end < 0) return null;
  for (let i = t.lastIndexOf('{', end); i >= 0; i = t.lastIndexOf('{', i - 1)) {
    try { const j = JSON.parse(t.slice(i, end + 1)); if (j && Array.isArray(j.items)) return j; } catch { /* sonraki aday */ }
    if (i === 0) break;
  }
  return null;
}
const OB_SYSTEM = 'Türkiye ithalat mevzuatı araştırma asistanısın. Yalnızca resmî kaynaklara (Resmî Gazete, Ticaret Bakanlığı, TSE, mevzuat.gov.tr, ilgili bakanlıklar) dayan. Emin olmadığın şeyi "kontrol" olarak işaretle, uydurma. Cevabın sonunda yalnızca istenen JSON olsun. Metinler Türkçe ve kısa.';

/** GTİP için ithalatta aranan belge ve denetimler (TAREKS/TSE, CE, ölçüm raporları, damping, gözetim...). Resmî sitelerde web araması yapar; 30 gün saklar. */
export async function obligationsFor(code: string, name: string, specs: string, userId: string, fresh = false) {
  const d = digits(code);
  if (d.length !== 12) throw new Error('Yükümlülük araştırması için 12 haneli GTİP gerekli.');
  if (!fresh) {
    const [c] = await sql`select * from gtip_obligations where code = ${d} and created_at > now() - interval '30 days' and created_at > ${OB_SINCE} and created_at >= date_trunc('year', now()) and extra is not null order by created_at desc limit 1`;
    if (c) return { items: c.items as Obligation[], sources: c.sources as { url: string; title: string }[], summary: c.summary as string, extra: c.extra as ObExtra, at: new Date(c.created_at).toISOString(), cached: true };
  }
  let items: Obligation[]; let sources: { url: string; title: string }[] = []; let summary = ''; let model = 'test-modu'; let extra: ObExtra = { standards: [], regulations: [], label: null };
  if (aiProvider() === 'mock') {
    items = [{ title: 'TAREKS ürün güvenliği denetimi', status: 'zorunlu', detail: 'Test modu örneği.', source: 'ÜGD 2026/32' }];
    summary = 'Test modu.';
    extra = cleanExtra({ regulations: ['2006/42/AT Makine Emniyeti Yönetmeliği'], standards: [{ code: 'EN ISO 11806-1:2022', title: 'Tarım ve orman makineleri — Taşınabilir çalı kesiciler ve çim tırpanları — Güvenlik', regulation: '2006/42/AT' }], label: { required: true, marks: ['CE', 'LWA'], fields: [{ field: 'İthalatçı unvanı ve adresi', example: 'MSY Professional', where: 'ürün üzeri', basis: '7223 s. Kanun md.7' }, { field: 'Model', example: 'TEST-1', where: 'ürün üzeri', basis: '7223 s. Kanun md.6' }], notes: 'Test modu.' } });
  } else {
    const u = await ugdFor(d).catch(() => ({ stale: null as string | null, loaded: 0, hits: [] as Awaited<ReturnType<typeof ugdFor>>['hits'] }));
    const ugdFacts = u.loaded ? (u.hits.length ? 'KESİN BİLGİ (resmî tebliğ eki listelerinden): Bu GTİP şu ürün güvenliği tebliği listelerinde VAR, TAREKS başvurusu ZORUNLU: ' + u.hits.map(h => `ÜGD ${h.teblig} ${h.name}${h.ek ? ' ' + h.ek : ''}${h.ex ? ' (ex: yalnız tanıma uyanlar)' : ''}, denetim birimi: ${h.birim ?? '—'}`).join('; ') : `KESİN BİLGİ (resmî tebliğ eki listelerinden): Bu GTİP, ${u.loaded} adet ürün güvenliği tebliğinin hiçbirinin listesinde YOK; ${u.stale ? 'ancak liste geçen döneme ait olabilir, TAREKS maddesini "kontrol" yaz ve müşavire teyit ettirilmesini belirt' : 'ithalatta TAREKS ürün güvenliği denetimi GEREKMEZ'}.`) : '';
    const ms = await measuresFor(d).catch(() => null);
    const mFacts = ms ? measureFacts(ms) : '';
    const q = `${ugdFacts ? ugdFacts + '\n' : ''}${mFacts ? mFacts + '\n' : ''}${ugdFacts || mFacts ? 'Bu kesin bilgileri tekrar sorgulama; ilgili maddeleri (TAREKS, damping, korunma, gözetim, ölçü aletleri) aynen bu bilgilere göre "zorunlu"/"yok" yaz ve kaynak olarak "Sistemdeki resmî liste: <liste adı>" yaz.\n\n' : ''}${KILAVUZ_RULE}\n\n${GARANTI_RULE}\n\n${ETIKET_RULE}\n\nGTİP: ${dotted(d)}\nÜrün: ${name}\nTeknik özellikler: ${specs || '—'}\nMenşe: Çin Halk Cumhuriyeti\n\nBu ürünü Türkiye'ye ithal ederken güncel (${new Date().getFullYear()}) mevzuata göre gereken belge, izin ve denetimleri araştır:\n- Ürün güvenliği denetimi (hangi ÜGD tebliği, TAREKS, denetim kuruluşu: TSE vb.)\n- CE işareti, uygunluk beyanı ve hangi yönetmelikler (makine, EMC, LVD, gürültü, emisyon vb.)\n- Ölçüm/test raporu gereklilikleri (ör. gürültü ölçümü, egzoz emisyonu)\n- Türkçe kullanım kılavuzu, garanti belgesi, satış sonrası hizmet\n- Çin menşei için damping, gözetim veya ek mali yükümlülük\n- Varsa diğer izin/lisanslar\n- Uygunluk beyanında (Declaration of Conformity) yer alması gereken yönetmelikler ve uyumlaştırılmış standartlar (EN/EN ISO/EN IEC numarası ve kısa Türkçe konusu; ürün CE kapsamında değilse boş liste)\n- Ürün etiketi gereksinimleri: etiket zorunlu mu; ÜRÜNÜN ÜZERİNDE (ürün etiketi/plakası) ve KOLİ (dış ambalaj) ÜZERİNDE bulunması gereken bilgiler AYRI AYRI (where alanı) ve işaretler (CE, AEEE çöp kutusu, LWA gürültü, M metroloji vb.)\nKURALLAR: Her madde için kesin karar ver: "zorunlu" veya "yok". "kontrol" yalnızca resmî kaynakta hiç bilgi bulunamazsa kullanılır ve detail içinde neden belirsiz olduğunu tek cümleyle yaz. "Kontrol edilmeli/doğrulanmalı" gibi ifadeleri kullanma. Gümrük vergisi, ilave gümrük vergisi ve KDV oranlarını YAZMA (sistem bunları resmî tablolardan ayrıca hesaplıyor). Türkçe kılavuz ve garanti belgesi maddelerini yukarıdaki yönetmelik kurallarına göre kesin karara bağla (istisna/listede olup olmadığını belirt). Kaynak alanına "kullanıcı tarafından verilen bilgi" gibi ifadeler YAZMA; gerçek kaynağı yaz (ör. "Garanti Belgesi Yönetmeliği Ek-1, madde 12.1"). Standartlarda yalnız gerçekten var olan, ürüne uygulanan standartları yaz; uydurma. Etiket alanlarında "example" için ürüne uygun örnek değer yaz (ithalatçı için "MSY Professional" kullan; bilinmeyen değerleri "…" bırak). Kısa ve net yaz.\nSonunda yalnızca şu JSON'u ver: {"items":[{"title":string,"status":"zorunlu"|"kontrol"|"yok","detail":string,"source":string,"url":string}],"summary":string,"regulations":[string],"standards":[{"code":string,"title":string,"regulation":string,"note":string}],"label":{"required":boolean,"marks":[string],"fields":[{"field":string,"example":string,"where":"ürün üzeri"|"koli"|"ürün ve koli"|"kılavuz","basis":string}],"notes":string}}`;
    const tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6, allowed_domains: ['resmigazete.gov.tr', 'ticaret.gov.tr', 'tse.org.tr', 'mevzuat.gov.tr', 'sanayi.gov.tr', 'csb.gov.tr', 'tareks.ticaret.gov.tr'] }];
    // Web araması uzun sürerse API "pause_turn" ile durur; konuşmayı sürdürerek tamamlatırız (en fazla 4 tur)
    const msgs: { role: string; content: unknown }[] = [{ role: 'user', content: [{ type: 'text', text: q }] }];
    let searchErr = ''; let r: Awaited<ReturnType<typeof claudeMessages>> | null = null; const allContent: Record<string, unknown>[] = []; let allText = '';
    for (let turn = 0; turn < 4; turn++) {
      try { r = await claudeMessages(msgs, OB_SYSTEM, 12000, { tools, timeoutMs: 170_000, feature: 'yukumluluk' }); }
      catch (e) { searchErr = (e as Error).message.slice(0, 160); break; }
      allContent.push(...r.content); allText += r.text;
      if (r.stop !== 'pause_turn') break;
      msgs.push({ role: 'assistant', content: r.content });
    }
    const diag = searchErr ? `web araması hatası: ${searchErr}` : `durum: ${r?.stop || '?'}, metin: ${allText.length} karakter, blok: ${allContent.length}`;
    r = { text: allText, content: allContent, stop: r?.stop ?? '', model: r?.model ?? '' };
    model = r.model;
    for (const b of r.content) for (const c of ((b.citations as { url?: string; title?: string }[]) ?? [])) if (c.url && !sources.some(s => s.url === c.url)) sources.push({ url: c.url, title: String(c.title ?? c.url).slice(0, 200) });
    let j = searchErr ? null : findItemsJson(r.text);
    if (!j && !searchErr) {
      // Araştırma metnini ikinci, kısa bir çağrıyla JSON'a çevir (web araması yapılmaz)
      console.error('yukumluluk-json', diag, r.text.slice(-400));
      const fix = await callClaude([{ type: 'text', text: `Aşağıdaki araştırma notlarını YALNIZCA şu JSON biçimine çevir, başka hiçbir şey yazma: {"items":[{"title":string,"status":"zorunlu"|"kontrol"|"yok","detail":string,"source":string,"url":string}],"summary":string,"regulations":[string],"standards":[{"code":string,"title":string,"regulation":string,"note":string}],"label":{"required":boolean,"marks":[string],"fields":[{"field":string,"example":string,"where":string,"basis":string}],"notes":string}}\n\nNotlar:\n${(r.text || '(metin yok)').slice(-12000)}\n\nOkunan kaynaklar:\n${r.content.flatMap(b => Array.isArray(b.content) ? (b.content as { title?: string; url?: string }[]).map(x => `- ${x.title ?? ''} ${x.url ?? ''}`) : []).slice(0, 25).join('\n')}` }], OB_SYSTEM, 6000, { feature: 'yukumluluk' });
      j = findItemsJson(fix.text);
    }
    {
      if (!j) {
        // Son çare: web araması olmadan, genel mevzuat bilgisiyle liste üret ve bunu açıkça belirt
        console.error('yukumluluk-yedek', diag);
        const fb = await callClaude([{ type: 'text', text: q }], OB_SYSTEM, 6000, { feature: 'yukumluluk' });
        j = findItemsJson(fb.text); model = fb.model;
        if (!j) throw new Error(`Araştırma sonucu okunamadı (${diag}). “Yeniden araştır” ile tekrar deneyin.`);
        j.summary = `UYARI: Bu sefer resmî sitelerde arama yapılamadı (${diag}); liste yapay zekânın genel mevzuat bilgisine dayanıyor, müşavirinizle mutlaka kontrol edin. ` + (j.summary ?? '');
        sources = [];
      }
    }
    items = (j.items ?? []).slice(0, 15).map(x => ({ title: String(x.title ?? '').slice(0, 160), status: (['zorunlu', 'kontrol', 'yok'].includes(x.status) ? x.status : 'kontrol') as Obligation['status'], detail: String(x.detail ?? '').slice(0, 600), source: String(x.source ?? '').slice(0, 300), url: /^https:\/\/([a-z0-9-]+\.)*(gov\.tr|tse\.org\.tr)\//i.test(String(x.url ?? '')) ? String(x.url) : undefined }));
    summary = String(j.summary ?? '').slice(0, 800);
    extra = cleanExtra(j);
  }
  const [row] = await sql`insert into gtip_obligations ${sql({ code: d, items: sql.json(items as never), sources: sql.json(sources.slice(0, 12) as never), summary, ai_model: model, created_by: userId, extra: sql.json(extra as never) })} returning created_at`;
  return { items, sources: sources.slice(0, 12), summary, extra, at: new Date(row.created_at).toISOString(), cached: false };
}

/** Ürün fotoğrafından ad, marka, model ve teknik özellik önerisi. Fotoğraf saklanmaz. */
export async function recognizeImage(b64: string, mime: string) {
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error('Yalnızca JPG, PNG veya WEBP fotoğraf.');
  if (b64.length > 7_000_000) throw new Error('Fotoğraf çok büyük.');
  if (aiProvider() === 'mock') return { name: 'Benzinli tırpan (test modu)', brand: '', model: '', specs: '52 cc benzinli motor', notes: '' };
  const r = await callClaude([{ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } }, { type: 'text', text: 'Bu fotoğraftaki ürünü gümrük sınıflandırması için tanımla. Etikette yazanları oku (marka, model, güç, voltaj, motor hacmi vb.). Yalnızca JSON: {"name":"Türkçe ürün adı","brand":string,"model":string,"specs":"Türkçe teknik özellikler (güç kaynağı, motor, kullanım amacı, malzeme)","notes":"emin olmadığın noktalar"}' }],
    'Ürün fotoğraflarını gümrük sınıflandırması için tanımlayan asistansın. Görmediğini uydurma. Yalnızca JSON cevap ver.', 800, { feature: 'foto' });
  const t = r.text.replace(/```(?:json)?/gi, ''); const a = t.indexOf('{'), b = t.lastIndexOf('}');
  try { const j = JSON.parse(t.slice(a, b + 1)); return { name: String(j.name ?? ''), brand: String(j.brand ?? ''), model: String(j.model ?? ''), specs: String(j.specs ?? ''), notes: String(j.notes ?? '') }; }
  catch { throw new Error('Fotoğraf tanınamadı. Daha net bir fotoğraf deneyin.'); }
}
