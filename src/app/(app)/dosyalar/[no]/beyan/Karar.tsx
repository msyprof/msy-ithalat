'use client';
import ActionForm from '@/components/ActionForm';
import { decide } from '@/app/(app)/kontrol/actions';
export default function Karar({ no, k, geri, label }: { no: string; k: string; geri?: boolean; label: string }) {
  return <ActionForm action={decide}><input type="hidden" name="no" value={no} /><input type="hidden" name="key" value={k} /><input type="hidden" name="decision" value={geri ? '' : 'kabul'} /><button className="btn sm">{label}</button></ActionForm>;
}
