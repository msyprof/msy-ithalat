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
  tedarikci_eklendi: 'Tedarikçi eklendi', tedarikci_guncellendi: 'Tedarikçi güncellendi',
  urun_eklendi: 'Ürün eklendi', urun_guncellendi: 'Ürün güncellendi',
  dosya_olusturuldu: 'İthalat dosyası oluşturuldu', dosya_guncellendi: 'İthalat dosyası güncellendi',
  durum_degisti: 'Dosya durumu değişti', proforma_okundu: 'Proforma okundu (yeni dosya)', belge_onceki_dosyadan: 'Belge önceki dosyadan alındı', belge_kaleme_baglandi: 'Belge kaleme bağlandı', urun_otomatik: 'Kalemler ürün kaydına alındı', ai_bakiye_guncellendi: 'Yapay zekâ bakiyesi güncellendi', kalem_guncellendi: 'Ürün kalemleri güncellendi', beyan_taslagi_kaydedildi: 'Uygunluk beyanı taslağı kaydedildi', yedek_denemesi_baslatildi: 'Yedek denemesi başlatıldı', belge_tamamlama_baslatildi: 'Eksik belgeler yedekten tamamlanıyor', geri_yukleme_kodu_istendi: 'Geri yükleme kodu istendi', geri_yukleme_kodu_hatali: 'Geri yükleme kodu hatalı', geri_yukleme_baslatildi: 'Yedekten geri yükleme başlatıldı', yedekten_geri_yuklendi: 'Veritabanı yedekten geri yüklendi', anahtar_listesi_isaretlendi: 'Anahtar kontrol listesi güncellendi', musavir_paketi_indirildi: 'Müşavir belge paketi indirildi', radar_tarama_baslatildi: 'Ekonomik radar taraması başlatıldı', radar_ayar_guncellendi: 'Yapay zekâ bütçesi güncellendi', navlun_teklifi_eklendi: 'Navlun teklifi eklendi', navlun_teklifi_silindi: 'Navlun teklifi silindi', radar_uyari_goruldu: 'Radar uyarısı görüldü olarak işaretlendi',
  imza_linki_olusturuldu: 'Fabrika imza bağlantısı oluşturuldu', imza_linki_iptal: 'Fabrika imza bağlantısı iptal edildi', imza_linki_acildi: 'Fabrika imza bağlantısını ilk kez açtı', imza_linki_yuklendi: 'Fabrika imzalı declaration yükledi', beyan_pdf: 'İmzasız declaration PDF indirildi',
  okuma_tamamlandi: 'Belgenin eksik bilgileri yeniden okundu',
  etiket_ayrildi: 'Fotoğraftaki etiketler modellere ayrıldı',
  belge_yuklendi: 'Belge yüklendi', belge_goruntulendi: 'Belge açıldı', belge_silindi: 'Belge çöp kutusuna taşındı', belge_geri_alindi: 'Belge çöp kutusundan geri alındı',
  belge_okundu: 'Belge yapay zekâ ile okundu', belge_okunamadi: 'Belge okunamadı', okunan_deger_duzeltildi: 'Okunan değer elle düzeltildi',
  kontrol_karari: 'Tutarsızlık kararı verildi',
  odeme_guncellendi: 'Ödeme güncellendi', odeme_eklendi: 'Ödeme eklendi', maliyet_guncellendi: 'Maliyet bilgileri güncellendi',
  gumruk_guncellendi: 'Gümrük bilgileri güncellendi', rapor_indirildi: 'Rapor indirildi',
  aktarim_yapildi: 'Eski kayıtlar aktarıldı',
  yedek_indirildi: 'Tam yedek indirildi',
  ornek_veriler_silindi: 'Örnek (test) veriler silindi',
  oto_liste_onaylandi: 'Otomatik liste onaylandı', oto_liste_reddedildi: 'Otomatik liste reddedildi', oto_liste_denendi: 'Liste okuma denemesi yapıldı',
  tarife_yuklendi: 'Resmî tarife cetveli yüklendi', vergi_tablosu_yuklendi: 'Vergi oranı tablosu yüklendi', yukumluluk_arastirildi: 'GTİP yükümlülükleri araştırıldı', fotograftan_tanima: 'Ürün fotoğraftan tanındı', gtip_kontrol: 'GTİP kontrolü yapıldı', gtip_onaylandi: 'GTİP onaylandı', gtip_kendi_kodu: 'GTİP: kullanıcı kendi kodunda kaldı (gerekçeli)', tarife_uyarisi_kapatildi: 'Tarife değişikliği uyarısı kapatıldı',
  belge_onaylandi: 'Belge onaylı referans olarak işaretlendi', belge_turu_degisti: 'Belge türü değiştirildi', belge_onayi_kaldirildi: 'Belgenin onaylı referans işareti kaldırıldı',
};

export async function audit(action: string, o: { userId?: string | null; email?: string | null; detail?: Record<string, unknown>; ip?: string | null; ua?: string | null } = {}) {
  try {
    await sql`insert into audit_log (user_id, user_email, action, detail, ip, user_agent)
      values (${o.userId ?? null}, ${o.email ?? null}, ${action}, ${sql.json((o.detail ?? {}) as never)}, ${o.ip ?? null}, ${o.ua?.slice(0, 300) ?? null})`;
  } catch (e) {
    console.error('İşlem kaydı yazılamadı', e);
  }
}
