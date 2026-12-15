import 'server-only';
import { headers } from 'next/headers';

export async function clientInfo() {
  const h = await headers();
  const ip = h.get('x-nf-client-connection-ip') || h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'yerel';
  return { ip, ua: h.get('user-agent') || '' };
}
