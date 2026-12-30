'use client';
import ActionForm from './ActionForm';
import { restoreDoc, trashDoc } from '@/app/(app)/belgeler/actions';
/** Belgeyi çöp kutusuna taşır (kalıcı silmez). Belge başka kalemlerde de kullanılıyorsa önce söyler. */
export default function SilBtn({ id, name, back, others = [], geri }: { id: string; name: string; back: string; others?: string[]; geri?: boolean }) {
  if (geri) return <ActionForm action={restoreDoc}><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /><button className="btn sm">Çöp kutusundan geri al</button></ActionForm>;
  return <ActionForm action={trashDoc} confirm={`“${name}” silinsin mi?${others.length ? ` Bu belge şu kalemlerde de kullanılıyor: ${others.join(', ')}. Hepsinden kalkar.` : ''} Belge çöp kutusuna taşınır, geri alabilirsiniz.`}>
    <input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /><button className="btn sm" aria-label={`${name} sil`}>Sil</button></ActionForm>;
}
