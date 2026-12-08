---
# Review record: fact-checked by Claude agents against cited sources, reports in
# _bmad-output/implementation-artifacts/factcheck/; publication approved by Deyaa Sabri (site owner) on 2026-12-08.
# The "Lira strength index" subsection (added after the fact-check report) was checked by Claude
# against src/lib/analytics/liraIndex.ts and src/lib/calculations-view.ts on 2026-12-08.
factChecked: true
languageReviewed: true
---

### Kurlar ve kur tarihleri

Lira Lens'teki her kur, aşağıda anlatılan ECB yedeğiyle doldurulan günler dışında, TCMB'nin o kur tarihine ait gösterge niteliğindeki döviz alış kurundan alınır. Türetilmiş kurlar bu kurlardan hesaplanır. Kur tarihi, kuru yayımlayan TCMB bülteninin tarihidir; TCMB bu bülteni o günün öğleden sonrasında açıklar. Kur tarihi hiçbir zaman sayfayı açtığınız an değildir.

Geçmiş veriler, {firstDate} tarihinden itibaren yeni Türk lirasını kapsar. TCMB'nin daha sonra yayımlamaya başladığı bir para birimi, ilk TCMB bülteniyle başlar. Hafta sonları ve tatil günlerinde kur yoktur: bu günler boşluk olarak kalır ve hiçbir zaman doldurulmaz. Günlük değişim, bir kuru bir önceki yayımlanmış kur tarihinin kuruyla karşılaştırır. İki kur farklı kaynaklardan geliyorsa değişim gösterilmez.

Değerler {storedDecimals} ondalık basamağa yuvarlanarak saklanır. Kurlar {rateDecimals}, tutarlar {amountDecimals} ondalık basamakla gösterilir: yalnızca gösterilirken daha fazla yuvarlanır.

### Türetilmiş kurlar

TCMB'nin yayımladığı her para birimi, USD/TRY, EUR/TRY ve GBP/TRY dâhil, doğrudan TCMB EVDS'den alınır. Para birimi ABD dolarına sabitlenmiş olsa bile bunlar türetilmiş kur değildir.

Türetilmiş kur, başka kurlardan hesaplanan kurdur. TCMB'nin yayımlamadığı birkaç para birimi sabit kura bağlıdır: merkez bankaları bunları bir ABD doları karşılığında sabit bir miktarda tutar. Bu yüzden kurları, USD/TRY kurunun bu miktara bölünmesiyle bulunur. Böyle bir kurun altında şu not yer alır: {pegCaption}

Sabit kura bağlı bir kur, hesaplandığı USD/TRY kurunun kur tarihini ve kaynağını alır. O USD/TRY kuru TCMB EVDS verisiyse bu kur da TCMB EVDS verisidir; ECB yedeğiyle doldurulan günlerde ise ECB'ye dayalıdır. Tabloda henüz doğrulanmadığı belirtilen bir sabit kur da kullanılır.

{pegTable}

Türk lirası dışındaki iki para birimi arasındaki çeviri, lira üzerinden hesaplanır: X/TRY ÷ Y/TRY. İki tarafın kur tarihleri ve kaynakları farklı olabilir.

### Kurlar ne zaman güncelliğini yitirmiş sayılır

Kaçırılmış yayım günü, en son kur tarihinden sonra gelen ve o kaynağın kendi takviminde tatil olmayan bir hafta içi günüdür. Bugün, ancak İstanbul saatiyle {publishCutoff} geçtikten sonra sayılır.

TCMB yayım günlerini kaçırdığında bazı kurlar Avrupa Merkez Bankasının (ECB) avro referans kurlarından doldurulur. Yalnızca TCMB'nin kaçırdığı ve aynı zamanda ECB iş günü (TARGET takvimi) olan günler doldurulur. TCMB EVDS bir günü yayımladığında, o günün ECB verisinin yerini EVDS verisi alır. Tabloda her para biriminin yedeği gösterilir.

{ecbTable}

Kullanılan kaynağın {staleAfterMissedDays} veya daha fazla yayım günü kaçırıldığında kurlarda "güncel olmayabilir" uyarısı gösterilir. Kullanılan kaynak, en son kur tarihine sahip olan kaynaktır.

### Büyük hareketler

Bir günlük değişim, o paritenin {firstDate} tarihinden bu yana sayılan günlük değişimlerinin {largeMovePercentile} kadarından büyükse büyük hareket sayılır. Önemli olan değişimin yönü değil, büyüklüğüdür.

Bir günlük değişim, yalnızca iki günün verisi de TCMB EVDS verisiyse sayılır. ECB'den doldurulan günler hesaba katılmaz. Bir paritenin {minChanges} sayılan değişimi olana kadar büyük hareketi olmaz. Eşik, yeni veriler geldikçe yeniden hesaplanır.

Bir olay işareti, aynı kur tarihine sahipse ve ya liranın geneliyle ilgiliyse ya da o pariteyi adıyla anıyorsa bir büyük hareketi açıklar. Eşleşen bir olay yoksa sitede şu yazar: {noExplanation} Hiçbir zaman tahmine dayalı bir neden gösterilmez.

### Lira güç endeksi

Türk lirası sayfası bir lira güç endeksi gösterir. Endeks, Lira Sepeti kurundan (ABD doları ve eurodan oluşan Lira Sepeti'nin lira cinsinden fiyatı) hesaplanır: bir günün endeksi = {liraIndexBase} × {liraIndexBaseDate} tarihindeki sepet kuru ÷ o günün sepet kuru. Endeks, yeni liranın ilk TCMB yayım günü olan {liraIndexBaseDate} tarihinde {liraIndexBase} değerindedir; lira sepete karşı değer kaybettiğinde daha düşüktür. Her değer, sepet kurunun kur tarihini ve kaynağını alır; sepette boşluk olan her yerde endekste de boşluk vardır. Endeks yalnızca geçmişi anlatır.
