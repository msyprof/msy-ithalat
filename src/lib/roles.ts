export type Role = 'yonetici' | 'ithalat' | 'muhasebe' | 'izleyici';
export type Perm = 'panel' | 'dosya' | 'belge' | 'tedarikci' | 'urun' | 'gumruk' | 'odeme' | 'maliyet' | 'aktarim' | 'guvenlik' | 'kullanici' | 'radar' | 'yapayzeka';

export const ROLE_LABELS: Record<Role, string> = {
  yonetici: 'Yönetici', ithalat: 'İthalat sorumlusu', muhasebe: 'Muhasebe', izleyici: 'İzleyici',
};

// Hangi rol neyi görebilir. Şimdilik tek kullanıcı (Yönetici) var; diğer roller ileride açılacak.
export const ROLE_PERMS: Record<Role, Perm[] | '*'> = {
  yonetici: '*',
  ithalat: ['panel', 'dosya', 'belge', 'tedarikci', 'urun', 'gumruk', 'guvenlik'],
  muhasebe: ['panel', 'dosya', 'odeme', 'maliyet', 'guvenlik'],
  izleyici: ['panel', 'dosya', 'guvenlik'],
};

export const can = (role: Role, p: Perm) => ROLE_PERMS[role] === '*' || (ROLE_PERMS[role] as Perm[]).includes(p);
