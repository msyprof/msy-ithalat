import type { Perm } from './roles';
export type Mod = { slug: string; label: string; grp: string; perm: Perm; stage?: number; desc?: string };
export const MODULES: Mod[] = [
  { slug: '', label: 'Panel', grp: 'Genel', perm: 'panel' },
  { slug: 'dosyalar', label: 'İthalat dosyaları', grp: 'Genel', perm: 'dosya', stage: 3, desc: 'İthalat dosyaları, durum akışı ve sevkiyat takibi.' },
  { slug: 'belgeler', label: 'Belge arşivi', grp: 'Belgeler', perm: 'belge', stage: 4, desc: 'Belge yükleme, “yüklenmesi gereken belgeler” listesi ve güvenli arşiv.' },
  { slug: 'kontrol', label: 'Belge kontrolü', grp: 'Belgeler', perm: 'belge', stage: 6, desc: 'Proforma, CI, Packing List ve B/L karşılaştırması.' },
  { slug: 'uygunluk', label: 'Sertifika ve etiket', grp: 'Belgeler', perm: 'belge', stage: 7, desc: 'CE, EMC, LVD, RoHS, test raporları ve etiket kontrolü.' },
  { slug: 'tedarikciler', label: 'Tedarikçiler', grp: 'Kayıtlar', perm: 'tedarikci', stage: 3, desc: 'Tedarikçi kartları ve cari bakiye.' },
  { slug: 'urunler', label: 'Ürünler', grp: 'Kayıtlar', perm: 'urun', stage: 3, desc: 'Model, GTİP, ağırlık ve sertifika kayıtları.' },
  { slug: 'gumruk', label: 'Gümrük ve GTİP', grp: 'Kayıtlar', perm: 'gumruk', stage: 8, desc: 'Gümrük aşamaları, beyanname ve masraflar.' },
  { slug: 'odemeler', label: 'Ödemeler', grp: 'Finans', perm: 'odeme', stage: 8, desc: '%30 kapora / %70 bakiye planı, dekontlar, tedarikçi bakiyesi.' },
  { slug: 'maliyet', label: 'Maliyet ve rapor', grp: 'Finans', perm: 'maliyet', stage: 9, desc: 'Ürün başına geliş maliyeti, Excel/PDF raporlar.' },
  { slug: 'aktarim', label: 'Eski kayıt aktarımı', grp: 'Sistem', perm: 'aktarim', stage: 10, desc: 'Bilgisayarınızdaki eski belgelerin salt okuma izniyle aktarımı.' },
  { slug: 'guvenlik', label: 'Güvenlik ve yedek', grp: 'Sistem', perm: 'guvenlik' },
  { slug: 'kullanicilar', label: 'Kullanıcılar ve roller', grp: 'Sistem', perm: 'kullanici' },
];
