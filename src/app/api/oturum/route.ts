import { getSession } from '@/lib/auth';

// Ekranda işlem yapıldığı sürece oturumu canlı tutar (tarayıcıdan birkaç dakikada bir çağrılır).
export async function POST(req: Request) {
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (origin && host && new URL(origin).host !== host) return new Response(null, { status: 403 });
  const { user } = await getSession();
  return new Response(null, { status: user ? 204 : 401 });
}
