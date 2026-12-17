// Ticaret politikası önlemleri (damping, korunma, gözetim) ve ölçü aletleri ithalat denetimi: resmî listelerden kesin sonuç.
import { sql } from './db';

const digits = (s: string) => String(s ?? '').replace(/\D/g, '');
export type Measure = { kind: 'damping' | 'korunma' | 'gozetim' | 'olcu'; ref: string | null; name: string; country: string | null; rate: string | null; unit: string | null; ends: string | null; note: string | null; source: string; url: string | null; listed: string };
import { parseRate, type ParsedRate } from './rate';
export { parseRate, type ParsedRate };

export async function measuresFor(code: string) {
  const d = digits(code);
  const rows = await sql`
    select m.*, c.code as listed from trade_measures m join trade_measure_codes c on c.measure_id = m.id and not c.excluded
    where ${d} like c.code || '%'
      and not exists (select 1 from trade_measure_codes x where x.measure_id = m.id and x.excluded and ${d} like x.code || '%')
    order by m.kind, length(c.code) desc`;
  const [{ n }] = await sql`select count(*)::int as n from trade_measures`;
  const seen = new Set<number>(); const all: Measure[] = [];
  for (const r of rows) { if (seen.has(r.id)) continue; seen.add(r.id); all.push({ kind: r.kind, ref: r.ref, name: r.name, country: r.country, rate: r.rate, unit: r.unit, ends: r.ends, note: r.note, source: r.source_name, url: r.source_url, listed: r.listed }); }
  const china = (m: Measure) => !m.country || /Çin Halk|China|Tüm/i.test(m.country);
  return {
    loaded: n as number,
    damping: all.filter(m => m.kind === 'damping' && china(m)),
    korunma: all.filter(m => m.kind === 'korunma' && china(m)),
    gozetim: all.filter(m => m.kind === 'gozetim'),
    olcu: all.filter(m => m.kind === 'olcu'),
    // Ölçü aletleri listesi 2011 cetveline göre: ilk 8 hane tutup tam kod tutmuyorsa "yakın" uyarısı
    olcuNear: n ? (await sql`select distinct m.name, c.code from trade_measures m join trade_measure_codes c on c.measure_id = m.id where m.kind = 'olcu' and not c.excluded and length(c.code) = 12 and left(c.code, 8) = ${d.slice(0, 8)} and c.code <> ${d}`).map(r => `${r.name} (${r.code})`) : [],
  };
}
export type MeasureSet = Awaited<ReturnType<typeof measuresFor>>;

const dotted = (c: string) => c.replace(/^(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?$/, (_m, a, b, c2, d2, e) => [a, b, c2, d2, e].filter(Boolean).join('.'));
/** Yapay zekâya verilecek kesin bilgi metni */
export function measureFacts(m: MeasureSet): string {
  if (!m.loaded) return '';
  const L: string[] = [];
  L.push(m.damping.length ? `DAMPİNG (Çin menşei, Ticaret Bakanlığı yürürlükteki önlemler listesi): VAR — ${m.damping.map(x => `${x.name}, Tebliğ ${x.ref}, önlem: ${x.rate}${x.ends ? `, bitiş ${x.ends}` : ''}`).join('; ')}` : 'DAMPİNG: Çin menşei için bu GTİP\'te yürürlükte dampinge/sübvansiyona karşı önlem YOK (resmî liste).');
  L.push(m.korunma.length ? `KORUNMA ÖNLEMİ: VAR — ${m.korunma.map(x => `${x.name}, ${x.rate}`).join('; ')}` : 'KORUNMA ÖNLEMİ: YOK (resmî liste).');
  L.push(m.gozetim.length ? `GÖZETİM: VAR — ${m.gozetim.map(x => `Tebliğ ${x.ref}: ${x.name}, eşik birim kıymet ${x.rate ?? '—'} ABD Doları/${x.unit ?? '?'} (CIF birim kıymeti bu eşiğin altındaysa gözetim belgesi gerekir)`).join('; ')}` : 'GÖZETİM: Bu GTİP, GTİP tablosu okunabilen 189 yürürlükteki gözetim tebliğinin hiçbirinde YOK. (Listesi ayrı ek dosyada olan 6 tebliğ: 2004/8, 2006/21, 2007/4, 2020/9 [tekstil-konfeksiyon kayda alma], 2022/1 [kayda alma], 2024/4 — ürün bu gruplara giriyorsa web aramasıyla kontrol et, girmiyorsa YOK yaz.)');
  L.push(m.olcu.length ? `ÖLÇÜ ALETLERİ İTHALAT DENETİMİ (Sanayi ve Teknoloji Bakanlığı ÖSGM/2011-6): VAR — ${m.olcu.map(x => x.name).join('; ')}` : `ÖLÇÜ ALETLERİ İTHALAT DENETİMİ: listede YOK${m.olcuNear.length ? ` (yakın kodlar listede: ${m.olcuNear.join(', ')}; ürün tanımına göre karar ver)` : ''}.`);
  return 'KESİN BİLGİ (sistemdeki resmî listeler):\n- ' + L.join('\n- ');
}
export { dotted as dottedCode };
