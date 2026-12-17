// Not: Bu dosya Netlify arka plan fonksiyonunda (netlify/functions/ai-job-background) da kullanıldığı için 'server-only' işaretlenmedi; yalnızca sunucuda içe aktarılır.
import postgres from 'postgres';
import { env } from './env';

declare global { var __msyDb: ReturnType<typeof postgres> | undefined }

function make() {
  const url = env.dbUrl;
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  return postgres(url, {
    ssl: local ? false : 'require',
    max: 1,                         // sunucusuz ortam: istek başına tek bağlantı
    idle_timeout: 20,
    prepare: false,                 // Supabase bağlantı havuzu (pooler) ile uyumlu
    connection: { search_path: 'msy', application_name: 'msy-ithalat' },
    onnotice: () => {},
    types: {
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },   // tarihleri saat dilimi kaymadan metin olarak al
    },
  });
}

declare global { var __msyGuard: boolean | undefined }
// Bağlantı düzeyindeki bir veritabanı hatası (ör. havuz geçici olarak kimlik doğrulamayı reddederse) yakalanmamış
// "promise" hatasına dönüşüp tüm sunucu fonksiyonunu çökertmesin: kaydet ve devam et (o istek kendi hatasını gösterir).
if (!globalThis.__msyGuard && typeof process !== 'undefined' && process.on) {
  globalThis.__msyGuard = true;
  process.on('unhandledRejection', e => { console.error('yakalanmamis-hata', e); });
}
export const sql = globalThis.__msyDb ?? (globalThis.__msyDb = make());
