---
# Agent-written draft: a human must fact-check and language-review it before it publishes.
factChecked: false
languageReviewed: false
---

### Kurlar ve kur tarihleri

Lira Lens'teki her kur, aşağıda anlatılan ECB yedeğiyle doldurulan günler dışında, kur tarihi için TCMB'nin gösterge niteliğindeki döviz alış kurundan gelir. Türetilmiş kurlar bu kurlardan hesaplanır. Kur tarihi, bir kurun resmî yayım tarihidir; sayfayı açtığınız an değildir.

Geçmiş veriler, {firstDate} tarihinden itibaren yeni Türk lirasını kapsar. Hafta sonları ve tatil günlerinde kur yoktur: bu günler boşluk olarak kalır ve hiçbir zaman doldurulmaz. Günlük değişim, bir kuru bir önceki yayımlanmış kur tarihinin kuruyla karşılaştırır.

Değerler {storedDecimals} ondalık basamağa yuvarlanarak saklanır. Kurlar {rateDecimals}, tutarlar {amountDecimals} ondalık basamakla gösterilir: yalnızca gösterilirken daha fazla yuvarlanır.

### Türetilmiş kurlar

USD/TRY, EUR/TRY ve GBP/TRY doğrudan TCMB EVDS'den alınır. Bunlar türetilmiş kur değildir.

Türetilmiş kur, başka kurlardan hesaplanan kurdur. Sabit kura bağlı bir para birimini merkez bankası, bir ABD doları başına sabit bir miktarda tutar; bu yüzden kuru, USD/TRY kurunun bu miktara bölünmesiyle bulunur. Böyle bir kurun altında şu not yer alır: {pegCaption}

Sabit kura bağlı bir kur, hesaplandığı USD/TRY kurunun kur tarihini ve kaynağını alır. O USD/TRY kuru TCMB EVDS verisiyse bu kur da TCMB EVDS verisidir; ECB yedeğiyle doldurulan günlerde ise ECB'ye dayalıdır. Tabloda henüz doğrulanmadı olarak işaretlenen bir sabit kur da kullanılır.

{pegTable}

Türk lirası dışındaki iki para birimi arasındaki çevirme, lira üzerinden hesaplanır: X/TRY ÷ Y/TRY. İki tarafın kur tarihleri ve kaynakları farklı olabilir.

### Kurlar ne zaman güncelliğini yitirmiş sayılır

Kaçırılmış yayım günü, en son kur tarihinden sonra gelen ve o kaynağın kendi takviminde tatil olmayan bir hafta içi günüdür. Bugün, ancak İstanbul saatiyle {publishCutoff} geçtikten sonra sayılır.

TCMB yayım günlerini kaçırdığında bazı kurlar Avrupa Merkez Bankası'nın (ECB) avro referans kurlarından doldurulur. Yalnızca TCMB'nin kaçırdığı ve aynı zamanda ECB iş günü (TARGET takvimi) olan günler doldurulur. TCMB EVDS bir günü yayımladığında, o günün ECB verisinin yerini EVDS verisi alır. Tabloda her para biriminin yedeği gösterilir.

{ecbTable}

Kullanılan kaynağın {staleAfterMissedDays} veya daha fazla yayım günü kaçırıldığında kurlarda "güncel olmayabilir" uyarısı gösterilir. Kullanılan kaynak, en son kur tarihine sahip olan kaynaktır.

### Büyük hareketler

Bir paritenin {firstDate} tarihinden bu yana sayılan günlük değişimleri büyüklüklerine göre sıralanır. Bir günlük değişim, bu değişimlerin {largeMovePercentile} oranındaki bölümünden daha büyükse büyük hareket sayılır. Önemli olan değişimin yönü değil, büyüklüğüdür.

Bir günlük değişim, yalnızca iki günün verisi de TCMB EVDS verisiyse sayılır. ECB'den doldurulan günler hesaba katılmaz. Bir paritenin {minChanges} sayılan değişimi olana kadar büyük hareketi olmaz. Eşik, yeni veriler geldikçe yeniden hesaplanır.

Bir olay işareti, aynı kur tarihine sahipse ve ya liranın geneliyle ilgiliyse ya da o pariteyi adıyla anıyorsa bir büyük hareketi açıklar. Eşleşen bir olay yoksa sitede şu yazar: {noExplanation} Hiçbir zaman tahmine dayalı bir neden gösterilmez.

### Lira güç endeksi

Türk lirası sayfası bir lira güç endeksi gösterir. Endeks, Lira Sepeti kurundan (ABD doları ve eurodan oluşan Lira Sepeti'nin lira cinsinden fiyatı) hesaplanır: bir günün endeksi = {liraIndexBase} × {liraIndexBaseDate} tarihindeki sepet kuru ÷ o günün sepet kuru. Endeks, yeni liranın ilk TCMB yayım günü olan {liraIndexBaseDate} tarihinde {liraIndexBase} değerindedir; lira sepete karşı değer kaybettiğinde daha düşüktür. Her değer, sepet kurunun kur tarihini ve kaynağını alır; sepette boşluk olan her yerde endekste de boşluk vardır. Endeks yalnızca geçmişi anlatır.
