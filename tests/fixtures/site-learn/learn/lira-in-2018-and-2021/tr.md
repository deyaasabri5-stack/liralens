---
# Reviewed copy for the fixture build only (Story 6.7): the same text as src/content/learn, marked reviewed
# only so the e2e fixture build publishes it, with each #page-event-{id} swapped for a fixture Event
# (tests/unit/learn-articles.test.ts EVENT_MAP). The real Article stays unreviewed.
title: "2018 ve 2021'de liraya ne oldu?"
description: "Liranın yakın geçmişteki büyük iki döneminin sade ve kaynaklı anlatımı: ne oldu, ne zaman oldu ve merkez bankası ne yaptı."
factChecked: true
languageReviewed: true
---

Lira son yıllarda özellikle büyük iki dönem yaşadı: biri 2018 yazında, diğeri 2021 sonunda. Bu yazı, her birinde ne olduğunu tarihleri ve kaynaklarıyla anlatır. Liranın bundan sonra nereye gideceğini söylemez.

İki terim sık geçiyor. Politika faizi, Türkiye Cumhuriyet Merkez Bankası'nın (TCMB) belirlediği ana faiz oranıdır; 2018 ortasından itibaren bu, bir hafta vadeli repo faiziydi, yani [TCMB'nin bankalara bir hafta vadeyle borç verdiği faiz](#src-tcmb-annual-report-2018). Yıllık enflasyon, tüketici fiyatlarının bir önceki yılın aynı ayına göre ne kadar arttığıdır; Türkiye İstatistik Kurumu (TÜİK) tarafından ölçülür ve [TCMB'nin tüketici fiyatları sayfasında yayımlanır](#src-tcmb-consumer-prices).

## Sürpriz ve beklentiler

Bir merkez bankası kararından önce ekonomistler tahminlerini açıklar. Bir kararı okumanın yararlı bir yolu, onu bu tahminlerle karşılaştırmaktır: Karar beklenenden büyük mü, küçük mü, yoksa yaklaşık aynı mı? Aşağıdaki iki dönemde de tahminlerden büyük çıkan kararlar ve tahminle örtüşen bir karar var. Burada aktarılan tahminler, haber ajanslarının ekonomistlerle yaptığı anketlerden gelir.

## 2018: yaz boyunca süren baskı

Mayıs 2018'de lira zaten baskı altındaydı. 23 Mayıs'ta ABD doları [yaklaşık 4,93 lira ile rekor düzeye çıktı](#src-anadolu-2018-05). O akşam TCMB olağan takvimi dışında toplandı ve yüksek enflasyonu ve enflasyon beklentilerini gerekçe göstererek [Geç Likidite Penceresi borç verme faizini %13,5'ten %16,5'e yükseltti](#src-tcmb-rates-2018-18); açıklamanın ardından [dolar 4,60 liranın altına indi](#src-anadolu-2018-05). Yine Mayıs 2018'de TCMB, [para politikası çerçevesini sadeleştirerek bankaları bir hafta vadeli repo faiziyle fonlamaya başladı](#src-tcmb-annual-report-2018). Bu yazının devamında "politika faizi", bu bir hafta vadeli repo faizi anlamına gelir.

Ağustos 2018'de Türkiye ile ABD, [Türkiye'de tutulan ABD'li bir papaz nedeniyle zaten anlaşmazlık içindeydi](#src-aljazeera-2018-08). 10 Ağustos Cuma günü ABD, [Türkiye'den gelen çelik ve alüminyuma uyguladığı gümrük vergilerini iki katına çıkardı](#src-aljazeera-2018-08). Lira o gün [dolar karşısında yaklaşık %14 değer kaybederek dolar başına 6,51 liraya geriledi](#src-ap-2018-08). 13 Ağustos Pazartesi günü TCMB, [bankalara ihtiyaç duydukları tüm Türk lirası likiditesini sağlayacağını açıkladı ve döviz fonlamasına erişimlerini kolaylaştırdı](#src-tcmb-markets-2018-31). Ayrıntılar için [Ağustos 2018 dönemi](#page-event-2022-03-fixture-euro-move) hakkındaki olay özetimize bakabilirsiniz.

Sonraki aylarda fiyatlar hızla arttı. Yıllık enflasyon [Ağustos 2018'de %17,90, Eylül'de %24,52 ve Ekim'de %25,24 oldu](#src-tcmb-consumer-prices).

TCMB 13 Eylül 2018'de, güçlü bir parasal sıkılaştırma olarak nitelediği kararla [politika faizini %17,75'ten %24'e yükseltti](#src-tcmb-rates-2018-38). Bu bir sürprizdi: o hafta ankete katılan ekonomistler [medyanı 4,25 puan olan daha küçük bir artış bekliyordu](#src-anadolu-2018-09), gerçekleşen artış ise 6,25 puandı. Kararın ardından [lira %3,4 değer kazanarak dolar başına 6,18'e geldi](#src-ap-2018-09). [Eylül 2018 faiz kararı](#page-event-2023-06-fixture-rate-decision) hakkındaki olay özetine bakabilirsiniz.

## 2021: başkan değişikliği, ardından faiz indirimleri

TCMB 18 Mart 2021'de [politika faizini %17'den %19'a yükseltti](#src-tcmb-rates-2021-13). Ankete katılan ekonomistlerin medyan tahmini [bir puanlık artıştı](#src-anadolu-2021-03); yani bu artış da beklenenden büyüktü. İki gün sonra Resmî Gazete'de yayımlanan bir Cumhurbaşkanı kararıyla [başkan görevden alındı ve yerine yeni bir başkan atandı](#src-resmi-gazete-2021-152). 22 Mart Pazartesi günü lira, [Cuma günkü 7,2185 düzeyinden dolar başına 8,4850'ye kadar değer kaybetti](#src-aljazeera-2021-03).

TCMB Eylül ile Aralık 2021 arasında, enflasyon yükselirken [politika faizini toplam 5 puan](#src-tcmb-annual-report-2021), [%19'dan %14'e indirdi](#src-imf-turkiye-2022). 18 Kasım'da faizi %16'dan %15'e indirdi. Bu indirim [ankete katılan ekonomistlerin medyan tahminiyle örtüşüyordu](#src-hurriyet-2021-11); yine de lira o gün [%4,1'e kadar değer kaybederek dolar başına 11,0877'ye geriledi](#src-aljazeera-2021-11). Yani beklenen bir karar da büyük bir hareketle birlikte gelebilir: bu, [arka arkaya üçüncü indirimdi ve Eylül'den bu yana toplam indirim 4 puana ulaşmıştı](#src-aljazeera-2021-11). [Kasım 2021 faiz indirimi](#page-event-2025-03-fixture-rate-decision) hakkındaki olay özetine bakabilirsiniz.

Yıllık enflasyon [Eylül 2021'deki %19,58'den Kasım'da %21,31'e, Aralık'ta da %36,08'e yükseldi](#src-tcmb-consumer-prices). Faizler enflasyonun belirgin biçimde altında olduğu için reel faizler (faizden enflasyonun çıkarılmasıyla bulunan oran) negatifti. IMF daha sonra [derin negatif reel faizlerin lira cinsinden tasarrufu caydırdığını ve lira üzerindeki baskıyı artırdığını](#src-imf-turkiye-2022) yazdı.

20 Aralık 2021'de lira, [dolar başına yaklaşık 18,36 ile tüm zamanların en düşük düzeyine indi](#src-aljazeera-2021-12). O akşam [Cumhurbaşkanı Erdoğan, liranın değer kaybı mevduat faizini aşarsa farkın lira mevduatı sahiplerine ödeneceğini açıkladı](#src-aljazeera-2021-12); ertesi gün Resmî Gazete'de yayımlanan bir tebliğ, [döviz mevduatını 3, 6 veya 12 ay vadeli lira mevduatına çevirenlere sağlanacak desteği belirledi](#src-resmi-gazete-2021-14). 21 Aralık sabahı [lira dolar başına yaklaşık 11,09 düzeyindeydi; ardından bu kazancın bir kısmını geri verdi](#src-aljazeera-2021-12). [Aralık 2021 mevduat düzenlemesi](#page-event-2025-03-fixture-other) hakkındaki olay özetine bakabilirsiniz.

## Verilerde görmek

İki dönem de [USD/TRY sayfasında](#page-currency-usd) görülebilir; bu sayfadaki geçmiş grafiği, kaydettiğimiz olayları işaretler. Her olay özeti kendi kaynaklarını listeler. Lira Lens, resmî kaynakların ve haberlerin aktardığı şekliyle ne olduğunu ve neden olduğunu gösterir; liranın ne yapacağını tahmin etmez.
