'use client';
import { useEffect, useRef } from 'react';
// Açılış kaydı tarayıcıdan yapılır: WeChat gibi uygulamaların bağlantı önizlemesi "açıldı" sayılmaz.
export default function Ac({ run }: { run: () => Promise<void> }) { const r = useRef(false); useEffect(() => { if (!r.current) { r.current = true; run().catch(() => {}); } }, [run]); return null; }
