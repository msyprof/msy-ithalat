-- Maliyet kalemleri: sabit 8 kutu yerine istenen sayıda masraf satırı (navlun, TSE, vergi, antrepo, yükleme-boşaltma...).
alter table msy.import_costs add column if not exists lines jsonb not null default '[]'::jsonb;

-- Eski kutulara girilmiş tutarları satırlara aktar (yalnızca bir kez; satırı boş olan kayıtlar için).
update msy.import_costs c set lines = coalesce((
  select jsonb_agg(x) from (values
    ('navlun',    'Navlun (gemi)',            c.freight_usd,   'USD'),
    ('sigorta',   'Sigorta',                  c.insurance_usd, 'USD'),
    ('banka',     'Banka / transfer masrafı', c.bank_usd,      'USD'),
    ('vergi',     'Gümrük vergileri',         c.duty_try,      'TRY'),
    ('musavir',   'Gümrük müşaviri ücreti',   c.broker_try,    'TRY'),
    ('nakliye',   'Yurt içi nakliye',         c.transport_try, 'TRY'),
    ('antrepo',   'Ardiye ve diğer',          c.other_try,     'TRY')
  ) v(cat, descr, amount, cur)
  cross join lateral (select jsonb_build_object('cat', v.cat, 'desc', '', 'amount', v.amount, 'cur', v.cur, 'include', true) as x) j
  where v.amount > 0), '[]'::jsonb)
where c.lines = '[]'::jsonb;
