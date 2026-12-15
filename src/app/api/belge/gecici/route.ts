// Yalnızca geliştirme (yerel depo) için: tarayıcının imzalı adrese geçici dosya yüklemesi. Canlıda R2 kullanılır.
import { verifyLocalUpload, putLocalTmp, storageMode, MAX_UPLOAD } from '@/lib/storage';
export async function PUT(req: Request) {
  if (storageMode() !== 'yerel') return new Response(null, { status: 404 });
  const u = new URL(req.url);
  const k = u.searchParams.get('k') ?? '', e = u.searchParams.get('e') ?? '', s = u.searchParams.get('s') ?? '';
  if (!k.startsWith('tmp/') || !verifyLocalUpload(k, e, s)) return new Response('imza geçersiz', { status: 403 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length > MAX_UPLOAD) return new Response('dosya çok büyük', { status: 413 });
  await putLocalTmp(k, body);
  return new Response(null, { status: 200 });
}
