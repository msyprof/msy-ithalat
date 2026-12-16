/** Türkçe ve İngilizce yazılmış sayıları güvenle okur.
 *  - "6,5" ve "6.5" → 6.5   (tek ayırıcı ondalık sayılır)
 *  - "1.250,50" ve "1,250.50" → 1250.5   (ikisi birden varsa sondaki ondalıktır)
 *  - "1.250.000" → 1250000   (birden çok aynı ayırıcı binliktir)
 *  - money: true ise "13.500" gibi tam 3 haneli tek nokta binlik sayılır (13500). Ağırlık/kur gibi alanlarda money kullanılmaz.
 *  Okunamazsa NaN döner; boşsa null. */
export function parseNum(raw: unknown, opts: { money?: boolean } = {}): number | null {
  let v = String(raw ?? '').trim().replace(/[\s $₺€]|usd|tl|kg|adet/gi, '');
  if (v === '') return null;
  const lastC = v.lastIndexOf(','), lastD = v.lastIndexOf('.');
  const nc = (v.match(/,/g) || []).length, nd = (v.match(/\./g) || []).length;
  if (nc && nd) { const dec = lastC > lastD ? ',' : '.'; v = v.split(dec === ',' ? '.' : ',').join(''); if (dec === ',') v = v.replace(',', '.'); }
  else if (nc) v = nc > 1 ? v.replace(/,/g, '') : v.replace(',', '.');
  else if (nd > 1) v = v.replace(/\./g, '');
  else if (nd === 1 && opts.money && /^-?\d{1,3}\.\d{3}$/.test(v)) v = v.replace('.', '');
  return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : NaN;
}
