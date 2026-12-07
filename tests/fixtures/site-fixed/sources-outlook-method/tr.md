---
# Fixture copy (Story 7.7) of the agent draft src/content/fixed/sources-outlook-method/tr.md: marked
# reviewed only so the e2e fixture build shows it.
factChecked: true
languageReviewed: true
---

Kimse döviz kurlarını güvenilir biçimde tahmin edemez. Görünüm de bunu denemez. Bir kurun geçmişte belirli sürelerde ne kadar hareket ettiğini, en son kurun çevresine yerleştirerek gösterir. Bu, geçmişteki dalgalanmanın bir tarifidir; bir tahmin ya da olasılık değildir.

### Değişmezlik çizgisi

Değişmezlik çizgisi, en son kurun ileriye doğru düz olarak çizilmiş hâlidir. Kurun aynı kalacağı anlamına gelmez: bantların çevresine yerleştirildiği başlangıç noktasıdır.

### Tarihsel aralık bantları

İşlem günü, TCMB'nin kur yayımladığı gündür. Hafta sonları ve TCMB tatilleri sayılmaz. Bantlar ileriye doğru {horizons} işlem günü için gösterilir.

Bu sürelerin her biri için, TCMB EVDS verisinin son {window} işlem günü içindeki o uzunluktaki bütün hareketleri alırız. Hareket, kurun o kadar işlem günündeki yüzde değişimidir. ECB yedeğiyle doldurulan günler dışarıda bırakılır ve eksik hiçbir gün doldurulmaz. Hareketleri küçükten büyüğe sıralarız. Bandın alt sınırı, geçmiş hareketlerin {lowerPercentile} kadarının ondan küçük kaldığı harekettir; üst sınırı, geçmiş hareketlerin {upperPercentile} kadarının ondan küçük kaldığı harekettir. İki sınır da en son kura yüzde değişim olarak uygulanır.

Hareketler birbiriyle çakışır; bu yüzden hepsi ayrı birer kanıt değildir. Bir bant, yalnızca en az {minSample} geçmiş hareket varsa ve pencere o uzunlukta, birbiriyle çakışmayan en az {minSeparate} ayrı dönem içeriyorsa gösterilir. Aksi hâlde o süre için bant yoktur.

### Lira Sepeti

{basket}. Lirayı tek bir para birimine karşı değil, ABD doları ile avronun bir karışımına karşı gösterir.

Sepet kuru, iki kurun ağırlıklı toplamıdır: {basketFormula}. Yalnızca iki kurun da aynı kaynaktan geldiği tarihlerde hesaplanır. Kurlardan birinin eksik olduğu bir tarih hiçbir zaman doldurulmaz; Sepet'te de orada boşluk kalır.
