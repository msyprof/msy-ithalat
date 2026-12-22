import type { Perm } from './roles';
export type Mod = { slug: string; label: string; grp: string; perm: Perm; stage?: number; desc?: string };
export const MODULES: Mod[] = [
  { slug: '', label: 'Panel', grp: 'Genel', perm: 'panel' },
  { slug: 'radar', label: 'Ekonomik radar', grp: 'Genel', perm: 'radar', desc: 'Döviz, mevzuat, Çin, navlun gelişmeleri ve ithalat dosyalarına etkisi.' },
  { slug: 'dosyalar', label: 'İthalat dosyaları', grp: 'Genel', perm: 'dosya', desc: 'İthalat dosyaları, durum akışı ve sevkiyat takibi.' },
  { slug: 'belgeler', label: 'Belge arşivi', grp: 'Belgeler', perm: 'belge', desc: 'Belge yükleme, “yüklenmesi gereken belgeler” listesi ve güvenli arşiv.' },
  { slug: 'kontrol', label: 'Belge kontrolü', grp: 'Belgeler', perm: 'belge', desc: 'Proforma, CI, Packing List ve B/L karşılaştırması.' },
  { slug: 'uygunluk', label: 'Sertifika ve etiket', grp: 'Belgeler', perm: 'belge', desc: 'CE, EMC, LVD, RoHS, test raporları ve etiket kontrolü.' },
  { slug: 'tedarikciler', label: 'Tedarikçiler', grp: 'Kayıtlar', perm: 'tedarikci', desc: 'Tedarikçi kartları ve cari bakiye.' },
  { slug: 'urunler', label: 'Ürünler', grp: 'Kayıtlar', perm: 'urun', desc: 'Model, GTİP, ağırlık ve sertifika kayıtları.' },
  { slug: 'gumruk', label: 'Gümrük ve GTİP', grp: 'Kayıtlar', perm: 'gumruk', desc: 'Gümrük aşamaları, beyanname ve masraflar.' },
  { slug: 'odemeler', label: 'Ödemeler', grp: 'Finans', perm: 'odeme', desc: '%30 kapora / %70 bakiye planı, dekontlar, tedarikçi bakiyesi.' },
  { slug: 'maliyet', label: 'Maliyet ve rapor', grp: 'Finans', perm: 'maliyet', desc: 'Ürün başına geliş maliyeti, Excel/PDF raporlar.' },
  { slug: 'aktarim', label: 'Eski kayıt aktarımı', grp: 'Sistem', perm: 'aktarim', desc: 'Bilgisayarınızdaki eski belgelerin salt okuma izniyle aktarımı.' },
  { slug: 'yapay-zeka', label: 'Yapay zekâ maliyeti', grp: 'Sistem', perm: 'yapayzeka', desc: 'Belge okuma, GTİP, yükümlülük ve radar işlerinin harcaması; aylık bütçe.' },
  { slug: 'guvenlik', label: 'Güvenlik ve yedek', grp: 'Sistem', perm: 'guvenlik' },
  { slug: 'kullanicilar', label: 'Kullanıcılar ve roller', grp: 'Sistem', perm: 'kullanici' },
];
