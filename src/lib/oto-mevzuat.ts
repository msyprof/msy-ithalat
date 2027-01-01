// Resmî listeleri ve yönetmelikleri kendiliğinden günceller (her sabah radarla birlikte çalışır).
//  - Vergi tabloları ve tarife cetveli: Ticaret Bakanlığı sayfasındaki zip değişince indirilir, yapay zekâsız okunur.
//  - TAREKS (ÜGD) ve gözetim tebliğleri: Resmî Gazete'de çıkınca yapay zekâ GTİP listesini okur; her kod resmî cetvelle ve geçen yılın listesiyle sınanır.
//  - Yönetmelikler: izlenen konularda yeni metin çıkınca numarası ve yürürlük tarihi kaydedilir; metinde aynen geçmeyen bilgi kullanılmaz.
// Güvenlik: sınamayı geçemeyen hiçbir liste kendiliğinden devreye girmez, "onay bekliyor" olur. Eski listeler silinmez. Ürün ve dosya kayıtları değiştirilmez.
import { sql } from './db';
import { aiProvider, claudeMessages, withAi } from './ai';
import { todayIst } from './domain';
import { loadDuty, loadTariff, sha256 } from './liste-yukle';
import { addEvent, fetchText, fetchBuf, htmlText, fetchErrors } from './radar';

type Row = Record<string, any>;
const dg = (s: unknown) => String(s ?? '').replace(/\D/g, '');
const tr = (s: string | null | undefined) => s ? s.split('-').reverse().join('.') : '—';
const addDays = (s: string, d: number) => new Date(Date.parse(s) + d * 864e5).toISOString().slice(0, 10);
const isDate = (s: unknown): s is string => /^\d{4}-\d{2}-\d{2}$/.test(String(s ?? ''));
const low = (s: string) => s.toLocaleLowerCase('tr-TR');
const TB = 'https://ticaret.gov.tr';

// ───────── 1. Vergi tabloları ve tarife cetveli ─────────
const TABLES = [
  { kind: 'rejim' as const, ad: 'Gümrük vergisi (İthalat Rejimi)', page: TB + '/ithalat/ithalat-mevzuati/ithalat-rejimi-karari-igv-karari-ve-ithalat-tebligleri/1-ithalat-rejimi-kararikarar-sayisi3350karar-metni-ve-tablolar-konsolide-edilmis-olup-gunceldir', re: /rejim[^/]*\.(zip|rar)$/i },
  { kind: 'igv' as const, ad: 'İlave gümrük vergisi (İGV)', page: TB + '/ithalat/ithalat-mevzuati/ithalat-rejimi-karari-igv-karari-ve-ithalat-tebligleri/2-ithalatta-ilave-gumruk-vergisi-uygulanmasina-iliskin-karar-karar-sayisi-3351-karar-metni-ve-tablolar-konsolide-edilmis-olup-gunceldir', re: /[iİ]GV[^/]*\.(zip|rar)$/i },
  { kind: 'tgtc' as const, ad: 'Gümrük tarife cetveli (GTİP)', page: TB + '/gumruk-islemleri/mevzuat/cumhurbaskanligi-karari-bkk', re: /TGTC[^/]*\.(zip|rar)$/i },
];
const dec = (u: string) => { const x = u.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&'); try { return decodeURIComponent(x); } catch { return x; } };
export function findZip(html: string, re: RegExp) {
  const out = [...html.matchAll(/<a[^>]+href="([^"]*\/data\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map(m => ({ url: dec(m[1]).split('?')[0], text: htmlText(m[2]) })).filter(x => re.test(x.url.normalize('NFC')));
  const year = (x: { url: string; text: string }) => Math.max(0, ...[...(x.url.split('/').pop() + ' ' + x.text).matchAll(/\b(20\d{2})\b/g)].map(m => Number(m[1])));
  return out.map(x => ({ ...x, year: year(x) })).sort((a, b) => b.year - a.year)[0] ?? null;
}
async function stepTables(log: string[]) {
  const today = todayIst(), out: string[] = [];
  for (const T of TABLES) {
    try {
      const h = await fetchText(T.page, 25_000); if (!h) { out.push(`${T.kind}: sayfa alınamadı (${fetchErrors[T.page] ?? ''})`); continue; }
      const z = findZip(h, T.re); if (!z) { out.push(`${T.kind}: dosya bağlantısı bulunamadı`); continue; }
      if (z.year > Number(today.slice(0, 4))) { // yeni yılın tablosu 1 Ocak'ta yürürlüğe girer
        await addEvent({ fp: `oto:${T.kind}:erken:${z.year}`, cat: 'gumruk', kind: 'bilgi', level: 'orta', title: `${z.year} yılı tablosu yayımlandı: ${T.ad}`, body: `Yeni tablo 1 Ocak ${z.year}’de kendiliğinden yüklenecek. O güne kadar şu anki tablo geçerlidir.`, source_name: 'T.C. Ticaret Bakanlığı', source_url: T.page, source_date: today, verified: true });
        out.push(`${T.kind}: ${z.year} tablosu 1 Ocak’ı bekliyor`); continue;
      }
      const url = z.url.startsWith('http') ? z.url : TB + z.url, buf = await fetchBuf(encodeURI(url), 60_000);
      if (!buf || buf.length > 25 * 1024 * 1024) { out.push(`${T.kind}: dosya indirilemedi`); continue; }
      const sha = sha256(buf);
      const [cur] = T.kind === 'tgtc' ? await sql`select name, file_sha256 as sha from tariff_versions where is_active order by id desc limit 1` : await sql`select name, file_sha256 as sha from duty_sets where kind = ${T.kind} and is_active`;
      if (cur?.sha === sha) { out.push(`${T.kind}: güncel`); continue; }
      const key = `${url}#${sha.slice(0, 16)}`, file = url.split('/').pop()!.replace(/\.(zip|rar)$/i, '');
      const [seen] = await sql`select status, tries from oto_yukleme where kind = ${T.kind} and source_url = ${key}`;
      if (seen && (seen.status !== 'hata' || seen.tries >= 3)) { out.push(`${T.kind}: ${seen.status}`); continue; }
      const name = T.kind === 'igv' ? `İGV ${z.year || ''} (${tr(today)})`.replace('  ', ' ') : file.slice(0, 120);
      const prods = await sql`select model, regexp_replace(gtip, '\\D', '', 'g') as c from products where gtip is not null`;
      const rates = async () => T.kind === 'tgtc' ? new Map<string, string>() : new Map((await sql`select r.code, r.rate_text from duty_rates r join duty_sets s on s.id = r.set_id where s.is_active and s.kind = ${T.kind} and r.code = any(${prods.map(p => p.c as string)})`).map(r => [r.code as string, String(r.rate_text)]));
      const before = await rates(); let sum = '', err = '', kapanan: string[] = [];
      try {
        if (T.kind === 'tgtc') { const r = await loadTariff(buf, name, null, 0.9); sum = `${r.leaf.toLocaleString('tr-TR')} GTİP yüklendi. Kayıtlı ${r.checked} ürün kontrol edildi, ${r.alerts} üründe uyarı var.${r.kapanan.length ? ` GTİP’i kapanan ürünleriniz: ${r.kapanan.join('; ')}. Yeni kodu müşavirinize teyit ettirip ürüne girin.` : ''}${r.yeniden ? ` ${r.yeniden} liste yeni cetvelle yeniden okunacak.` : ''}`; kapanan = r.kapanan; }
        else { const r = await loadDuty(buf, T.kind, name, null, 0.85); sum = `${r.rows.toLocaleString('tr-TR')} oran yüklendi.`; }
      } catch (e) { err = (e as Error).message.slice(0, 300); }
      const after = err ? before : await rates();
      const diff = err || !cur || T.kind === 'tgtc' ? [] : prods.filter(p => (before.get(p.c) ?? (T.kind === 'igv' ? '0' : '')) !== (after.get(p.c) ?? (T.kind === 'igv' ? '0' : ''))).map(p => `${p.model}: %${before.get(p.c) ?? '0'} → %${after.get(p.c) ?? '0'}`);
      await sql`insert into oto_yukleme ${sql({ kind: T.kind, ref: file.slice(0, 120), title: T.ad, source_url: key, published: today, effective: today, status: err ? 'hata' : 'yuklendi', summary: err || sum + (diff.length ? ` Oranı değişen ürünleriniz: ${diff.join('; ')}.` : ''), tries: 1 })}
        on conflict (kind, source_url) do update set status = excluded.status, summary = excluded.summary, tries = oto_yukleme.tries + 1, updated_at = now()`;
      await addEvent({ fp: `oto:${T.kind}:${sha.slice(0, 16)}:${err ? 'hata' : 'ok'}`, cat: 'gumruk', kind: err || diff.length || kapanan.length ? 'risk' : 'bilgi', level: diff.length || kapanan.length ? 'yuksek' : err ? 'orta' : 'dusuk',
        title: err ? `${T.ad}: yeni tablo yüklenemedi` : `${T.ad} güncellendi: ${name}`, body: err ? `${err} Eski tablo kullanılmaya devam ediyor.` : sum + (diff.length ? `\nOranı değişen ürünleriniz: ${diff.join('; ')}.`   : before.size ? '\nKayıtlı ürünlerinizin oranı değişmedi.' : ''),
        action: diff.length ? 'Açık dosyaların maliyet hesabını yeni oranla kontrol edin.' : null, source_name: 'T.C. Ticaret Bakanlığı', source_url: T.page, source_date: today, verified: true });
      out.push(`${T.kind}: ${err ? 'HATA ' + err.slice(0, 80) : 'YENİLENDİ'}`);
    } catch (e) { out.push(`${T.kind}: ${(e as Error).message.slice(0, 120)}`); }
  }
  log.push('Resmî tablolar: ' + out.join(', '));
}

// ───────── 2. Resmî Gazete dizini: tebliğ ve yönetmelikleri bul ─────────
export const UGD_RE = /ürün güvenliği ve denetimi\s*:?\s*\(?\s*(20\d{2})\s*\/\s*(\d{1,2})/;
export const GOZ_RE = /ithalatta gözetim uygulanmasına ilişkin tebliğ[^\d]*(20\d{2})\s*\/\s*(\d{1,3})/;
export const isAutoTitle = (t: string) => { const l = low(t); return !/değişiklik|yürürlükten kaldır/.test(l) && (UGD_RE.test(l) || GOZ_RE.test(l)); };
const KONU: [string, RegExp][] = [['makine', /makin[ae] emniyet/], ['emc', /elektromanyetik uyumluluk/], ['lvd', /belirli gerilim/], ['rohs', /zararlı madde|atık elektrikli ve elektronik/], ['gurultu', /açık alanda kullanılan teçhizat/], ['emisyon', /yol dışı|karayolu dışında kullanılan hareketli makina.*emisyon/], ['pil', /pil ve akümülatör|batarya/], ['garanti', /garanti belgesi/], ['kilavuz', /tanıtma ve kullanma kılavuzu/], ['gekap', /geri kazanım katılım pay/]];
export async function rgLinks(d: string) {
  const [y, m, dd] = d.split('-'), base = `https://www.resmigazete.gov.tr/eskiler/${y}/${m}/`, links = new Map<string, string>(); let any = false;
  for (const suf of ['', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6']) {
    const h = await fetchText(`${base}${y}${m}${dd}${suf}.htm`, 10_000);
    if (!h) { if (suf === '' || suf === 'M1') continue; break; }
    any = true;
    for (const mm of h.matchAll(/<a[^>]+href="([^"]*?(\d{8}(?:M\d)?-\d+(?:-\d+)?\.(?:htm|pdf)))"[^>]*>([\s\S]*?)<\/a>/gi)) if (!/ilan/i.test(mm[1]) && mm[2].startsWith(`${y}${m}${dd}`)) links.set(base + mm[2], htmlText(mm[3]).replace(/\s+/g, ' ').replace(/^[–\-\s]+/, '').trim());
  }
  return { links, any };
}
async function stepFind(log: string[]) {
  const today = todayIst(); let n = 0;
  const [st] = await sql`select value->>'last' as last from radar_sources where key = 'oto_rg'`;
  // Mükerrer sayılar gün içinde, sabah taramasından sonra çıkabilir: son 3 gün her seferinde yeniden okunur
  let from = addDays(st?.last && st.last < today ? st.last : today, -3); if (from < addDays(today, -21)) from = addDays(today, -21);
  const have = new Set((await sql`select distinct split_part(id, '/', 2) as n from ugd_tebligler`).map(r => r.n as string)); let last = st?.last as string | undefined;
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const { links, any } = await rgLinks(d); if (any) last = d;
    for (const [url, title] of links) {
      const t = low(title), chg = /değişiklik|yürürlükten kaldır/.test(t); let kind = '', ref = '';
      const u = t.match(UGD_RE), g = t.match(GOZ_RE);
      // Sistemde listesi tutulan tebliğ numaraları (ve sonradan eklenecek yeni numaralar) izlenir; atık, gıda gibi konular dışarıda kalır
      if (u && !chg && (have.has(u[2]) || Number(u[2]) > 32)) { kind = 'ugd'; ref = `${u[1]}/${Number(u[2])}`; }
      else if (g && !chg) { kind = 'gozetim'; ref = `${g[1]}/${Number(g[2])}`; }
      else if (/yönetmeli/.test(t)) { const k = KONU.find(([, re]) => re.test(t)); if (k) { kind = 'yonetmelik'; ref = k[0]; } }
      if (!kind) continue;
      n += (await sql`insert into oto_yukleme ${sql({ kind, ref, title: title.slice(0, 400), source_url: url, published: d })} on conflict (kind, source_url) do nothing returning id`).length;
    }
  }
  if (last) await sql`insert into radar_sources (key, value, checked_at) values ('oto_rg', ${sql.json({ last })}, now()) on conflict (key) do update set value = excluded.value, checked_at = now()`;
  log.push(`Otomatik liste takibi: ${n} yeni tebliğ/yönetmelik bulundu`);
}

// ───────── 3. Yapay zekâ ile okuma ─────────
const SYS = 'Resmî Gazete metinlerinden veri aktaran titiz bir memursun. Yalnızca sayfada gördüğünü aynen yaz; tahmin etme, tamamlama, uydurma. Yalnızca istenen JSON’u ver.';
const jsonOf = (t: string) => { const x = t.replace(/```(?:json)?/gi, ''); return JSON.parse(x.slice(x.indexOf('{'), x.lastIndexOf('}') + 1)); };
async function split(pdf: Buffer, size: number): Promise<Buffer[]> {
  const { PDFDocument } = await import('pdf-lib'); const src = await PDFDocument.load(pdf, { ignoreEncryption: true }), n = src.getPageCount(), out: Buffer[] = [];
  for (let i = 0; i < n; i += size) { const d = await PDFDocument.create(); for (const p of await d.copyPages(src, Array.from({ length: Math.min(size, n - i) }, (_, k) => i + k))) d.addPage(p); out.push(Buffer.from(await d.save())); }
  return out;
}
async function ask(buf: Buffer, prompt: string, ref: string, max = 12000) {
  const r = await withAi({ ref: `Liste okuma: ${ref}` }, () => claudeMessages([{ role: 'user', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buf.toString('base64') } }, { type: 'text', text: prompt }] }], SYS, max, { feature: 'radar_liste', timeoutMs: 170_000 }));
  if (r.stop === 'max_tokens') throw new Error('Liste tek seferde okunamadı');
  return jsonOf(r.text);
}
async function pool<T, R>(xs: T[], n: number, f: (x: T, i: number) => Promise<R>): Promise<R[]> { const out: R[] = []; let k = 0; await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => { while (k < xs.length) { const i = k++; out[i] = await f(xs[i], i); } })); return out; }
const mock = (pdf: Buffer) => { const m = pdf.toString('latin1').match(/MSY-MOCK-JSON:(\{[\s\S]*?\}):END/); return m ? JSON.parse(Buffer.from(m[1], 'latin1').toString('utf8')) : null; };

export type Read = { codes: { code: string; ek: string; ex: boolean }[]; invalid: string[]; birim: string | null; yururluk: string | null; prev: string | null; prevCount: number; missing: string[]; added: number; kapanan?: string[] };
/** Tebliğ PDF'indeki GTİP listesini okur ve sınar. prevId: karşılaştırılacak geçen yılın tebliği. */
export async function readUgd(pdf: Buffer, ref: string, prevId: string | null): Promise<Read> {
  const P1 = `Bu sayfalar “Ürün Güvenliği ve Denetimi: ${ref}” tebliğinin bir bölümü (taranmış olabilir). Ek listelerdeki tablolarda yazan HER GTİP’i yukarıdan aşağıya sırayla, rakamları tek tek kontrol ederek yaz. Tablo dışındaki (madde metni, dipnot) sayıları yazma. Satır biçimi: "EK ADI|GTİP" ya da kodun başında/tanımında “ex” varsa "EK ADI|GTİP|ex". Ek adını sayfada yazdığı gibi kısalt (EK-1, EK-2/A gibi); bu sayfalarda ek başlığı görünmüyorsa "?" yaz. Okunamayan satırları "okunamayan" listesine koy.
JSON: {"birim":"tebliğde tanımlanan denetim birimi veya null","yururluk":"tebliğin yürürlüğe girdiği tarih YYYY-MM-DD veya null","kodlar":["EK-1|8467.21.10.00.00"],"okunamayan":["..."]}`;
  let parts: Row[], chunks: Buffer[] = [];
  if (aiProvider() === 'mock') { const m = mock(pdf); if (!m) throw new Error('Test verisi yok'); parts = [m]; }
  else { chunks = await split(pdf, 4); parts = await pool(chunks, 4, c => ask(c, P1, ref)); }
  let ek = 'EK-1'; const raw: { code: string; ek: string; ex: boolean }[] = [], invalid: string[] = [];
  for (const p of parts) { for (const l of (p.kodlar ?? []) as string[]) { const [e, g, x] = String(l).split('|'); if (e && e.trim() !== '?') ek = e.trim().toUpperCase().slice(0, 20); raw.push({ code: dg(g), ek, ex: /ex/i.test(x ?? '') }); } for (const o of (p.okunamayan ?? []) as string[]) invalid.push(String(o).slice(0, 80)); }
  // Her kod resmî tarife cetvelinde bulunmalı
  const uniq = [...new Set(raw.map(r => r.code))], valid = new Set<string>();
  const [v] = await sql`select id from tariff_versions where is_active order by id desc limit 1`;
  if (v) { const full = uniq.filter(c => c.length === 12); for (const r of await sql`select code from tariff_lines where version_id = ${v.id} and code = any(${full})`) valid.add(r.code);
    for (const c of uniq.filter(c => c.length >= 4 && c.length < 12 && c.length % 2 === 0)) if ((await sql`select 1 from tariff_lines where version_id = ${v.id} and code like ${c + '%'} limit 1`).length) valid.add(c); }
  const old = prevId ? (await sql`select distinct code from ugd_kodlar where teblig_id = ${prevId}`).map(r => r.code as string) : [];
  for (const c of old) valid.add(c);   // geçen yıl geçerli olan kod, cetvel sürümü farkı yüzünden elenmesin
  for (const c of uniq) if (!valid.has(c)) invalid.push(c);
  let codes = raw.filter(r => valid.has(r.code));
  let missing = old.filter(c => !codes.some(r => r.code === c));
  // Geçen yıl olup bu yıl okunmayan kodlar için ikinci, hedefli okuma
  if (missing.length && chunks.length) {
    const ask2 = `Aşağıdaki GTİP’lerden hangileri bu sayfalardaki ek tablolarda AÇIKÇA yazıyor? Yalnız sayfada gerçekten gördüklerini yaz.\n${missing.slice(0, 400).join(', ')}\nJSON: {"var":["846721100000"]}`;
    const f = new Set((await pool(chunks, 4, c => ask(c, ask2, ref + ' (kontrol)', 6000))).flatMap(x => ((x.var ?? []) as string[]).map(dg)));
    const rows = prevId ? await sql`select code, ek, ex from ugd_kodlar where teblig_id = ${prevId} and code = any(${missing.filter(c => f.has(c))})` : [];
    codes = [...codes, ...rows.map(r => ({ code: r.code as string, ek: String(r.ek ?? ''), ex: !!r.ex }))]; missing = missing.filter(c => !f.has(c));
  }
  // Listede olmayan eski kod, yürürlükteki cetvelde de kapanmışsa okuma eksiği değildir
  const kapanan: string[] = []; if (v && missing.length) for (const c of missing) if (!(await sql`select 1 from tariff_lines where version_id = ${v.id} and code like ${c + '%'} limit 1`).length) kapanan.push(c);
  missing = missing.filter(c => !kapanan.includes(c));
  const seen = new Set<string>(); codes = codes.filter(r => { const k = r.code + '|' + r.ek; if (seen.has(k)) return false; seen.add(k); return true; });
  const oldS = new Set(old), y = parts.map(p => p.yururluk).find(isDate) ?? null;
  return { codes, invalid: [...new Set(invalid)].slice(0, 60), birim: (parts.map(p => p.birim).find(Boolean) as string) ?? null, yururluk: y, prev: prevId, prevCount: old.length, missing, kapanan, added: new Set(codes.map(c => c.code).filter(c => !oldS.has(c))).size };
}
/** Okunan liste kendiliğinden yüklenebilecek kadar güvenilir mi? */
export function trust(r: Read): string | null {
  const n = new Set(r.codes.map(c => c.code)).size;
  if (!n) return 'Listede GTİP okunamadı.';
  if (r.invalid.length > Math.max(3, n * 0.03)) return `${r.invalid.length} satır okunamadı veya tarife cetvelinde yok.`;
  if (r.prevCount && r.missing.length > Math.max(5, r.prevCount * 0.15)) return `Geçen yılki ${r.prevCount} koddan ${r.missing.length} tanesi yeni listede yok; okuma eksik olabilir.`;
  if (!r.prevCount) return 'Geçen yıl karşılığı olmayan yeni bir tebliğ.';
  return null;
}
const covers = (list: { code: string }[], g: string) => list.some(c => g.startsWith(c.code));
async function impactUgd(r: { codes: { code: string }[] }, prevId: string | null) {
  const old = prevId ? await sql`select distinct code from ugd_kodlar where teblig_id = ${prevId}` as unknown as { code: string }[] : [];
  const ps = await sql`select model, regexp_replace(gtip, '\\D', '', 'g') as g from products where gtip is not null`;
  const acik = new Set((await sql`select l.code from tariff_lines l join tariff_versions v on v.id = l.version_id where v.is_active and l.code = any(${ps.map(p => p.g as string)})`).map(x => x.code as string));
  const cik = ps.filter(p => p.g.length >= 8 && !covers(r.codes, p.g) && covers(old, p.g));
  return { yeni: ps.filter(p => p.g.length >= 8 && covers(r.codes, p.g) && !covers(old, p.g)).map(p => p.model as string), cikan: cik.filter(p => acik.has(p.g)).map(p => p.model as string), kapali: cik.filter(p => !acik.has(p.g)).map(p => p.model as string), ilgili: ps.filter(p => p.g.length >= 8 && covers(old, p.g)).map(p => p.model as string), ps };
}

/** Onay bekleyen listenin kayıtlı ürünlere etkisi: kullanıcı karar vermeden önce görür. risk: onaylamak yanlış sonuca yol açabilir. */
export async function etki(x: { kind: string; data: Row | null }): Promise<{ metin: string; risk: boolean; onaylanabilir: boolean; ilgisiz?: boolean } | null> {
  const D = x.data; if (!D) return null;
  if (x.kind === 'ugd') {
    const r = D as unknown as Read, im = await impactUgd({ codes: r.codes ?? [] }, r.prev ?? null), bos = !(r.codes?.length);
    const kotu = [...(r.invalid ?? []), ...(r.missing ?? [])].map(dg).filter(c => c.length >= 6);
    const yakin = im.ps.filter(p => kotu.some(c => c.slice(0, 6) === String(p.g).slice(0, 6))).map(p => p.model as string), dus = [...new Set([...im.cikan, ...im.kapali, ...yakin])];
    if (dus.length) return { risk: true, onaylanabilir: !bos, metin: `Ürünlerinizi etkiliyor: ${dus.join(', ')}. Listede bu ürünlerin kod grubu eksik veya farklı okunmuş. Şimdi onaylarsanız bu ürünler yanlışlıkla “denetime tabi değil” görünebilir. Onaylamayın.` };
    if (im.yeni.length) return { risk: true, onaylanabilir: !bos, metin: `Onaylarsanız denetime tabi olacak ürünleriniz: ${im.yeni.join(', ')}. Önce resmî metne bakın.` };
    return { risk: false, onaylanabilir: !bos, ilgisiz: !bos && !im.ilgili.length, metin: im.ilgili.length ? `Kapsamdaki ürünleriniz (${im.ilgili.join(', ')}) listede yine var; değişiklik yok.` : 'Kayıtlı ürünlerinizi ilgilendirmiyor. Bir şey yapmanız gerekmez.' };
  }
  if (x.kind === 'gozetim') {
    const l = (D.satirlar ?? []) as { kod: string }[]; if (!l.length) return { risk: true, onaylanabilir: false, metin: 'Kod okunamadığı için ürünlerinize etkisi bilinmiyor. Resmî metne bakın veya müşavirinize sorun.' };
    const ps = (await sql`select model, regexp_replace(gtip, '\\D', '', 'g') as g from products where gtip is not null`).filter(p => l.some(k => String(p.g).startsWith(k.kod))).map(p => p.model as string);
    return { risk: ps.length > 0, onaylanabilir: true, ilgisiz: !ps.length, metin: ps.length ? `Gözetime girecek ürünleriniz: ${ps.join(', ')}. Müşavirinize sorun.` : 'Kayıtlı ürünlerinizi ilgilendirmiyor.' };
  }
  return null;
}

/** Kullanıcının gerçekten karar vermesi gereken listeler. Ürünlerini ilgilendirmeyenler uyarı sayılmaz; ürün eklenirse yeniden sayılır. */
export async function onayGereken(): Promise<number> {
  let n = 0; for (const r of await sql`select kind, data from oto_yukleme where status = 'onay'`) if (!(await etki(r as never).catch(() => null))?.ilgisiz) n++;
  return n;
}

// ───────── 4. Uygulama ─────────
export async function applyRow(id: number): Promise<string> {
  const [x] = await sql`select *, published::text, effective::text from oto_yukleme where id = ${id}`; if (!x) throw new Error('Kayıt bulunamadı.');
  const D = x.data as Row;
  if (x.kind === 'ugd') {
    const r = D as unknown as Read & { ad: string }, codes = r.codes; if (!codes?.length) throw new Error('Kayıtta okunmuş liste yok.');
    await sql.begin(async t => {
      await t`insert into ugd_tebligler ${t({ id: x.ref, name: r.ad, birim: r.birim, source_url: x.source_url, yayim: x.published, yururluk: x.effective, notes: `RG ${tr(x.published)}; sistem tarafından otomatik okundu`, review: r.invalid ?? [] })}
        on conflict (id) do update set name = excluded.name, birim = excluded.birim, source_url = excluded.source_url, yayim = excluded.yayim, yururluk = excluded.yururluk, notes = excluded.notes, review = excluded.review, loaded_at = now()`;
      await t`delete from ugd_kodlar where teblig_id = ${x.ref}`;
      const rows = codes.map(c => ({ teblig_id: x.ref as string, code: c.code, ex: c.ex, ek: c.ek }));
      for (let i = 0; i < rows.length; i += 1000) await t`insert into ugd_kodlar ${t(rows.slice(i, i + 1000))} on conflict do nothing`;
      await t`update oto_yukleme set status = 'yuklendi', updated_at = now() where id = ${id}`;
    });
    const im = await impactUgd(r, r.prev), n = new Set(codes.map(c => c.code)).size, hit = im.yeni.length + im.cikan.length + im.kapali.length > 0;
    // Liste yeniden okununca ürünlere etkisi değişmişse yeniden bildirilir
    await addEvent({ fp: `oto:ugd:${x.ref}${hit ? ':' + [...im.yeni, '-', ...im.cikan, '-', ...im.kapali].join(',').slice(0, 300) : ''}`, cat: 'gumruk', kind: hit ? 'risk' : 'bilgi', level: hit ? 'yuksek' : 'dusuk', title: `TAREKS listesi yenilendi: ÜGD ${x.ref}`,
      body: `${r.ad}: ${n} GTİP yüklendi (${r.added} yeni, ${r.missing.length} çıkan). ${tr(x.effective)} tarihinden itibaren kullanılır.${im.yeni.length ? `\nArtık denetime tabi ürünleriniz: ${im.yeni.join(', ')}.` : ''}${im.cikan.length ? `\nBu listeden çıkan ürünleriniz: ${im.cikan.join(', ')}. Müşavirinize teyit ettirin.` : ''}${im.kapali.length ? `\nGTİP’i kapanan ürünleriniz: ${im.kapali.join(', ')}. Denetim büyük ihtimalle yeni kodla sürüyor; yeni kodu girin.` : ''}${hit ? '' : '\nKayıtlı ürünleriniz için değişiklik yok.'}`,
      source_name: `Resmî Gazete, ${tr(x.published)}`, source_url: x.source_url, source_date: x.published, verified: true, by_ai: true, effective: x.effective });
    return `ÜGD ${x.ref} yüklendi.`;
  }
  if (x.kind === 'gozetim') {
    const list = (D.satirlar ?? []) as { kod: string; kiymet: string | null; birim: string | null }[]; if (!list.length) throw new Error('Kayıtta okunmuş liste yok.');
    await sql.begin(async t => {
      const olds = [x.ref as string, ...((D.kaldirilan ?? []) as string[])];
      const eski = await t`select m.ref, m.name, m.rate, m.unit, array_agg(c.code) as codes from trade_measures m join trade_measure_codes c on c.measure_id = m.id where m.kind = 'gozetim' and m.ref = any(${olds}) group by m.id`;
      await t`delete from trade_measures where kind = 'gozetim' and ref = any(${olds})`;
      for (const k of [...new Set(list.map(l => `${l.kiymet}|${l.birim}`))]) {
        const g = list.filter(l => `${l.kiymet}|${l.birim}` === k);
        const [m] = await t`insert into trade_measures ${t({ kind: 'gozetim', ref: x.ref, name: String(D.urun ?? x.title).slice(0, 300), country: 'Tüm Ülkeler', rate: g[0].kiymet, unit: g[0].birim, note: 'Gözetim: birim kıymeti eşiğin altındaysa gözetim belgesi aranır', source_name: `Ticaret Bakanlığı · İthalatta Gözetim Uygulanmasına İlişkin Tebliğ ${x.ref} (RG ${tr(x.published)})`, source_url: x.source_url })} returning id`;
        for (const c of new Set(g.map(l => l.kod))) await t`insert into trade_measure_codes ${t({ measure_id: m.id, code: c })} on conflict do nothing`;
      }
      await t`update oto_yukleme set status = 'yuklendi', data = ${t.json({ ...D, eski } as never)}, updated_at = now() where id = ${id}`;
    });
    const ps = (await sql`select model, regexp_replace(gtip, '\\D', '', 'g') as g from products where gtip is not null`).filter(p => list.some(l => p.g.startsWith(l.kod))).map(p => p.model as string);
    if (ps.length) await addEvent({ fp: `oto:goz:${x.ref}`, cat: 'gumruk', kind: 'risk', level: 'yuksek', title: `Gözetim tebliği ${x.ref} ürünlerinizi kapsıyor`, body: `${D.urun ?? x.title}: ${ps.join(', ')}. CIF birim kıymet eşiği: ${[...new Set(list.map(l => `${l.kiymet ?? '—'} USD/${l.birim ?? '?'}`))].join(', ')}.`, action: 'Birim kıymetiniz eşiğin altındaysa gözetim belgesi gerekir; müşavirinize sorun.', source_name: `Resmî Gazete, ${tr(x.published)}`, source_url: x.source_url, source_date: x.published, verified: true, by_ai: true, effective: x.effective });
    return `Gözetim ${x.ref} yüklendi.`;
  }
  if (x.kind === 'yonetmelik') {
    await sql.begin(async t => {
      if (D.tur === 'yeni') {
        await t`update mevzuat set ends = ${addDays(x.effective, -1)} where konu = ${x.ref} and ends is null and (effective is null or effective < ${x.effective})`;
        await t`insert into mevzuat ${t({ konu: x.ref, no: D.no ?? null, name: String(D.ad ?? x.title).slice(0, 300), rg: `RG ${tr(x.published)}`, effective: x.effective, source_url: x.source_url, note: String(D.ozet ?? '').slice(0, 800), by_ai: true })} on conflict do nothing`;
      } else await t`update mevzuat set note = ${`${tr(x.published)} değişikliği: ${String(D.ozet ?? '').slice(0, 600)}`}, source_url = ${x.source_url} where konu = ${x.ref} and (ends is null or ends >= current_date)`;
      await t`update oto_yukleme set status = 'yuklendi', updated_at = now() where id = ${id}`;
    });
    return 'Yönetmelik kaydedildi.';
  }
  throw new Error('Bu kayıt uygulanamaz.');
}

async function processRow(x: Row): Promise<string> {
  const fail = async (m: string) => { await sql`update oto_yukleme set status = ${x.tries >= 2 ? 'hata' : 'bekliyor'}, tries = tries + ${/bütçesi doldu/.test(m) ? 0 : 1}, summary = ${m.slice(0, 400)}, updated_at = now() where id = ${x.id}`; return `${x.kind} ${x.ref}: ${m.slice(0, 100)}`; };
  try {
    const pdf = /\.pdf$/i.test(x.source_url) ? await fetchBuf(x.source_url, 60_000) : null, html = pdf ? null : await fetchText(x.source_url, 20_000);
    if (!pdf && !html) return fail('Resmî Gazete metni indirilemedi.');
    if (aiProvider() === 'yok') return fail('Yapay zekâ anahtarı tanımlı değil.');
    const body = html ? htmlText(html) : ''; let D: Row, why: string | null = null, eff: string | null = null, sum = '';
    const read = async (prompt: string) => { if (aiProvider() === 'mock') return mock(pdf ?? Buffer.from(html!, 'utf8')); if (pdf) return ask(pdf, prompt, x.ref, 6000);
      const r = await withAi({ ref: `Mevzuat okuma: ${x.ref}` }, () => claudeMessages([{ role: 'user', content: prompt + '\n\nMETİN:\n' + (body.length > 90_000 ? body.slice(0, 45_000) + '\n…\n' + body.slice(-45_000) : body) }], SYS, 6000, { feature: 'radar_liste', timeoutMs: 120_000 })); return jsonOf(r.text); };
    if (x.kind === 'ugd') {
      const num = x.ref.split('/')[1]; const [p] = await sql`select id from ugd_tebligler where split_part(id, '/', 2) = ${num} and id <> ${x.ref} order by id desc limit 1`;
      let buf = pdf; if (!buf) { const { PDFDocument, StandardFonts } = await import('pdf-lib'); const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Courier); const L = body.replace(/[^\x20-\x7e\n]/g, c => ({ İ: 'I', ı: 'i', ğ: 'g', Ğ: 'G', ş: 's', Ş: 'S' } as Row)[c] ?? '?').split('\n'); for (let i = 0; i < L.length; i += 60) { const pg = d.addPage([595, 842]); L.slice(i, i + 60).forEach((l, k) => pg.drawText(l.slice(0, 95), { x: 20, y: 815 - k * 13, size: 9, font: f })); } buf = Buffer.from(await d.save()); }
      const r = await readUgd(buf, x.ref, p?.id ?? null);
      D = { ...r, ad: x.title.replace(/\s*\(Ürün Güvenliği.*$/i, '') }; why = trust(r); eff = r.yururluk && r.yururluk >= x.published ? r.yururluk : `${x.ref.slice(0, 4)}-01-01`;
      sum = `${new Set(r.codes.map(c => c.code)).size} GTİP okundu${r.prevCount ? `; geçen yıl ${r.prevCount}, yeni ${r.added}, çıkan ${r.missing.length}` : ''}.`;
    } else if (x.kind === 'gozetim') {
      const j = await read(`Bu, “İthalatta Gözetim Uygulanmasına İlişkin Tebliğ ${x.ref}”. Tablodaki HER GTİP satırını yaz. JSON: {"urun":"eşyanın kısa tanımı","satirlar":[{"kod":"8467.21.10.00.00","kiymet":"tabloda yazan birim gümrük kıymeti (ABD Doları), yalnız sayı","birim":"kg|ton|adet|m2..."}],"kaldirilan":["bu tebliğle yürürlükten kaldırılan gözetim tebliğlerinin numarası, ör. 2026/3"],"yururluk":"YYYY-MM-DD veya null"}`);
      const [v] = await sql`select id from tariff_versions where is_active order by id desc limit 1`; const rows: Row[] = [], bad: string[] = [];
      for (const s of (j?.satirlar ?? []) as Row[]) { const c = dg(s.kod); const ok = c.length >= 4 && c.length <= 12 && (!v || (await sql`select 1 from tariff_lines where version_id = ${v.id} and code like ${c + '%'} limit 1`).length > 0); if (ok) rows.push({ kod: c, kiymet: s.kiymet == null ? null : String(s.kiymet).slice(0, 30), birim: s.birim == null ? null : String(s.birim).slice(0, 20) }); else bad.push(String(s.kod)); }
      const kal = ((j?.kaldirilan ?? []) as string[]).map(k => String(k).match(/20\d{2}\/\d{1,3}/)?.[0]).filter(Boolean).map(k => `${k!.split('/')[0]}/${Number(k!.split('/')[1])}`);
      D = { urun: j?.urun ?? null, satirlar: rows, kaldirilan: kal, okunamayan: bad }; eff = isDate(j?.yururluk) ? j.yururluk : x.published;
      why = !rows.length ? 'Tabloda GTİP okunamadı.' : bad.length ? `${bad.length} kod tarife cetvelinde bulunamadı: ${bad.slice(0, 5).join(', ')}` : rows.some(r => !r.kiymet) ? 'Birim kıymet okunamadı.' : null; sum = `${rows.length} GTİP okundu${kal.length ? `; yerine geçtiği tebliğ: ${kal.join(', ')}` : ''}.`;
    } else {
      const j = await read(`Resmî Gazete ${tr(x.published)} — “${x.title}”. JSON: {"tur":"yeni" (tamamı yeni yönetmelik) | "degisiklik","ad":"yönetmeliğin tam adı (parantez içi numarayla)","no":"dayandığı AB mevzuatının numarası, yalnız sayı biçimi (ör. 2023/1230) veya null","yururluk":"ürünlere ilişkin asıl hükümlerin yürürlüğe girdiği tarih YYYY-MM-DD","yururluk_metni":"yürürlük tarihinin metinde geçtiği cümle, aynen","ozet":"El aleti ithalatçısını ilgilendiren değişiklik, 2-3 sade Türkçe cümle"}`);
      D = j ?? {}; eff = isDate(D.yururluk) ? D.yururluk : null; const [yy, mm, dd] = (eff ?? '--').split('-');
      const plain = body.replace(/\s+/g, ' '), dateIn = !!eff && (eff === x.published ? /yayımı? tarihinde/i.test(plain) : new RegExp(`\\b0?${Number(dd)}[/.]0?${Number(mm)}[/.]${yy}`).test(plain)), noIn = !D.no || plain.includes(String(D.no));
      why = !eff ? 'Yürürlük tarihi okunamadı.' : aiProvider() !== 'mock' && !dateIn ? 'Yürürlük tarihi metinde doğrulanamadı.' : !noIn ? 'Mevzuat numarası metinde doğrulanamadı.' : null; sum = String(D.ozet ?? '').slice(0, 600);
      await addEvent({ fp: `oto:yon:${x.source_url}`, cat: 'gumruk', kind: 'risk', level: 'yuksek', title: `Takip ettiğimiz yönetmelik ${D.tur === 'yeni' ? 'yenilendi' : 'değişti'}: ${String(D.ad ?? x.title).slice(0, 160)}`, body: `${sum}${eff ? `\nYürürlük: ${tr(eff)}.` : ''}`, action: 'Üreticinizin declaration belgesini buna göre isteyin; ayrıntıyı müşavirinize sorun.', source_name: `Resmî Gazete, ${tr(x.published)}`, source_url: x.source_url, source_date: x.published, verified: true, by_ai: true, effective: eff });
    }
    await sql`update oto_yukleme set data = ${sql.json(D as never)}, effective = ${eff}, summary = ${(why ? `${why} ` : '') + sum}, status = ${why ? 'onay' : 'hazir'}, updated_at = now() where id = ${x.id}`;
    if (why) { const et = await etki({ kind: x.kind, data: D }); if (et?.ilgisiz) return `${x.kind} ${x.ref}: okundu, ürünleri ilgilendirmiyor`; await addEvent({ fp: `oto:onay:${x.source_url}`, cat: 'gumruk', kind: 'risk', level: et?.risk ? 'yuksek' : 'orta', title: `Onayınızı bekleyen resmî liste: ${x.title.slice(0, 160)}`, body: `${why} ${sum} Siz onaylayana kadar eski liste kullanılır.${et ? `\n${et.metin}` : ''}`, action: 'Gümrük ve GTİP sayfasındaki “Otomatik güncellenen listeler” bölümünden bakın.', source_name: `Resmî Gazete, ${tr(x.published)}`, source_url: x.source_url, source_date: x.published, verified: true, by_ai: true }); return `${x.kind} ${x.ref}: onay bekliyor`; }
    return `${x.kind} ${x.ref}: okundu`;
  } catch (e) { return fail((e as Error).message); }
}

/** Otomatik güncelleme. Süre dolarsa kalanlar sonraki çalışmaya kalır; dönüş: bekleyen iş sayısı. */
export async function runOto(log: string[], deadline: number, find = true): Promise<number> {
  if (find) { await stepTables(log); await stepFind(log); }
  await sql`delete from oto_yukleme where kind = 'deneme' and status in ('bekliyor', 'hata') and created_at < now() - interval '20 minutes'`;   // yarım kalan denemeler
  for (const r of await sql`select kind, data, source_url from oto_yukleme where status = 'onay'`) if ((await etki(r as never).catch(() => null))?.ilgisiz) await sql`update radar_events set seen_at = now() where fp = ${'oto:onay:' + r.source_url} and seen_at is null`;
  const done: string[] = [];
  while (Date.now() < deadline) {
    const batch = await sql`select *, published::text, effective::text from oto_yukleme where status = 'bekliyor' and kind <> 'deneme' and tries < 3 and (tries = 0 or updated_at < now() - interval '2 hours') order by case kind when 'yonetmelik' then 0 when 'ugd' then 1 else 2 end, (ref like '%/32') desc, id limit 3`;
    if (!batch.length) break;
    // Kayıtlar sırayla işlenir: veritabanı bağlantısı eşzamanlı sorgu kaldırmıyor; hız, tebliğ içindeki sayfaların paralel okunmasından gelir
    for (const b of batch) { if (Date.now() >= deadline) break; done.push(await processRow(b)); }
    if (done.some(d => /bütçesi doldu/.test(d))) break;
  }
  // TAREKS listeleri hemen yüklenir (yürürlük tarihini sorgu gözetir); gözetim ve yönetmelik kayıtları kendi gününde/hemen uygulanır
  const today = todayIst();
  for (const r of await sql`select id, kind, ref from oto_yukleme where status = 'hazir' and (kind <> 'gozetim' or effective <= ${today})`) { try { done.push(await applyRow(r.id)); } catch (e) { await sql`update oto_yukleme set status = 'hata', summary = ${(e as Error).message.slice(0, 300)} where id = ${r.id}`; } }
  const [{ n }] = await sql`select count(*)::int as n from oto_yukleme where status = 'bekliyor' and kind <> 'deneme' and tries = 0`;
  if (done.length) log.push(`Otomatik yükleme: ${done.join('; ').slice(0, 1500)}${n ? `; ${n} kayıt sırada` : ''}`);
  return n;
}

/** Deneme: sistemde zaten yüklü bir tebliği yeniden okur ve kayıtlı listeyle karşılaştırır. Hiçbir listeyi değiştirmez. */
export async function trial(id: string) {
  const [t] = await sql`select id, name, source_url from ugd_tebligler where id = ${id}`; if (!t) return;
  const url = `deneme:${id}:${Date.now()}`, put = async (status: string, summary: string) => { for (let k = 0; ; k++) try { await sql`insert into oto_yukleme ${sql({ kind: 'deneme', ref: id, title: t.name, source_url: url, published: todayIst(), status, summary })} on conflict (kind, source_url) do update set status = excluded.status, summary = excluded.summary, updated_at = now()`; return; } catch (e) { if (k >= 2) throw e; await new Promise(r => setTimeout(r, 1500)); } };
  try {
    await put('bekliyor', 'Resmî Gazete dosyası indiriliyor.');
    const pdf = await fetchBuf(t.source_url, 60_000); if (!pdf) { await put('hata', `Resmî Gazete dosyası indirilemedi (${fetchErrors[t.source_url] ?? ''}).`); return; }
    await put('bekliyor', `Dosya indi (${Math.round(pdf.length / 1024)} KB), yapay zekâ okuyor.`);
    const old = new Set((await sql`select distinct code from ugd_kodlar where teblig_id = ${id}`).map(r => r.code as string));
    const r = await readUgd(pdf, id, null), got = new Set(r.codes.map(c => c.code)), same = [...old].filter(c => got.has(c)).length;
    await put('yuklendi', `Deneme: ${old.size} kodun ${same} tanesi ilk okumada aynen okundu. Eksik: ${[...old].filter(c => !got.has(c)).slice(0, 12).join(', ') || 'yok'}. Fazla: ${[...got].filter(c => !old.has(c)).slice(0, 12).join(', ') || 'yok'}. Cetvelde olmayan: ${r.invalid.length}.`);
  } catch (e) { await put('hata', (e as Error).message.slice(0, 300)); }
}
