// Netlify arka plan fonksiyonu (15 dakikaya kadar çalışabilir). Uygulama işi veritabanına yazar ve buraya imzalı iş numarasını gönderir.
import { runJob, verifyJob } from '../../src/lib/jobs';

export default async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  const { id, sig } = await req.json().catch(() => ({}));
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id) || !verifyJob(id, sig)) return new Response(null, { status: 403 });
  await runJob(id);
  return new Response(null, { status: 202 });
};
