// Ekonomik radar taraması (arka plan fonksiyonu, 15 dakikaya kadar çalışabilir).
// Yalnızca imzalı istekle çalışır: her sabahki zamanlayıcı ya da Radar sayfasındaki “Şimdi tara” düğmesi.
import { runRadar, verifyRadar } from '../../src/lib/radar';

export default async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  const { day, sig, skipNews } = await req.json().catch(() => ({}));
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Math.abs(Date.now() - Date.parse(day)) > 2 * 864e5 || !verifyRadar(day, sig)) return new Response(null, { status: 403 });
  await runRadar({ skipNews: !!skipNews });
  return new Response(null, { status: 202 });
};
