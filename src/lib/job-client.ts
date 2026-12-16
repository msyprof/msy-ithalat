// Tarayıcı tarafı: arka plan işinin bitmesini bekler (2,5 sn'de bir sorar, en fazla 5 dakika).
import { pollJob } from '@/app/(app)/gumruk/actions';
export async function waitJob<T>(jobId: string, onTick?: (sec: number) => void): Promise<{ result?: T; error?: string }> {
  const t0 = Date.now();
  for (;;) {
    let r: Awaited<ReturnType<typeof pollJob>>;
    try { r = await pollJob(jobId); } catch { r = { status: 'calisiyor', result: null, error: null }; }
    if (r.status === 'bitti') return { result: r.result as T };
    if (r.status === 'hata') return { error: r.error || 'İşlem başarısız oldu.' };
    const sec = Math.round((Date.now() - t0) / 1000); onTick?.(sec);
    if (sec > 300) return { error: 'İşlem çok uzun sürdü. Tekrar deneyin.' };
    await new Promise(res => setTimeout(res, 2500));
  }
}
