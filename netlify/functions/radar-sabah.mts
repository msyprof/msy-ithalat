// Her sabah 07:00'de (İstanbul) ekonomik radar taramasını başlatır. Asıl iş arka plan fonksiyonunda yapılır.
import { signRadar } from '../../src/lib/radar';
import { todayIst } from '../../src/lib/domain';

export default async () => {
  const day = todayIst();
  const base = (process.env.URL || process.env.APP_URL || '').replace(/\/$/, '');
  const r = await fetch(`${base}/.netlify/functions/radar-background`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ day, sig: signRadar(day) }) });
  console.log('radar-sabah', day, r.status);
  return new Response(null, { status: 200 });
};
export const config = { schedule: '0 4 * * *' };
