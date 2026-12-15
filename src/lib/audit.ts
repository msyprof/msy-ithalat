import 'server-only';
import { sql } from './db';

export const ACTION_LABELS: Record<string, string> = {
  kurulum: 'İlk yönetici hesabı oluşturuldu',
  sifre_dogru_kod_gonderildi: 'Şifre doğru, e-posta kodu gönderildi',
  kod_yeniden_gonderildi: 'Doğrulama kodu yeniden gönderildi',
  giris: 'Giriş yapıldı (e-posta kodu doğrulandı)',
  giris_basarisiz: 'Başarısız giriş denemesi',
  kod_hatali: 'Hatalı doğrulama kodu',
  hesap_kilitlendi: 'Hesap 15 dakika kilitlendi',
  cikis: 'Çıkış yapıldı',
  oturum_zaman_asimi: 'Oturum işlemsizlik nedeniyle kapandı',
  oturum_kapatildi: 'Bir oturum uzaktan kapatıldı',
  sifre_sifirlama_istendi: 'Şifre sıfırlama bağlantısı istendi',
  sifre_sifirlandi: 'Şifre sıfırlandı',
  sifre_degistirildi: 'Şifre değiştirildi',
  yetkisiz_erisim: 'Yetkisiz sayfaya erişim denemesi',
};

export async function audit(action: string, o: { userId?: string | null; email?: string | null; detail?: Record<string, unknown>; ip?: string | null; ua?: string | null } = {}) {
  try {
    await sql`insert into audit_log (user_id, user_email, action, detail, ip, user_agent)
      values (${o.userId ?? null}, ${o.email ?? null}, ${action}, ${sql.json((o.detail ?? {}) as never)}, ${o.ip ?? null}, ${o.ua?.slice(0, 300) ?? null})`;
  } catch (e) {
    console.error('İşlem kaydı yazılamadı', e);
  }
}
