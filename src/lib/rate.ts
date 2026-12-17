// Önlem tutarı metnini sayıya çevirir (istemci ve sunucuda kullanılır; veritabanına bağlı değil).
export type ParsedRate = { pct?: number; usd?: number; per?: 'kg' | 'ton' | 'adet' | 'm2' | 'm3' | 'cift' };

/** "%22,56-32,96" → {pct:32.96}; "0,65 $/kg - 1,35 $/kg" → {usd:1.35, per:'kg'}. Aralıkta en yüksek (diğer firmalar) oran alınır. */
export function parseRate(t: string | null | undefined): ParsedRate | null {
  if (!t) return null;
  const s = String(t).replace(/\(.*?(Azami|azami).*?\)/g, '');
  const nums = (x: string) => (x.match(/\d+(?:[.,]\d+)*/g) ?? []).map(v => Number(/,\d{1,3}$/.test(v) || (v.includes(',') && !v.includes('.')) ? v.replace(/\./g, '').replace(',', '.') : (/^\d{1,3}(\.\d{3})+$/.test(v) ? v.replace(/\./g, '') : v))).filter(Number.isFinite);
  const per = /\/\s*(kg|kilogram)/i.test(s) ? 'kg' : /\/\s*ton/i.test(s) ? 'ton' : /\/\s*adet/i.test(s) ? 'adet' : /\/\s*m2|\/\s*m²/i.test(s) ? 'm2' : /\/\s*m3/i.test(s) ? 'm3' : /\/\s*çift/i.test(s) ? 'cift' : null;
  // Birden çok dönem yazıyorsa (korunma), bugünün dönemini seç
  let part = s;
  const periods = [...s.matchAll(/([^;()]*?)\((\d{1,2})[./](\d{1,2})[./](\d{4})\s*-\s*(\d{1,2})[./](\d{1,2})[./](\d{4})\)/g)];
  if (periods.length) {
    const now = Date.now();
    const cur = periods.find(p => new Date(+p[4], +p[3] - 1, +p[2]).getTime() <= now && now <= new Date(+p[7], +p[6] - 1, +p[5], 23, 59).getTime()) ?? periods[periods.length - 1];
    part = cur[1];
  }
  const v = nums(part.replace(/\(.*?\)/g, ''));
  if (!v.length) return null;
  const max = Math.max(...v);
  if (per) return { usd: max, per };
  if (/%/.test(part) || max < 100) return { pct: max };
  return null;
}

