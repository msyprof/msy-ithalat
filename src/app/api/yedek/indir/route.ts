// En son tam yedeği indirir. Yalnızca yönetici; her indirme işlem kaydına yazılır.
import { getSession } from '@/lib/auth';
import { latestFullBackup, fullBackupUrl } from '@/lib/backup';
import { audit } from '@/lib/audit';
import { clientInfo } from '@/lib/request';

export async function GET(req: Request) {
  const { user } = await getSession();
  if (!user) return Response.redirect(new URL('/giris', req.url), 303);
  const { ip, ua } = await clientInfo();
  if (user.role !== 'yonetici') {
    await audit('yetkisiz_erisim', { userId: user.id, email: user.email, ip, ua, detail: { alan: 'yedek_indir' } });
    return new Response('Yedeği yalnızca yönetici indirebilir.', { status: 403 });
  }
  try {
    const b = await latestFullBackup();
    if (!b) return new Response('Henüz indirilebilir bir tam yedek yok.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const url = await fullBackupUrl(b.id);
    await audit('yedek_indirildi', { userId: user.id, email: user.email, ip, ua, detail: { yedek_tarihi: b.createdAt, boyut: b.bytes } });
    return new Response(null, { status: 303, headers: { Location: url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  } catch (e) {
    console.error('yedek indirme', e);
    return new Response('Yedek şu an indirilemiyor. Biraz sonra tekrar deneyin.', { status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}
