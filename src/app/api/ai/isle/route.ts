import { getSession } from '@/lib/auth';
import { can } from '@/lib/roles';
import { processDocument } from '@/lib/docs';

export const maxDuration = 60;

export async function POST(req: Request) {
  const origin = req.headers.get('origin'), host = req.headers.get('host');
  if (!origin || !host || new URL(origin).host !== host) return new Response(null, { status: 403 });
  const { user } = await getSession();
  if (!user || !can(user.role, 'belge')) return new Response(null, { status: 401 });
  const { id } = await req.json().catch(() => ({}));
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 400 });
  const r = await processDocument(id, user);
  return Response.json(r);
}
