-- Resmî listelerin ve yönetmeliklerin kendiliğinden güncellenmesi. Var olan listeler silinmez.
alter table msy.ugd_tebligler add column if not exists yururluk date;
create table if not exists msy.oto_yukleme (
  id         serial primary key,
  kind       text not null check (kind in ('ugd', 'gozetim', 'rejim', 'igv', 'tgtc', 'yonetmelik', 'deneme')),
  ref        text not null,                    -- ör. '2027/9', '2023/1230', dosya adı
  title      text not null,
  source_url text not null,
  published  date,
  effective  date,
  status     text not null default 'bekliyor' check (status in ('bekliyor', 'onay', 'hazir', 'yuklendi', 'reddedildi', 'hata')),
  summary    text,
  data       jsonb not null default '{}',
  tries      int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, source_url)
);
create table if not exists msy.mevzuat (
  id         serial primary key,
  konu       text not null,                    -- makine, emc, rohs, lvd...
  no         text,                             -- 2006/42, 2023/1230 (beyanda aranan numara)
  name       text not null,
  rg         text,
  effective  date,
  ends       date,
  source_url text,
  note       text,
  by_ai      boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists mevzuat_konu_no on msy.mevzuat (konu, coalesce(no, ''), coalesce(rg, ''));
insert into msy.mevzuat (konu, no, name, rg, effective, ends, note) values
 ('makine', '2006/42', 'Makina Emniyeti Yönetmeliği (2006/42/AT)', null, null, '2027-01-19', '20.01.2027’de yürürlükten kalkıyor.'),
 ('makine', '2023/1230', 'Makine Emniyeti Yönetmeliği (2023/1230/AB)', 'RG 16.10.2026/33402', '2027-01-20', null, '2006/42/AT’nin yerini alıyor.'),
 ('emc', '2014/30', 'Elektromanyetik Uyumluluk Yönetmeliği (2014/30/AB)', null, null, null, null),
 ('lvd', '2014/35', 'Belirli Gerilim Sınırları İçin Tasarlanan Elektrikli Ekipman Yönetmeliği (2014/35/AB)', null, null, null, 'Akülü alette değil, şarj cihazında ve şebekeyle çalışan üründe.'),
 ('rohs', '2011/65', 'Elektrikli ve elektronik eşyada zararlı madde kısıtlaması (RoHS, 2011/65/AB)', null, null, null, null),
 ('gurultu', '2000/14', 'Açık Alanda Kullanılan Teçhizat Gürültü Emisyonu Yönetmeliği (2000/14/AT)', null, null, null, null),
 ('emisyon', '2016/1628', 'Yol dışı hareketli makine motorları emisyon mevzuatı ((AB) 2016/1628)', null, null, null, null),
 ('pil', null, 'Atık Pil ve Akümülatörlerin Kontrolü Yönetmeliği', 'RG 31.08.2004/25569', null, null, null),
 ('garanti', null, 'Garanti Belgesi Yönetmeliği', 'RG 13.06.2014/29029', null, null, null),
 ('kilavuz', null, 'Tanıtma ve Kullanma Kılavuzu Yönetmeliği', 'RG 13.06.2014/29029', null, null, null),
 ('gekap', null, 'Geri Kazanım Katılım Payına İlişkin Yönetmelik', null, null, null, null)
on conflict do nothing;
