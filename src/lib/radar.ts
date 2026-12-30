// MSY Ekonomik Radar: her sabah resmî kaynakları okur, dünkü haliyle karşılaştırır, yalnızca değişiklik varsa
// yapay zekâya yorumlatır ve açık ithalat dosyalarına etkisini programın kendisi hesaplar.
// Not: Netlify arka plan fonksiyonunda da kullanılır ('server-only' yok). İthalat dosyalarına, ürünlere ve maliyetlere YAZMAZ.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { sql } from './db';
import { aiProvider, aiBudget, claudeMessages, withAi } from './ai';
import { landedCost, costInput, num, todayIst, STATUS } from './domain';

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8' };
export const fetchErrors: Record<string, string> = {};
const secret = () => process.env.AUTH_SECRET || 'yerel';
export const signRadar = (day: string) => createHmac('sha256', secret()).update('radar:' + day).digest('hex');
export const verifyRadar = (day: string, sig: string) => { const a = Buffer.from(signRadar(day)), b = Buffer.from(String(sig ?? '')); return a.length === b.length && timingSafeEqual(a, b); };
const sha = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 20);
const r2 = (n: number) => Math.round(n * 100) / 100;
const fmtTL = (n: number) => Math.round(n).toLocaleString('tr-TR') + ' ₺';
const fmtD = (n: number) => Math.round(n).toLocaleString('tr-TR') + ' $';
const pct = (n: number) => (n >= 0 ? '+' : '') + (n * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + '%';
const trDate = (s: string) => s.split('-').reverse().join('.');
const addDays = (s: string, d: number) => new Date(Date.parse(s) + d * 864e5).toISOString().slice(0, 10);
const digits = (s: string | null | undefined) => String(s ?? '').replace(/\D/g, '');

/** Çin resmî tatilleri: Devlet Konseyi Genel Ofisi bildirimi, 国办发明电〔2026〕10号 (05.11.2026). */
export const CHINA_HOLIDAYS = [
  { name: 'Yeni Yıl', start: '2027-01-01', end: '2027-01-03', long: false },
  { name: 'Bahar Bayramı (Çin Yeni Yılı)', start: '2027-02-05', end: '2027-02-13', long: true, note: 'Fabrikalar genellikle tatilden 1-2 hafta önce yavaşlar; işçilerin dönüşü tatilden sonra 2-3 hafta sürebilir. Telafi iş günleri: 31 Ocak ve 14 Şubat.' },
  { name: 'Qingming (Mezar Temizleme Günü)', start: '2027-04-03', end: '2027-04-05', long: false },
  { name: 'İşçi Bayramı', start: '2027-05-01', end: '2027-05-05', long: true, note: 'Telafi iş günü: 8 Mayıs.' },
  { name: 'Ejderha Teknesi Festivali', start: '2027-06-09', end: '2027-06-09', long: false },
  { name: 'Ay Festivali', start: '2027-09-15', end: '2027-09-15', long: false },
  { name: 'Ulusal Gün (Altın Hafta)', start: '2027-10-01', end: '2027-10-07', long: true, note: 'Telafi iş günleri: 26 Eylül ve 9 Ekim. Tatil öncesi limanlarda yoğunluk olur.' },
];
export const CHINA_HOLIDAY_SRC = { name: 'Çin Devlet Konseyi, 2027 tatil bildirimi (05.11.2026)', url: 'https://www.news.cn/politics/20261105/f90cd6ad4df94ab4833b141e52ccfc13/c.html' };

type Ev = {
  fp: string; cat: 'doviz' | 'ekonomi' | 'cin' | 'gumruk' | 'navlun' | 'lojistik'; kind: 'risk' | 'firsat' | 'bilgi'; level: 'yuksek' | 'orta' | 'dusuk';
  title: string; body: string; action?: string | null; impact?: Record<string, unknown>;
  source_name?: string | null; source_url?: string | null; source_date?: string | null; verified?: boolean; by_ai?: boolean; effective?: string | null;
};
/** Uyarıyı kaydeder; aynı parmak izi daha önce kaydedildiyse hiçbir şey yapmaz. Yeni kayıt olduysa true döner. */
export async function addEvent(e: Ev) {
  const row = {
    fp: e.fp.slice(0, 200), cat: e.cat, kind: e.kind, level: e.level, title: e.title.slice(0, 300), body: e.body.slice(0, 3000), action: e.action?.slice(0, 600) ?? null,
    impact: sql.json((e.impact ?? {}) as never), source_name: e.source_name?.slice(0, 200) ?? null, source_url: e.source_url?.slice(0, 600) ?? null,
    source_date: e.source_date ?? null, verified: !!e.verified, by_ai: !!e.by_ai, effective: e.effective ?? null,
  };
  const r = await sql`insert into radar_events ${sql(row)} on conflict (fp) do nothing returning id`;
  return r.length > 0;
}

export async function fetchText(url: string, ms = 12_000): Promise<string | null> {
  // Yalnız yerel testte: internet yerine hazır örnek dosyalardan okur (canlıda MAIL_DEV tanımlı değildir)
  if (process.env.RADAR_TEST_DIR && process.env.MAIL_DEV === '1') {
    const { readFileSync, existsSync } = await import('node:fs');
    const map = JSON.parse(readFileSync(process.env.RADAR_TEST_DIR + '/map.json', 'utf8')) as Record<string, string>;
    const f = map[url]; if (!f || !existsSync(process.env.RADAR_TEST_DIR + '/' + f)) { fetchErrors[url] = map['hata:' + url] ?? 'HTTP 404'; return null; }
    return new TextDecoder(f.endsWith('.1254') ? 'windows-1254' : 'utf-8').decode(readFileSync(process.env.RADAR_TEST_DIR + '/' + f));
  }
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, cache: 'no-store', headers: UA });
    if (!r.ok) { fetchErrors[url] = `HTTP ${r.status}`; return null; }
    const buf = Buffer.from(await r.arrayBuffer());
    const head = buf.subarray(0, 2000).toString('latin1');
    const cs = (r.headers.get('content-type') ?? '').match(/charset=([\w-]+)/i)?.[1] ?? head.match(/charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8';
    try { return new TextDecoder(cs.toLowerCase()).decode(buf); } catch { return buf.toString('utf8'); }
  } catch (e) { fetchErrors[url] = (e as Error).name === 'AbortError' ? `zaman aşımı (${ms / 1000} sn)` : String((e as Error).cause ?? (e as Error).message).slice(0, 80); return null; } finally { clearTimeout(t); }
}
/** İkili dosya (PDF, zip) indirir. */
export async function fetchBuf(url: string, ms = 60_000): Promise<Buffer | null> {
  if (process.env.RADAR_TEST_DIR && process.env.MAIL_DEV === '1') {
    const { readFileSync, existsSync } = await import('node:fs'); const D = process.env.RADAR_TEST_DIR;
    const f = (JSON.parse(readFileSync(D + '/map.json', 'utf8')) as Record<string, string>)[url]; if (!f || !existsSync(D + '/' + f)) { fetchErrors[url] = 'HTTP 404'; return null; }
    return readFileSync(D + '/' + f);
  }
  try { const r = await fetch(url, { signal: AbortSignal.timeout(ms), cache: 'no-store', headers: UA }); if (!r.ok) { fetchErrors[url] = `HTTP ${r.status}`; return null; } return Buffer.from(await r.arrayBuffer()); }
  catch (e) { fetchErrors[url] = String((e as Error).message).slice(0, 80); return null; }
}
export const htmlText = (h: string) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/tr>|<\/div>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

async function getSource(key: string) { const [r] = await sql`select value, checked_at from radar_sources where key = ${key}`; return (r?.value ?? null) as Record<string, unknown> | null; }
async function setSource(key: string, value: Record<string, unknown>, changed: boolean) {
  await sql`insert into radar_sources (key, value, checked_at, changed_at) values (${key}, ${sql.json(value as never)}, now(), ${changed ? new Date() : null})
    on conflict (key) do update set value = excluded.value, checked_at = now(), changed_at = coalesce(excluded.changed_at, radar_sources.changed_at)`;
}

// ───────────────────────── 1. Döviz ─────────────────────────
const FX_CODES = ['USD', 'EUR', 'CNY'];
function parseTcmb(x: string) {
  const out: Record<string, number> = {};
  for (const c of FX_CODES) {
    const m = x.match(new RegExp(`CurrencyCode="${c}"[\\s\\S]*?<Unit>(\\d+)</Unit>[\\s\\S]*?<ForexSelling>([\\d.]+)</ForexSelling>`));
    if (m) out[c] = Number(m[2]) / Number(m[1]);
  }
  const d = x.match(/Tarih="(\d{2})\.(\d{2})\.(\d{4})"/); // GG.AA.YYYY
  return { day: d ? `${d[3]}-${d[2]}-${d[1]}` : null, rates: out };
}
async function saveFx(day: string, rates: Record<string, number>) {
  for (const [code, rate] of Object.entries(rates)) await sql`insert into radar_fx (day, code, rate) values (${day}, ${code}, ${rate}) on conflict (day, code) do update set rate = excluded.rate`;
}
async function stepFx(log: string[]) {
  const x = await fetchText('https://www.tcmb.gov.tr/kurlar/today.xml', 8000);
  if (!x) throw new Error(`TCMB kur dosyası alınamadı (${fetchErrors['https://www.tcmb.gov.tr/kurlar/today.xml'] ?? ''})`);
  const t = parseTcmb(x); if (!t.day || !t.rates.USD) throw new Error('TCMB kur dosyası okunamadı');
  await saveFx(t.day, t.rates);
  // Geçmiş az ise TCMB arşivinden son 35 günü bir kez doldur (ücretsiz, anahtarsız)
  const [{ n }] = await sql`select count(distinct day)::int as n from radar_fx`;
  if (n < 10) {
    for (let i = 1; i <= 35; i++) {
      const d = addDays(t.day, -i); const wd = new Date(d).getUTCDay(); if (wd === 0 || wd === 6) continue;
      const [y, m, dd] = d.split('-');
      const a = await fetchText(`https://www.tcmb.gov.tr/kurlar/${y}${m}/${dd}${m}${y}.xml`, 6000);
      if (a) { const p = parseTcmb(a); if (p.rates.USD) await saveFx(d, p.rates); }
    }
  }
  const src = { source_name: `TCMB döviz satış kuru, ${trDate(t.day)}`, source_url: 'https://www.tcmb.gov.tr/kurlar/today.xml', source_date: t.day, verified: true };
  // Ödenmemiş ödemeler (kur riski)
  const unpaid = await sql`select p.amount, p.currency, p.due_date, p.kind, f.file_no from payments p join import_files f on f.id = p.file_id where p.paid_at is null and f.status < 6`;
  for (const code of ['USD', 'EUR']) {
    const hist = await sql`select day::text, rate::float from radar_fx where code = ${code} order by day desc limit 12`;
    if (hist.length < 2) continue;
    const now = hist[0].rate as number, prev = hist[1].rate as number;
    const wk = (await sql`select rate::float from radar_fx where code = ${code} and day <= ${addDays(t.day, -7)} order by day desc limit 1`)[0]?.rate as number | undefined;
    const dChg = now / prev - 1, wChg = wk ? now / wk - 1 : 0;
    const exp = unpaid.filter(p => (p.currency ?? 'USD') === code);
    const expAmt = exp.reduce((s, p) => s + num(p.amount), 0);
    const expTxt = expAmt > 0 ? ` Ödenmemiş ${fmtD(expAmt).replace('$', code === 'EUR' ? '€' : '$')} bakiyenizin TL karşılığı haftalık değişimle ${fmtTL(expAmt * (now - (wk ?? prev)))} ${now >= (wk ?? prev) ? 'arttı' : 'azaldı'} (${exp.map(p => p.file_no).filter((v, i, a) => a.indexOf(v) === i).join(', ')}).` : '';
    const impact = expAmt > 0 ? { files: [...new Set(exp.map(p => p.file_no as string))], amount_try: r2(expAmt * (now - (wk ?? prev))), exposure: expAmt, currency: code } : {};
    if (Math.abs(dChg) >= 0.015) await addEvent({ fp: `fx:${code}:g:${t.day}`, cat: 'doviz', kind: dChg > 0 ? 'risk' : 'firsat', level: Math.abs(dChg) >= 0.03 ? 'yuksek' : 'orta',
      title: `${code}/TL bir günde ${pct(dChg)} (${now.toFixed(4)})`, body: `${code}/TL ${prev.toFixed(4)} seviyesinden ${now.toFixed(4)} seviyesine ${dChg > 0 ? 'yükseldi' : 'düştü'}.${expTxt}`,
      action: dChg > 0 && expAmt > 0 ? 'Vadesi yakın bakiyeler için ödeme zamanlamasını gözden geçirin.' : null, impact, ...src });
    if (wk && Math.abs(wChg) >= 0.03) {
      const wkKey = `${t.day.slice(0, 4)}-${Math.ceil((Date.parse(t.day) - Date.parse(t.day.slice(0, 4) + '-01-01')) / 6048e5)}`;
      await addEvent({ fp: `fx:${code}:h:${wkKey}`, cat: 'doviz', kind: wChg > 0 ? 'risk' : 'firsat', level: Math.abs(wChg) >= 0.05 ? 'yuksek' : 'orta',
        title: `${code}/TL son bir haftada ${pct(wChg)}`, body: `Bir hafta önce ${wk.toFixed(4)}, bugün ${now.toFixed(4)}.${expTxt}`,
        action: wChg > 0 && expAmt > 0 ? 'Ödenmemiş bakiyeleri öne çekmeyi veya kur sabitlemeyi bankanızla değerlendirin.' : wChg < 0 && expAmt > 0 ? 'Düşüş ödeme için uygun bir fırsat olabilir.' : null, impact, ...src });
    }
  }
  // Yuan/dolar çapraz kuru (1 USD = ? CNY), TCMB USD/TL ÷ CNY/TL. Yuan değer kazanırsa (kur düşerse) Çinli
  // tedarikçiler dolar fiyatlarını artırma eğiliminde olur; değer kaybederse pazarlık payı doğar.
  {
    const x = await sql`select u.day::text, (u.rate / c.rate)::float as r from radar_fx u join radar_fx c on c.day = u.day and c.code = 'CNY' where u.code = 'USD' order by u.day desc limit 30`;
    if (x.length >= 2) {
      const now = x[0].r as number, wk = (x.find(r => r.day <= addDays(t.day!, -7)) ?? x[x.length - 1]).r as number, m30 = x[x.length - 1].r as number;
      const w = now / wk - 1, m = now / m30 - 1;
      const src2 = { source_name: `TCMB kurlarından hesaplanan USD/CNY, ${trDate(t.day)}`, source_url: 'https://www.tcmb.gov.tr/kurlar/today.xml', source_date: t.day, verified: true };
      const mk = (chg: number, period: string, key: string) => addEvent({ fp: `fx:USDCNY:${key}`, cat: 'doviz', kind: chg < 0 ? 'risk' : 'firsat', level: Math.abs(chg) >= 0.03 ? 'yuksek' : 'orta',
        title: `Yuan ${chg < 0 ? 'değer kazandı' : 'değer kaybetti'}: USD/CNY ${period} ${pct(chg)} (${now.toFixed(4)})`,
        body: chg < 0 ? `1 dolar artık ${now.toFixed(4)} yuan ediyor (önce ${(now / (1 + chg)).toFixed(4)}). Çinli tedarikçilerin yuan cinsinden maliyeti dolar karşısında arttığı için yeni siparişlerde dolar fiyatlarını yükseltme isteği gelebilir.`
          : `1 dolar artık ${now.toFixed(4)} yuan ediyor (önce ${(now / (1 + chg)).toFixed(4)}). Dolarınız Çin'de daha çok yuan ediyor; tedarikçinin yuan maliyeti değişmediyse yeni siparişlerde fiyat indirimi isteyebilirsiniz.`,
        action: chg < 0 ? 'Bekleyen proforma ve teklifleri mümkünse mevcut dolar fiyatıyla sabitleyin.' : 'Yeni sipariş görüşmelerinde kur avantajını fiyat pazarlığında kullanın.', ...src2 });
      const wkKey = `${t.day.slice(0, 4)}-${Math.ceil((Date.parse(t.day) - Date.parse(t.day.slice(0, 4) + '-01-01')) / 6048e5)}`;
      if (Math.abs(w) >= 0.015) await mk(w, 'son bir haftada', 'h:' + wkKey);
      else if (Math.abs(m) >= 0.025) await mk(m, 'son bir ayda', 'a:' + t.day.slice(0, 7));
    }
  }
  // Açık dosyalarda maliyet kuru ile bugünkü kur arasındaki fark (kesinleşmemiş maliyetler)
  const usd = (await sql`select rate::float from radar_fx where code = 'USD' order by day desc limit 1`)[0]?.rate as number;
  const files = await sql`select f.id, f.file_no, f.title, c.* from import_files f join import_costs c on c.file_id = f.id where f.status < 6 and not c.is_final and c.fx_rate > 0 and coalesce(f.currency, 'USD') = 'USD'`;
  for (const f of files) {
    const ci = costInput(f); const diff = usd / ci.fx_rate - 1;
    if (Math.abs(diff) < 0.03) continue;
    const items = await sql`select i.model, i.qty, i.unit_price, coalesce(i.unit_weight_kg, p.unit_weight_kg) as unit_weight_kg from import_items i left join products p on upper(p.model) = upper(i.model) where i.file_id = ${f.id}`;
    const it = items.map(i => ({ model: i.model as string, qty: num(i.qty), unit_price: num(i.unit_price), unit_weight_kg: num(i.unit_weight_kg) }));
    const a = landedCost(it, ci); const b = landedCost(it, { ...ci, fx_rate: usd });
    const totA = a.rows.reduce((s, r) => s + r.unitTry * r.qty, 0), totB = b.rows.reduce((s, r) => s + r.unitTry * r.qty, 0);
    const bucket = Math.round(diff * 50); // her %2'lik adımda yeni uyarı
    await addEvent({ fp: `fx:dosya:${f.file_no}:${bucket}`, cat: 'doviz', kind: diff > 0 ? 'risk' : 'firsat', level: Math.abs(diff) >= 0.06 ? 'yuksek' : 'orta',
      title: `${f.file_no}: maliyet kuru ile bugünkü kur arasında ${pct(diff)} fark`,
      body: `Dosyanın maliyet hesabında kur ${ci.fx_rate.toFixed(4)}, bugün ${usd.toFixed(4)}. Bugünkü kurla toplam geliş maliyeti ${fmtTL(totA)} yerine ${fmtTL(totB)} (${fmtTL(totB - totA)} fark). Ürün başına farklar “Dosyalara etki” sekmesinde.`,
      impact: { files: [f.file_no], amount_try: r2(totB - totA) }, ...src });
  }
  log.push(`Döviz: USD ${t.rates.USD.toFixed(4)}, EUR ${t.rates.EUR?.toFixed(4) ?? '—'}, CNY ${t.rates.CNY?.toFixed(4) ?? '—'}${t.rates.CNY ? `, USD/CNY ${(t.rates.USD / t.rates.CNY).toFixed(4)}` : ''} (${trDate(t.day)})`);
}

// ───────────────────────── 2. Resmî Gazete ─────────────────────────
// Başlık Türkçe küçük harfe çevrilip aranır (JavaScript'in /i bayrağı “İ” harfini “i” saymaz)
const RG_KEYWORDS = /ithalat|gümrük|tarife|gözetim|damping|sübvansiyon|korunma önlem|ürün güvenliği|piyasa gözetim|teknik düzenleme|uygunluk değerlendirme|ce işaret|dış ticaret|kambiyo|katma değer vergisi|özel tüketim vergisi|menşe|antrepo|serbest bölge|garanti belgesi|kullanma kılavuzu|tanıtma ve kullanma|ölçü aletleri|tareks|atık elektrikli|aeee|ambalaj|makine emniyeti|elektromanyetik|alçak gerilim|gürültü emisyonu|egzoz/i;
type Prod = { model: string; description: string; gtip: string | null; sale_price: number | null };
async function productsAndOpen() {
  const prods = (await sql`select model, description, gtip, sale_price::float from products order by model limit 300`) as unknown as Prod[];
  const open = await sql`select f.file_no, f.status, f.etd::text, f.eta::text, i.model, i.qty, i.unit_price::float, coalesce(i.gtip, p.gtip) as gtip
    from import_files f join import_items i on i.file_id = f.id left join products p on upper(p.model) = upper(i.model) where f.status < 6 and not f.is_historic`;
  return { prods, open };
}
/** GTİP önekine uyan ürünler ve açık dosya kalemleri; % değişim verilirse FOB üzerinden yaklaşık maliyet farkı. */
function matchImpact(codes: { gtip: string; eski?: string | null; yeni?: string | null }[], prods: Prod[], open: Record<string, unknown>[], usd: number) {
  const hitP = new Set<string>(); const hitF = new Set<string>(); let usdDelta = 0; let approx = false;
  for (const c of codes) {
    const d = digits(c.gtip); if (d.length < 4) continue;
    for (const p of prods) if (digits(p.gtip).startsWith(d)) hitP.add(p.model);
    const e = Number(String(c.eski ?? '').replace(',', '.').match(/[\d.]+/)?.[0]), y = Number(String(c.yeni ?? '').replace(',', '.').match(/[\d.]+/)?.[0]);
    for (const o of open) if (digits(o.gtip as string).startsWith(d)) {
      hitF.add(o.file_no as string);
      if (Number.isFinite(e) && Number.isFinite(y) && /%/.test(String(c.eski ?? '') + String(c.yeni ?? ''))) { usdDelta += num(o.qty) * num(o.unit_price) * (y - e) / 100; approx = true; }
    }
  }
  return { products: [...hitP], files: [...hitF], amount_usd: approx ? r2(usdDelta) : null, amount_try: approx ? r2(usdDelta * usd) : null };
}
const RG_SYS = 'Türkiye’de el aletleri ve bahçe makineleri ithal eden MSY Professional için Resmî Gazete metinlerini inceleyen bir gümrük ve dış ticaret uzmanısın. Yalnızca verilen metne dayan; metinde olmayan GTİP, oran veya tarihi asla uydurma. Yalnızca JSON cevap ver.';
async function stepResmiGazete(log: string[], usd: number) {
  const { isAutoTitle } = await import('./oto-mevzuat');   // listeleri otomatik okunan tebliğler burada ayrıca yorumlatılmaz
  const today = todayIst();
  const st = (await getSource('resmigazete')) ?? {};
  // Mükerrer sayılar sabah taramasından sonra çıkabilir: son okunan gün bir kez daha okunur (aynı başlık ikinci kez işlenmez)
  let from = (st.last as string | undefined) ? (st.last as string) < today ? st.last as string : addDays(today, 1) : addDays(today, -1);
  if (Date.parse(from) < Date.parse(addDays(today, -7))) from = addDays(today, -7);
  const { prods, open } = await productsAndOpen();
  const prodList = prods.filter(p => p.gtip).slice(0, 150).map(p => `${p.model} | ${p.description} | ${p.gtip}`).join('\n');
  let scanned = 0, hits = 0, events = 0, aiCalls = 0, fetched = false; const skipped: string[] = []; let last = st.last as string | undefined;
  for (let d = from; Date.parse(d) <= Date.parse(today); d = addDays(d, 1)) {
    const [y, m, dd] = d.split('-');
    const pages = [`https://www.resmigazete.gov.tr/eskiler/${y}/${m}/${y}${m}${dd}.htm`, ...['M1', 'M2', 'M3', 'M4', 'M5', 'M6'].map(x => `https://www.resmigazete.gov.tr/eskiler/${y}/${m}/${y}${m}${dd}${x}.htm`)];
    const base = `https://www.resmigazete.gov.tr/eskiler/${y}/${m}/`;
    const htmls = await Promise.all(pages.map(u => fetchText(u, 10_000)));
    if (!htmls.some(Boolean)) {
      // Geçmiş bir günün sayfası yok (404): o gün gazete yayımlanmamıştır, sonraki güne geçilir. Aksi hâlde tarama o günde takılı kalırdı.
      if (d !== today && fetchErrors[pages[0]] === 'HTTP 404') { fetched = true; skipped.push(trDate(d)); last = d; continue; }
      // Bugünkü sayı henüz yayımlanmamış ya da site cevap vermedi: bir sonraki taramada bu günden devam edilir.
      if (!fetched && d !== today) throw new Error(`Resmî Gazete sitesine ulaşılamadı (${fetchErrors[pages[0]] ?? ''})`);
      break;
    }
    fetched = true;
    const links = new Map<string, string>();
    for (const html of htmls) if (html) for (const mm of html.matchAll(/<a[^>]+href="([^"]*?(\d{8}(?:M\d)?-\d+\.(?:htm|pdf)))"[^>]*>([\s\S]*?)<\/a>/gi)) {
      if (/ilan/i.test(mm[1]) || !mm[2].startsWith(`${y}${m}${dd}`)) continue; // ilân bölümü ve başka günlerin bağlantıları hariç
      links.set(base + mm[2], htmlText(mm[3]).replace(/\s+/g, ' ').replace(/^[–\-\s]+/, '').trim());
    }
    scanned += links.size; last = d;
    for (const [url, title] of [...links].filter(([, t]) => RG_KEYWORDS.test(t.toLocaleLowerCase('tr-TR')) && !isAutoTitle(t)).slice(0, 12)) {
      hits++;
      const fp = 'rg:' + url;
      if ((await sql`select 1 from radar_events where fp = ${fp}`).length) continue;
      const doneKey = 'rg_bakildi:' + sha(url);
      if ((await sql`select 1 from radar_sources where key = ${doneKey}`).length) continue;
      const body = url.endsWith('.pdf') ? '' : htmlText((await fetchText(url, 12_000)) ?? '').slice(0, 25_000);
      let j: Record<string, unknown> | null = null;
      if (aiProvider() === 'anthropic') {
        try {
          aiCalls++;
          const r = await withAi({ ref: `Resmî Gazete: ${title.slice(0, 120)}` }, () => claudeMessages([{ role: 'user', content: [{ type: 'text', text: `Resmî Gazete ${trDate(d)} — "${title}"\n\nMETİN:\n${body || '(metin alınamadı, yalnız başlığa göre değerlendir)'}\n\nMSY’nin ürünleri (model | açıklama | GTİP):\n${prodList || '(kayıtlı ürün yok)'}\n\nBu düzenleme MSY’nin Çin’den el aletleri/bahçe makineleri ithalatını etkiliyor mu? Yalnızca şu JSON: {"ilgili":boolean,"baslik":"kısa Türkçe başlık","ozet":"2-3 cümle, sade Türkçe","tur":"vergi"|"gozetim"|"damping"|"korunma"|"tse_ce"|"etiket"|"kdv_otv"|"kambiyo"|"diger","yururluk":"YYYY-MM-DD"|null,"etkilenen":[{"gtip":"metinde geçen GTİP/pozisyon","eski":"eski oran (ör. %10, 2 USD/kg) veya null","yeni":"yeni oran veya null","vergi":"GV"|"IGV"|"damping"|"diger"}],"msy_etkisi":"risk"|"firsat"|"bilgi","onem":"yuksek"|"orta"|"dusuk","oneri":"MSY ne yapmalı (1 cümle) veya null"}` }] }],
            RG_SYS, 2500, { feature: 'radar_mevzuat', timeoutMs: 90_000 }));
          const t = r.text.replace(/```(?:json)?/gi, ''); j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
        } catch (e) { log.push(`Resmî Gazete yorum hatası (${title.slice(0, 60)}): ${(e as Error).message.slice(0, 120)}`); if (/bütçe/.test((e as Error).message)) break; continue; }
      }
      await setSource(doneKey, { url, title, d }, false);
      if (!j) { // yapay zekâ yoksa başlığı bilgi olarak kaydet
        await addEvent({ fp, cat: 'gumruk', kind: 'bilgi', level: 'dusuk', title: `Resmî Gazete: ${title}`, body: 'Başlık ithalatı ilgilendirebilecek kelimeler içeriyor. Metni kontrol edin.', source_name: `Resmî Gazete, ${trDate(d)}`, source_url: url, source_date: d, verified: true });
        events++; continue;
      }
      if (!j.ilgili) continue;
      const codes = Array.isArray(j.etkilenen) ? (j.etkilenen as { gtip: string; eski?: string; yeni?: string }[]).filter(c => c && c.gtip && body.replace(/\D/g, '').includes(digits(c.gtip).slice(0, 4))) : [];
      const imp = matchImpact(codes, prods, open, usd);
      const lvl = (['yuksek', 'orta', 'dusuk'].includes(String(j.onem)) ? j.onem : 'orta') as Ev['level'];
      const hasHit = imp.products.length > 0;
      const extra = hasHit ? `\nEtkilenen ürünleriniz: ${imp.products.slice(0, 12).join(', ')}${imp.products.length > 12 ? '…' : ''}.${imp.files.length ? ` Açık dosyalar: ${imp.files.join(', ')}.` : ''}${imp.amount_usd != null ? ` Açık dosyalarda yaklaşık maliyet farkı (FOB üzerinden): ${fmtD(imp.amount_usd)} ≈ ${fmtTL(imp.amount_try ?? 0)}.` : ''}` : codes.length ? '\nKayıtlı ürünlerinizin GTİP’leri bu listede görünmüyor.' : '';
      await addEvent({ fp, cat: ['kdv_otv', 'kambiyo'].includes(String(j.tur)) ? 'ekonomi' : 'gumruk', kind: (['risk', 'firsat', 'bilgi'].includes(String(j.msy_etkisi)) ? j.msy_etkisi : 'bilgi') as Ev['kind'],
        level: hasHit ? lvl : lvl === 'yuksek' ? 'orta' : 'dusuk', title: `Resmî Gazete: ${String(j.baslik || title)}`, body: String(j.ozet ?? '') + extra,
        action: j.oneri ? String(j.oneri) : null, impact: { ...imp, codes: codes.map(c => digits(c.gtip)) }, source_name: `Resmî Gazete, ${trDate(d)}`, source_url: url, source_date: d,
        verified: true, by_ai: true, effective: /^\d{4}-\d{2}-\d{2}$/.test(String(j.yururluk ?? '')) ? String(j.yururluk) : null });
      events++;
    }
  }
  if (Date.parse(from) > Date.parse(today)) { log.push('Resmî Gazete: bugünkü sayı daha önce okundu'); return; }
  if (last) await setSource('resmigazete', { last }, events > 0);
  log.push(`Resmî Gazete: ${scanned} başlık tarandı, ${hits} ilgili olabilir, ${events} uyarı (${aiCalls} yapay zekâ çağrısı)${skipped.length ? `; sayı yayımlanmayan gün atlandı: ${skipped.join(', ')}` : ''}`);
}

// ───────────────────────── 3. Önlem listeleri ─────────────────────────
async function stepMeasures(log: string[]) {
  const pages = [
    { key: 'damping_listesi', name: 'Damping ve sübvansiyon: yürürlükteki önlemler', url: 'https://ticaret.gov.tr/ithalat/ticaret-politikasi-savunma-araclari/damping-ve-subvansiyon', kind: 'damping' },
    { key: 'korunma_listesi', name: 'Korunma önlemleri', url: 'https://ticaret.gov.tr/ithalat/ticaret-politikasi-savunma-araclari/korunma-onlemleri/yururlukteki-onlemler', kind: 'korunma' },
  ];
  const out: string[] = [];
  for (const p of pages) {
    const h = (await fetchText(p.url, 25_000)) ?? (await fetchText(p.url, 25_000));
    if (!h) { out.push(`${p.kind}: sayfa alınamadı (${fetchErrors[p.url] ?? 'bilinmeyen hata'})`); continue; }
    const dec = (u: string) => { const x = u.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&'); try { return decodeURIComponent(x); } catch { return x; } };
    const links = [...h.matchAll(/href="([^"]*\/data\/[^"]+)"/gi)].map(m => dec(m[1])).filter(u => /önlem|onlem|yürürlük|yururluk/i.test(u.toLocaleLowerCase('tr-TR'))).sort();
    if (!links.length) { out.push(`${p.kind}: liste bağlantısı bulunamadı`); continue; }
    const sig = sha(links.join('|'));
    const st = await getSource(p.key);
    if (st?.sig && st.sig !== sig) {
      const file = links.find(u => /yürürlükteki/i.test(u)) ?? links[0];
      const date = file?.match(/(\d{2}\.\d{2}\.\d{4})/)?.[1];
      const [m] = await sql`select max(source_name) as n from trade_measures where kind = ${p.kind}`;
      await addEvent({ fp: `onlem:${p.key}:${sig}`, cat: 'gumruk', kind: 'risk', level: 'orta', title: `${p.name} listesi güncellendi${date ? ` (${date})` : ''}`,
        body: `Ticaret Bakanlığı sayfasındaki liste değişti. Sistemdeki tablo: ${m?.n ?? 'yok'}. Yeni listede ürünlerinizi etkileyen bir önlem olup olmadığı tablo güncellenince kesinleşir; o zamana kadar GTİP sorgularındaki ${p.kind} sonucu eski listeye göredir.`,
        action: 'Önlem tablosunun yeni listeyle güncellenmesini isteyin.', source_name: 'T.C. Ticaret Bakanlığı', source_url: file ? encodeURI('https://ticaret.gov.tr' + (file.startsWith('/') ? file : '/' + file)) : p.url, source_date: todayIst(), verified: true });
      out.push(`${p.kind}: DEĞİŞTİ`);
    } else out.push(`${p.kind}: ${st?.sig ? 'değişiklik yok' : 'ilk kayıt alındı'}`);
    await setSource(p.key, { sig, links: links.slice(0, 10) }, !!st?.sig && st.sig !== sig);
  }
  log.push('Önlem listeleri: ' + out.join(', '));
}

// ───────────────────────── 4. Çin tatilleri ve lojistik ─────────────────────────
async function stepChinaAndLogistics(log: string[]) {
  const today = todayIst(); let n = 0;
  const files = await sql`select f.file_no, f.title, f.status, f.etd::text, f.eta::text, s.short_name from import_files f join suppliers s on s.id = f.supplier_id where f.status < 6 and not f.is_historic`;
  for (const h of CHINA_HOLIDAYS) {
    const until = (Date.parse(h.start) - Date.parse(today)) / 864e5;
    if (Date.parse(h.end) < Date.parse(today)) continue;
    const src = { source_name: CHINA_HOLIDAY_SRC.name, source_url: CHINA_HOLIDAY_SRC.url, verified: true };
    if (h.long && until <= 45) {
      const aff = files.filter(f => f.status <= 2 && f.etd && Date.parse(f.etd) >= Date.parse(addDays(h.start, -21)) && Date.parse(f.etd) <= Date.parse(addDays(h.end, 21)));
      for (const f of aff) n += +(await addEvent({ fp: `cin:${h.start}:${f.file_no}:${f.etd}`, cat: 'cin', kind: 'risk', level: h.name.startsWith('Bahar') ? 'yuksek' : 'orta',
        title: `${f.file_no}: yükleme tarihi Çin'de ${h.name} dönemine denk geliyor`,
        body: `ETD ${trDate(f.etd)}; tatil ${trDate(h.start)}–${trDate(h.end)}. ${h.note ?? ''} Dosya şu an “${STATUS[f.status]}” aşamasında (${f.short_name}).`,
        action: 'Tedarikçiden üretim bitiş ve yükleme tarihini yazılı teyit edin; mümkünse tatilden önce yüklemeyi isteyin.', impact: { files: [f.file_no] }, ...src }));
      n += +(await addEvent({ fp: `cin:${h.start}:genel`, cat: 'cin', kind: 'bilgi', level: until <= 21 ? 'orta' : 'dusuk',
        title: `Çin'de ${h.name}: ${trDate(h.start)}–${trDate(h.end)}`, body: `${h.note ?? ''} Yeni siparişlerde üretim ve yükleme takvimini buna göre planlayın.`,
        action: until <= 30 ? 'Tatil öncesi yüklenmesi gereken siparişleri tedarikçiyle netleştirin.' : null, ...src }));
    }
  }
  // ETA geçtiği halde “Yolda” görünen dosyalar
  for (const f of files.filter(f => f.status === 3 && f.eta && Date.parse(f.eta) < Date.parse(today)))
    n += +(await addEvent({ fp: `eta:${f.file_no}:${f.eta}`, cat: 'lojistik', kind: 'risk', level: 'orta', title: `${f.file_no}: tahmini varış (${trDate(f.eta)}) geçti, dosya hâlâ “Yolda”`,
      body: 'Gemi gecikmiş olabilir ya da dosya durumu güncellenmemiş olabilir.', action: 'Forwarder’dan güncel varış tarihini isteyin ve dosyadaki ETA’yı güncelleyin.', impact: { files: [f.file_no] }, source_name: 'Panel verisi', verified: true }));
  // Navlun teklifleri: önceki teklife göre değişim ve süresi dolanlar
  const q = await sql`select * from freight_quotes where kind = 'teklif' order by quote_date desc, id desc limit 200`;
  const seen = new Set<string>();
  for (const a of q) {
    const k = `${a.pol}|${a.pod}|${a.container}`.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    const b = q.find(x => x.id !== a.id && `${x.pol}|${x.pod}|${x.container}`.toLowerCase() === k && Date.parse(x.quote_date) <= Date.parse(a.quote_date));
    if (b && num(b.amount_usd) > 0) {
      const ch = num(a.amount_usd) / num(b.amount_usd) - 1;
      if (Math.abs(ch) >= 0.05) n += +(await addEvent({ fp: `navlun:${a.id}`, cat: 'navlun', kind: ch < 0 ? 'firsat' : 'risk', level: Math.abs(ch) >= 0.15 ? 'yuksek' : 'orta',
        title: `Navlun ${ch < 0 ? 'düştü' : 'arttı'}: ${a.pol} → ${a.pod} ${a.container} ${pct(ch)}`,
        body: `Son gerçek teklif ${fmtD(num(a.amount_usd))} (${a.forwarder}, ${trDate(a.quote_date)}); önceki ${fmtD(num(b.amount_usd))} (${b.forwarder}, ${trDate(b.quote_date)}). Konteyner başına fark ${fmtD(num(a.amount_usd) - num(b.amount_usd))}.`,
        action: ch < 0 && a.valid_until ? `Yeni sevkiyatları teklifin geçerlilik tarihi (${trDate(a.valid_until)}) içinde yüklemeyi değerlendirin.` : null,
        impact: { amount_usd: r2(num(a.amount_usd) - num(b.amount_usd)) }, source_name: `Gerçek teklif: ${a.forwarder}`, source_date: a.quote_date, verified: true }));
    }
    if (a.valid_until) {
      const left = (Date.parse(a.valid_until) - Date.parse(today)) / 864e5;
      if (left >= 0 && left <= 3) n += +(await addEvent({ fp: `navlun-bitis:${a.id}`, cat: 'navlun', kind: 'bilgi', level: 'dusuk', title: `Navlun teklifinin süresi doluyor: ${a.forwarder} ${a.pol} → ${a.pod} (${trDate(a.valid_until)})`,
        body: `${fmtD(num(a.amount_usd))} / ${a.container}.`, action: 'Gerekirse forwarder’dan yeni teklif isteyin.', source_name: `Gerçek teklif: ${a.forwarder}`, source_date: a.quote_date, verified: true }));
    }
  }
  log.push(`Çin takvimi, varış ve navlun kontrolleri: ${n} yeni uyarı`);
}

// ───────────────────────── 5. Günlük haber özeti (yapay zekâ, günde bir kez) ─────────────────────────
const NEWS_SYS = 'MSY Professional’ın (Türkiye; Çin’den el aletleri, bahçe makineleri ve hırdavat ithal eden firma) ekonomik radarısın. Web aramasıyla yalnızca son 7 günün, MSY’nin ithalat kararlarını gerçekten etkileyebilecek gelişmelerini bul. Önemsiz haber ekleme. Kaynağı ve tarihi olmayan bilgiyi yazma; tahmini gerçek gibi sunma. Sonunda yalnızca JSON ver.';
async function stepNews(log: string[]) {
  const today = todayIst();
  const st = await getSource('haber');
  if (st?.day === today) { log.push('Haber özeti: bugün zaten yapıldı'); return; }
  if (aiProvider() !== 'anthropic') { log.push('Haber özeti: yapay zekâ anahtarı yok, atlandı'); return; }
  const b = await aiBudget(); if (b.over) { log.push(`Haber özeti: aylık yapay zekâ bütçesi doldu (${b.spent.toFixed(2)} $ / ${b.limit} $), atlandı`); return; }
  const groups = (await sql`select distinct split_part(description, ' ', 1) || ' ' || coalesce(split_part(description, ' ', 2), '') as g from products limit 40`).map(r => String(r.g).trim()).filter(Boolean).join(', ');
  const recent = (await sql`select title from radar_events where by_ai and created_at > now() - interval '14 days' and cat in ('ekonomi','cin','navlun','lojistik') order by id desc limit 40`).map(r => '- ' + r.title).join('\n');
  const q = `Bugün ${trDate(today)}. Ürün grupları: ${groups || 'elektrikli el aletleri, benzinli bahçe makineleri, el aletleri'}. Tedarik: Çin (Zhejiang/Yongkang, Ningbo limanı) → Türkiye (Mersin/İstanbul), konteyner.
Şunları ara (en fazla 5 arama):
1) Türkiye ekonomisi: TCMB faiz kararı, enflasyon, kur politikası, ithalatı etkileyen vergi/harç kararları
2) Çin: üretim/fabrika duruşları, hammadde (çelik, alüminyum, bakır, plastik) fiyatları, ihracat kısıtları, enerji kesintileri
3) Navlun: Çin–Akdeniz/Türkiye konteyner navlunu ve endeksleri (Drewry WCI, SCFI, Freightos FBX) — sayısal değer, tarih ve kaynakla
4) Lojistik: liman yoğunluğu, Kızıldeniz/Süveyş, grev, gemi gecikmeleri
Son 14 günde zaten bildirilenler (tekrarlama):\n${recent || '(yok)'}
JSON: {"items":[{"kategori":"ekonomi"|"cin"|"navlun"|"lojistik","baslik":"kısa Türkçe","ozet":"2 cümle","neden_onemli":"MSY için 1 cümle","tur":"risk"|"firsat"|"bilgi","onem":"yuksek"|"orta"|"dusuk","kaynak_adi":string,"kaynak_url":"okuduğun sayfanın adresi","tarih":"YYYY-MM-DD","resmi":boolean,"oneri":string|null}],"endeks":[{"ad":"ör. Drewry WCI Şanghay–Cenova","konteyner":"40DC"|"40HC"|"20DC","usd":number,"tarih":"YYYY-MM-DD","kaynak_url":string}]}
En fazla 8 madde. Hiçbir önemli gelişme yoksa "items": [] ver.`;
  const msgs: { role: string; content: unknown }[] = [{ role: 'user', content: [{ type: 'text', text: q }] }];
  const tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }];
  let text = ''; const urls = new Set<string>();
  for (let turn = 0; turn < 3; turn++) {
    const r = await withAi({ ref: 'Günlük haber özeti' }, () => claudeMessages(msgs, NEWS_SYS, 5000, { tools, timeoutMs: 170_000, feature: 'radar_haber' }));
    text += r.text;
    for (const blk of r.content) {
      if (Array.isArray(blk.content)) for (const x of blk.content as { url?: string }[]) if (x?.url) urls.add(x.url);
      for (const c of ((blk.citations as { url?: string }[]) ?? [])) if (c.url) urls.add(c.url);
    }
    if (r.stop !== 'pause_turn') break;
    msgs.push({ role: 'assistant', content: r.content });
  }
  const t = text.replace(/```(?:json)?/gi, ''); let j: { items?: Record<string, unknown>[]; endeks?: Record<string, unknown>[] } = {};
  try { j = JSON.parse(t.slice(Math.max(0, t.search(/\{\s*"items"/)), t.lastIndexOf('}') + 1)); } catch { log.push('Haber özeti: cevap okunamadı'); await setSource('haber', { day: today, ok: false }, false); return; }
  const norm = (u: string) => u.replace(/[#?].*$/, '').replace(/\/$/, '');
  const urlOk = (u: unknown) => typeof u === 'string' && /^https?:\/\//.test(u) && [...urls].some(x => norm(x) === norm(u));
  let added = 0, dropped = 0;
  for (const it of (j.items ?? []).slice(0, 8)) {
    if (!urlOk(it.kaynak_url)) { dropped++; continue; } // okunmamış/uydurma kaynak: kaydetme
    const cat = (['ekonomi', 'cin', 'navlun', 'lojistik'].includes(String(it.kategori)) ? it.kategori : 'ekonomi') as Ev['cat'];
    const host = new URL(String(it.kaynak_url)).hostname.replace(/^www\./, '');
    const official = /\.gov\.tr$|tcmb\.gov\.tr|tuik\.gov\.tr|gov\.cn$/.test(host);
    added += +(await addEvent({ fp: 'haber:' + sha(norm(String(it.kaynak_url))), cat, kind: (['risk', 'firsat', 'bilgi'].includes(String(it.tur)) ? it.tur : 'bilgi') as Ev['kind'],
      level: (['yuksek', 'orta', 'dusuk'].includes(String(it.onem)) ? it.onem : 'dusuk') as Ev['level'], title: String(it.baslik ?? '').slice(0, 200),
      body: [it.ozet, it.neden_onemli ? 'MSY için: ' + it.neden_onemli : ''].filter(Boolean).join('\n'), action: it.oneri ? String(it.oneri) : null,
      source_name: String(it.kaynak_adi || host), source_url: String(it.kaynak_url), source_date: /^\d{4}-\d{2}-\d{2}$/.test(String(it.tarih)) ? String(it.tarih) : null, verified: official, by_ai: true }));
  }
  let idx = 0;
  for (const e of (j.endeks ?? []).slice(0, 4)) {
    if (!urlOk(e.kaynak_url) || !(Number(e.usd) > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(e.tarih))) continue;
    const name = String(e.ad ?? 'Navlun endeksi').slice(0, 120);
    const ex = await sql`select 1 from freight_quotes where kind = 'endeks' and forwarder = ${name} and quote_date = ${String(e.tarih)}`;
    if (ex.length) continue;
    await sql`insert into freight_quotes ${sql({ kind: 'endeks', quote_date: String(e.tarih), forwarder: name, pol: 'Çin', pod: 'Akdeniz/Türkiye', container: String(e.konteyner ?? '40DC').slice(0, 10), amount_usd: Number(e.usd), source_url: String(e.kaynak_url), note: 'Piyasa endeksi (tahmin; gerçek teklif değildir)' })}`;
    idx++;
  }
  await setSource('haber', { day: today, ok: true, added, dropped }, added > 0);
  log.push(`Haber özeti: ${added} yeni gelişme, ${idx} navlun endeksi${dropped ? `, kaynağı doğrulanamayan ${dropped} madde atıldı` : ''}`);
}

// ───────────────────────── Çalıştırma ─────────────────────────
export async function runRadar(opts: { skipNews?: boolean } = {}): Promise<{ ok: boolean; log: string[]; errors?: string[]; kalan?: number }> {
  const t0 = Date.now(); let kalan = 0;
  await sql`insert into radar_sources (key) values ('calisma') on conflict do nothing`;
  const lock = await sql`update radar_sources set checked_at = now(), value = ${sql.json({ basladi: new Date().toISOString() } as never)} where key = 'calisma' and (checked_at is null or checked_at < now() - interval '15 minutes' or value ? 'bitti') returning key`;
  if (!lock.length) return { ok: false, log: ['Radar zaten çalışıyor.'] };
  const log: string[] = []; const errors: string[] = [];
  const step = async (name: string, f: () => Promise<void>) => { try { await f(); } catch (e) { errors.push(`${name}: ${(e as Error).message.slice(0, 200)}`); } };
  await step('Döviz', () => stepFx(log));
  const usd = Number((await sql`select rate::float from radar_fx where code = 'USD' order by day desc limit 1`)[0]?.rate ?? 0);
  await step('Resmî Gazete', () => stepResmiGazete(log, usd));
  await step('Önlem listeleri', () => stepMeasures(log));
  await step('Ürün kaydı', async () => { const { backfillProducts } = await import('./auto-products'); const r = await backfillProducts(); if (r) log.push('Dosya kalemleri ürünlere aktarıldı: ' + r); });
  await step('Otomatik listeler', async () => { const { runOto } = await import('./oto-mevzuat'); kalan = await runOto(log, t0 + 7 * 60_000); });
  await step('Çin ve lojistik', () => stepChinaAndLogistics(log));
  if (!opts.skipNews) await step('Haber özeti', () => stepNews(log));
  const today = todayIst();
  await sql`insert into radar_reports (day, data) values (${today}, ${sql.json({ log, errors, at: new Date().toISOString() } as never)})
    on conflict (day) do update set data = excluded.data, created_at = now()`;
  await sql`update radar_sources set value = ${sql.json({ bitti: new Date().toISOString() } as never)} where key = 'calisma'`;
  return { ok: errors.length === 0, log, errors, kalan };
}
