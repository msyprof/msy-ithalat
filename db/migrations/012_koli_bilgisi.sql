-- Ürün kartında koli bilgisi: konteyner fizibilitesinde otomatik kullanılır.
alter table msy.products add column if not exists carton_dims text;        -- ör. "105×36×40" (cm)
alter table msy.products add column if not exists carton_kg numeric(10,3);  -- koli brüt ağırlığı
