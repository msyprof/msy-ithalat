// Sık kullanılan AB direktif ve tüzükleri (ürün formunda seçenek olarak gösterilir).
export const COMMON_DIRECTIVES: { key: string; label: string }[] = [
  { key: '2006/42/EC', label: 'Makine (2006/42/EC, 19.01.2027’ye kadar)' },
  { key: '(EU) 2023/1230', label: 'Makine (EU 2023/1230, 20.01.2027’den itibaren)' },
  { key: '2014/30/EU', label: 'EMC – elektromanyetik uyumluluk (2014/30/EU)' },
  { key: '2014/35/EU', label: 'Alçak gerilim – LVD (2014/35/EU)' },
  { key: '2011/65/EU', label: 'RoHS – tehlikeli maddeler (2011/65/EU)' },
  { key: '2000/14/EC', label: 'Açık alan ekipmanı gürültüsü (2000/14/EC)' },
  { key: '(EU) 2016/1628', label: 'Motor emisyonu – yol dışı makineler (EU 2016/1628)' },
  { key: '(EU) 2023/1542', label: 'Pil ve akü tüzüğü (EU 2023/1542)' },
  { key: '2014/53/EU', label: 'Telsiz ekipmanı – RED (2014/53/EU)' },
];
// "2006/42/EC", "Directive 2014/30/EU", "(EU) 2016/1628" → "2006/42" / "2016/1628"
export const dirKey = (d: string) => d.match(/(\d{4})\s*\/\s*(\d{1,4})/)?.slice(1, 3).join('/') ?? String(d).toUpperCase().replace(/\s+/g, '');
