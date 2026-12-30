// Ekonomik radar taraması (arka plan fonksiyonu, 15 dakikaya kadar çalışabilir).
// Yalnızca imzalı istekle çalışır: her sabahki zamanlayıcı ya da Radar sayfasındaki “Şimdi tara” düğmesi.
import { runRadar, verifyRadar } from '../../src/lib/radar';
import { runOto, trial } from '../../src/lib/oto-mevzuat';

export default async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  const { day, sig, skipNews, devam, dene } = await req.json().catch(() => ({}));
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Math.abs(Date.now() - Date.parse(day)) > 2 * 864e5 || !verifyRadar(day, sig)) return new Response(null, { status: 403 });
  if (typeof dene === 'string' && /^\d{4}\/\d{1,2}$/.test(dene)) { await trial(dene); return new Response(null, { status: 202 }); }
  const tur = Number(devam) || 0;
  const kalan = tur ? await runOto([], Date.now() + 10 * 60_000, false) : (await runRadar({ skipNews: !!skipNews })).kalan ?? 0;
  // Uzun listeler tek çalışmaya sığmazsa kaldığı yerden sürer (en fazla 6 tur)
  if (kalan && tur < 6) await fetch(new URL(req.url).origin + '/.netlify/functions/radar-background', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ day, sig, devam: tur + 1 }) }).catch(() => null);
  return new Response(null, { status: 202 });
};
