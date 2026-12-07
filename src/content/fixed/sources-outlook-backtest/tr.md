---
# Agent-written draft: a human must fact-check and language-review it before it publishes.
factChecked: false
languageReviewed: false
---

Bir bant gösterilmeden önce, geçmişte nasıl sonuç vereceğini kontrol ederiz. Test dönemleri şunlardır: {testPeriods}. Bir dönemdeki her işlem günü için bandı yalnızca o güne kadarki verilerle kurarız; sonrasındaki hiçbir veriyi kullanmayız. Ardından vadenin işlem günü sayısı kadar sonraki kura bakarız. Kur, sınırlar dâhil bandın içinde kaldıysa o gün isabet sayılır. İsabet oranı, test edilen günlerden isabet olanların payıdır.

### Kurallar

Bir test dönemi, isabet oranı {passMin} ile {passMax} arasındaysa geçer; iki sınır da dâhildir. Hedef {target} düzeyidir. {passMax} düzeyinin üzerindeki bir isabet oranı da geçemez: bu, bandın çok geniş olduğunu ve az şey söylediğini gösterir. Hedef, geçmişteki bantların nasıl sonuç vereceğinin bir kontrolüdür; gelecek için bir söz ya da olasılık değildir.

- Bütün test dönemleri geçerse bant gösterilir: "{passed}".
- Bir dönem geçemezse test, yalnızca en yakın {recentWindow} işlem günüyle bir kez daha yapılır. Bu kez bütün dönemler geçerse bant bu daha kısa pencereyle gösterilir: "{passed}".
- Bir dönem yine geçemezse ve standart testte herhangi bir dönem {heldBelow} düzeyinin altındaysa ya da test edilemediyse, o süre için bant hiç gösterilmez: "{held}". Güncel bir bant için yeterli geçmiş hareket ya da ayrı dönem olmadığında da aynısı olur (Görünüm bantları bölümüne bakın).
- Bir dönemin yine geçemediği diğer bütün durumlarda bant bir uyarıyla gösterilir; geçemeyen dönemler ve isabet oranları açıkça belirtilir: "{caution}".

Aşağıdaki tablolar, geçemeyenler ve yeniden deneme dâhil her testi gösterir.

### Bir isabet oranı ne kadar kanıta dayanır

Yan yana test günlerinin ilerisi büyük ölçüde ortaktır; bu yüzden sonuçları birbirinden bağımsız değildir. Bir isabet oranı, test edilen gün sayısına değil, yaklaşık olarak "{separateColumn}" sütununda gösterilen sayıda ayrı sonuca dayanır. {longestHorizon} işlem günü için bu sayı küçük olabilir; bu yüzden tek bir olağandışı dönem isabet oranını çok değiştirebilir.
