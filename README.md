# MSY Professional · İthalat Yönetim Sistemi

Salih Hırdavat web sitesinden ve AKINSOFT'tan tamamen bağımsız, şirket içi ithalat yönetim uygulaması.

## Aşama 2 · Altyapı, giriş ve güvenlik
- Şifre + e-postaya gelen 6 haneli kod ile giriş (10 dk geçerli, tek kullanımlık)
- 5 hatalı denemede 15 dk kilit ve e-posta uyarısı; aynı bağlantıdan 15 dk'da en fazla 20 hata
- 30 dk işlemsizlikte otomatik çıkış (28. dakikada uyarı); en uzun oturum 12 saat
- Şifremi unuttum (30 dk geçerli, tek kullanımlık bağlantı); şifre değişince tüm oturumlar kapanır
- Rol altyapısı: Yönetici, İthalat sorumlusu, Muhasebe, İzleyici (şimdilik yalnızca Yönetici)
- Değiştirilemez ve silinemez işlem kaydı
- Uygulama veritabanına kısıtlı bir rol (msy_app) ile bağlanır; işlem kaydına yalnızca ekleme yapabilir
- Tablolar `msy` şemasında; Supabase'in otomatik web API'sine kapalı
- Güvenlik başlıkları (CSP, HSTS, çerçeve engeli), arama motorlarına kapalı
- AES-256-GCM ile şifreli yedek ve geri yükleme; her gece farklı firmadaki depoya (Cloudflare R2) yükleme

## Klasörler
- `src/app` ekranlar ve sunucu işlemleri · `src/lib` güvenlik ve veritabanı kodu
- `db/migrations` veritabanı yapısı · `scripts` göç, yedek, geri yükleme
- `.github/workflows/gunluk-yedek.yml` gece yedeği

## Kurulum (özet)
1. Supabase projesi (Frankfurt) → `DATABASE_URL` ve `APP_DB_PASSWORD` ile `npm run migrate`
2. Netlify'da ortam değişkenleri: `.env.example` içindekiler
3. `/kurulum` sayfasından `SETUP_TOKEN` ile tek yönetici hesabı oluşturulur; sayfa sonra kapanır
