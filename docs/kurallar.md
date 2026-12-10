# BigWars — Kural Kitabı (MVP, v1)

Tarih: 9 Aralık 2026 · Dayanak: [mw2-analiz.md](mw2-analiz.md), [mvp-plan.md](mvp-plan.md)

**Bu belge kodun doğrusudur.** Kod ile belge çelişirse kod düzeltilir ya da belge bilinçli
olarak değiştirilir. Sayıların hepsi [`src/core/balance.json`](../src/core/balance.json)
dosyasında. Burada sayılar sadece anlaşılsın diye tekrar ediliyor.

**Etiketler:**
- **[MW2]** Mushroom Wars 2'den alındı (analizde kaynaklı).
- **[Biz]** Bizim kararımız. MW2'de bilinmiyor ya da MVP için sadeleştirildi. Test ederek değiştirebiliriz.

MVP'de **yok:** aktif/pasif yetenekler, enerji, kahramanlar, artefaktlar, harita bölgeleri, özel binalar.

---

## 1. Zaman ve belirlenimcilik

- **K1.1** Simülasyon saniyede 20 adım (tick) ilerler. Tüm süreler adıma çevrilir (3 sn = 60 adım). [Biz]
- **K1.2** Aynı harita, aynı denge dosyası ve aynı komutlar (adım numarasıyla) her zaman aynı sonucu verir.
  - Kurallarda rastgelelik yoktur; botların rastgeleliği tohumludur.
  - Simülasyon yalnızca dört işlem ve karekök kullanır. Bunlar IEEE 754 ile her cihazda aynı sonucu verir. `sin`, `cos`, `pow` kullanılmaz. [Biz]
- **K1.3** Bir adımın sırası. Aynı aşamada küçük kimlik numarası önce gelir. [Biz]
  1. Süresi dolan yükseltme ve dönüşümler biter.
  2. Köyler üretir.
  3. Binalardan sıralar çıkar.
  4. Sıralar yürür; varanlar savaşır.
  5. Kuleler ateş eder.
  6. Moral güncellenir (hareketsizlik cezası).
  7. Elenen oyuncular ve kazanan kontrol edilir.
- **K1.4** Komutlar iki adım arasında uygulanır ve adım numarasıyla kaydedilir. Bu kayıt tekrar izleme ve ileride ağ oyunu içindir. [Biz]
  - Aynı adım arasında gelen komutlar geliş sırasıyla uygulanır. Sıra yalnızca sıraların kimlik numarasını etkiler; oyunun sonucunu değiştirmez (K1.5). Ağ oyununda sunucunun komutları hangi sırayla aldığı önemsizdir. [Biz]
- **K1.5 Eşitlik bozucu.** Aynı adımda bir binaya birden çok sıra varırsa, adımın içinde önce varan önce girer (yürüdüğü yolun fazlası / hızı). Tam eşitlikte (ayna haritada sık) ve kulenin eşit uzaklıktaki iki oyuncunun sırası arasında seçim yaptığı durumda sıra, maçın tohumu + adım + yer numarasından karıştırılarak bulunur. [Biz]
  - Her iki oyuncu arasında önce gelme olasılığı yarı yarıya; maçtan maça değişir.
  - Eskiden komutu önce uygulanan taraf girerdi: aynı botlar ayna haritada %90'a varan fark yapıyordu. Döndürmeli sıra da 3-4 oyuncuda adil değildi (komşu çiftlerde 3'e 1).

## 2. Sahipler ve binalar

- **K2.1** Her binanın bir sahibi vardır: tarafsız (0) ya da oyuncu (1, 2, …).
- **K2.2** Bina türleri: köy, kule, demirhane. Binadaki asker sayısı savaştan sonra ondalıklı olabilir; ekranda aşağı yuvarlanarak gösterilir. [MW2; gösterim Biz]
- **K2.3 Köy** [MW2]:

  | Seviye | Savunma | Kapasite | Üretim | Bu seviyeye yükseltme | Süre |
  |---|---|---|---|---|---|
  | 1 | ×1.00 | 20 | 3 sn'de 1 | (dönüşüm) | — |
  | 2 | ×1.10 | 40 | 1.5 sn'de 1 | 5 asker | 5 sn |
  | 3 | ×1.20 | 60 | 1 sn'de 1 | 10 asker | 10 sn |
  | 4 | ×1.30 | 80 | 0.75 sn'de 1 | 20 asker | 15 sn |
  | 5 | ×1.40 | 100 | 0.6 sn'de 1 | yükseltilemez | — |

  Köy en fazla 4. seviyeye yükseltilir; 5. seviye yalnızca haritada hazır gelir.
- **K2.4 Kule** [MW2; temel menzil Biz]:

  | Seviye | Savunma | Menzil | Atış (dakikada) | Bu seviyeye yükseltme | Süre |
  |---|---|---|---|---|---|
  | 1 | ×1.40 | 150 birim | 90 | (dönüşüm) | — |
  | 2 | ×1.70 | ×1.10 | 120 | 20 asker | 5 sn |
  | 3 | ×1.90 | ×1.25 | 150 | 20 asker | 10 sn |
  | 4 | ×2.00 | ×1.40 | 180 | 20 asker | 15 sn |

- **K2.5 Demirhane** tek seviyedir, yükseltilemez, üretmez; kendi savunması ×1.00. [MW2]
- **K2.6** Tarafsız binalar üretmez. Tarafsız kule herkese ateş eder. [MW2]

## 3. Üretim ve nüfus

- **K3.1** Oyuncuya ait her köy, kendi seviyesinin üretim süresi dolunca 1 asker üretir. [MW2]
- **K3.2** Köyün askeri kendi kapasitesine ulaştıysa o köy üretmez. [MW2]
  - Takviyeyle kapasite aşılabilir; fazla asker erimez.
- **K3.3 Küresel tavan:** oyuncunun toplam askeri (binalardaki + yoldaki), sahip olduğu köylerin kapasite toplamına ulaştıysa hiçbir köyü üretmez. [MW2]
- **K3.4** Üretemeyen köyün sayacı dolu bekler; yer açılınca ilk adımda üretir. [Biz]
- **K3.5** Ele geçirilen köyün sayacı sıfırlanır. Dönüşmekte olan köy üretmez. [Biz]

## 4. Yükseltme ve dönüşüm

- **K4.1** Bir binada aynı anda tek iş sürer: yükseltme ya da dönüşüm. Bedel binadaki askerden hemen ödenir; yetmiyorsa komut reddedilir. [MW2; tek iş kuralı Biz]
- **K4.2 Yükseltme süresince bina eski seviyesindedir:** eski savunma, eski üretim hızı, eski kule menzili ve atış hızı. Üretim sayacı sıfırlanmaz. [MW2]
- **K4.3 Dönüşüm:** 30 asker, 5 sn; yeni bina 1. seviyeden başlar. [MW2]
  - Dönüşüm süresince bina eski türüyle ve seviyesiyle savunur. [Biz]
  - Bu sürede köy üretmez, kule ateş etmez, demirhane bonus vermez. Demirhaneye dönüşen bina da bitene kadar sayılmaz. [Biz]
- **K4.4** Bina el değiştirirse süren iş iptal olur; ödenen asker geri gelmez. [MW2'de iptal edilen dönüşümde 30 asker yanar; Biz: ele geçirmeye genelledik]

## 5. Gönderme ve yürüyüş

- **K5.1 Gönder komutu:** kaynak bina(lar), hedef bina, yüzde (25 / 50 / 75 / 100).
  - Gönderilecek sayı = aşağı yuvarla(asker × yüzde).
  - Sonuç 0 çıkar ama binada en az 1 asker varsa 1 asker gider. [Biz]
  - Birden çok kaynak seçilirse her kaynak kendi gönderimini başlatır.
- **K5.2** Askerler **8'lik sıralar** hâlinde çıkar. [MW2]
  - İlk sıra komuttan sonraki ilk adımda çıkar.
  - Sonraki sıra, önceki sıra 20 birim yürüyünce çıkar. MW2 modelinde sıra aralığı = sıra mesafesi / hız; 20 birim bizim sabitimiz. [MW2 model, sabit Biz]
- **K5.3** Asker binadan sıra çıkarken düşülür. Gönderilecek sayı komut anında sabitlenir. Binada o kadar asker kalmadıysa kalan tam askerler çıkar ve gönderim biter. [Biz]
- **K5.4** Bir binadan aynı anda birden çok gönderim sürebilir; her biri kendi sırasıyla çıkar. [MW2 video] Bina el değiştirirse henüz çıkmamış gönderimler iptal olur. [Biz]
- **K5.5** Yol, kaynak binanın kapısından hedefin kapısına gider (kapı: bina merkezine 6 birim; asker binanın ortasından çıkar, ortasına girer, sıra o anda sayılır) ve aradaki binaların merkezine en az yarıçap + 35 birim yaklaşır; yaklaşacaksa yanından dolanır. [Biz; eskiden yol kenardan kenaraydı, asker çizimden önce kayboluyordu]
  - **Dolanma:** yol binaya teğet gelir, binayı merkezinden (yarıçap + 35) × 1,08 uzaklıktaki yayla geçer ve teğetle ayrılır. Yay ~15°'lik parçalardır.
  - **Kavis:** kalan sert köşeler ikinci derece eğriyle döner: köşeden en çok 45 birim önce başlar, 45 birim sonra biter, 6 parçaya bölünür. 20°'den az dönen köşelere dokunulmaz.
  - **İki yan:** düz yolu kesen ilk binanın iki yanından birer yol kurulur. İki yol, binadan (yarıçap + 35) × 1,6 önce düz çizgi üstünde ayrılır ve aynı uzaklıkta sonra yine birleşir. Kısa yanın payı = 0,5 + 0,5 × (binanın düz yola uzaklığı / (yarıçap + 35)). Bina tam ortadaysa yarı yarıya.
  - **Yarım sıralar yakından geçer:** ayrılan parçalar binayı merkezinden (yarıçap + 12) × 1,08 uzaklıktaki yayla geçer; yarım sıra bütün sıradan dar olduğu için.
  - **Yalnızca kısaltıyorsa bölünür:** uzun yandan dar yayla dolanan yarım sıranın yolu, bütün sıranın kısa yandan geniş yayla (ayrılma ve birleşme noktaları aynı) dolanacağı yoldan uzunsa sıra bölünmez; herkes kısa yandan bu geniş yolla gider. Bina yolun ortasına yakınsa (düz yola uzaklığı yarıçap + 35'in ~%20'sinden azsa) bölünür. [Biz; eskiden yolu kesen her binada bölünüyordu]
  - **Sıra bölünür:** her sıra (en çok 8 yan yana) ayrılma noktasında ikiye bölünür: yürüyüş yönüne göre sağdaki askerler sağdan, soldakiler soldan dolanır, birleşince yine aynı sırada yürür. Kısa yana düşen asker sayısı gönderimin birikimiyle bulunur: birikim 0,5'ten başlar, her sırada sıra × pay eklenir; tam kısmı kısa yana gider ve birikimden düşülür.
  - **İkinci yol kullanılmaz:** ayrılma ya da birleşme noktası uçlara (yarıçap + 20)'den yakınsa, ikinci yol haritadan taşıyorsa, kısa yoldan 1,25 kattan uzunsa ya da dar yaylardan biri başka bir binaya (yarıçap + 30)'dan çok yaklaşıyorsa. Kısa yan haritadan taşıyorsa herkes öbür yandan gider.
  - **Yan seçimi:** dolanma yönü binadan yola doğrudur. Bina tam yolun üstündeyse harita merkezine doğru taraf seçilir; böylece ayna haritada iki taraf aynı yolu alır.
  - **Hesap:** yollar harita açılınca her bina çifti için bir kez hesaplanır. Noktalar ve uzunluklar 1e-6'ya yuvarlanır.
- **K5.6** Hız = 45 birim/sn × sahibin o anki moral hız çarpanı. [MW2] Harita 1280×720 birimdir. [Biz]
- **K5.7** Yolda savaş yok: rakip sıralar birbirinin içinden geçer. Yoldaki tek tehdit kulelerdir. [MW2]

## 6. Savaş

- **K6.1** Sıra hedefe varınca, hedef kendi binasıysa askerler eklenir (takviye). Değilse saldırıdır. [MW2]
- **K6.2** Saldırıda ölen savunan sayısı = sıradaki asker × a / d. [MW2]
  - a = saldıranın moral saldırı çarpanı × demirhane saldırı çarpanı.
  - d = binanın savunması × savunanın moral savunma çarpanı × demirhane savunma çarpanı.
  - Tarafsız binada d yalnızca binanın savunmasıdır.
- **K6.3** Savunanların hepsini öldürmek için gereken saldıran = savunan × d / a. Sıra bundan büyükse bina ele geçer ve **artan saldıranlar** içeri girer: içeride kalan = sıra − savunan × d / a. Eşitse bina düşmez, içeride 0 kalır; eşitlik milyonda bir payla denetlenir (kesirli kayıplar toplanınca 21 ile 21 tam eşit sayılır). [MW2 modeli; artanın saldıran cinsinden sayılması Biz]
  - Eski hâli "içeride |savunan − öldürülen| kalır" idi. a ≠ d iken yanlış: saldırı ×2 ile boş binaya giren 8 asker 16 oluyordu. Düzeltildi (10 Ara 2026).
- **K6.4** Ele geçen köy ve kule 1 seviye düşer (en az 1). Bina son 1 sn içinde zaten el değiştirdiyse düşmez (zincirleme). Demirhane düşmez. [MW2]
- **K6.5** Bina ele geçmezse sıranın tamamı ölür. Ele geçerse ölen saldıran = savunan × d / a. Bu sayı moral puanı içindir. [Biz]
- **K6.6 Örnekler** (her sıra ayrı hesaplanır; sayılar testlerde):
  - Saldırı %200 (a = 2) olan 10 asker, savunma %100 (d = 1) olan 10 askerli köye: 10 savunanı öldürmek için 10 × 1 / 2 = 5 saldıran gerekir. 5'i ölür, köy alınır, içeride **5** kalır.
  - Moral 0, demirhanesiz 40 asker, 30 askerli 2. seviye tarafsız köye (d = 1,1): gereken 30 × 1,1 = 33. İçeride **7** kalır, köy 1. seviyeye düşer.
  - 20 asker, 20 askerli 2. seviye tarafsız köye: gereken 22. Alınamaz; içeride 20 − 20 / 1,1 = 1,8 kalır, ekranda **1** görünür.
  - 20 asker, 20 askerli 1. seviye tarafsız köye: eşit, köy düşmez, içeride 0 kalır. Almak için 21 gerekir.
  - Kule daha zor düşer: 15 askerli 1. seviye tarafsız kule (d = 1,4) için en az 22 asker gerekir.

## 7. Kule

- **K7.1** Menzil = 150 birim × seviye çarpanı; atış hızı dakikada 90 / 120 / 150 / 180. [MW2; 150 birim Biz]
- **K7.2** Her atış 1 asker öldürür, anında. Mermi uçuşu yalnızca görseldir. [MW2; anında Biz]
- **K7.3 Hedef:** menzildeki en yakın düşman sıra. Eşit uzaklıkta aynı oyuncunun sıralarından küçük kimlikli, farklı oyuncularınkinden K1.5'in seçtiği. [Biz]
  - Sahipli kule yalnızca düşmana, tarafsız kule herkese ateş eder.
  - Kuleye saldıranlar da yanından geçenler de hedeftir. [MW2]
- **K7.4** Atış hakkı her adım birikir; en fazla 1 atış bekletilir. Kule, içindeki asker sayısından bağımsız ateş eder. [Biz]
- **K7.5** Dönüşmekte olan kule ateş etmez. Yükselmekte olan kule eski seviyesiyle ateş eder. [K4.2, K4.3]

## 8. Demirhane

- **K8.1** Oyuncunun demirhaneleri tüm binalarına savunma, tüm askerlerine saldırı çarpanı verir. [MW2]

  | Demirhane | Savunma | Saldırı |
  |---|---|---|
  | 1 | ×1.25 | ×1.50 |
  | 2 | ×1.35 | ×1.75 |
  | 3 | ×1.45 | ×1.90 |
  | 4+ | ×1.50 | ×2.00 |

  En fazla 4 demirhane sayılır. Dönüşmekte olan demirhane sayılmaz.

## 9. Moral

- **K9.1** Her oyuncunun bir moral puanı vardır; 0'dan başlar. Seviye eşikleri birikimlidir. [MW2]

  | Seviye (güneş) | Eşik (toplam puan) | Savunma | Saldırı | Hız | Boş bekleme | Ceza (puan/sn) |
  |---|---|---|---|---|---|---|
  | 0 | 0 | ×1.00 | ×1.00 | ×1.00 | 10 sn | 10 |
  | 1 | 500 | ×1.25 | ×1.05 | ×1.10 | 9 sn | 20 |
  | 2 | 1 500 | ×1.50 | ×1.10 | ×1.20 | 8 sn | 25 |
  | 3 | 3 500 | ×1.75 | ×1.15 | ×1.30 | 7 sn | 50 |
  | 4 | 7 500 | ×2.00 | ×1.20 | ×1.40 | 6 sn | 100 |
  | 5 | 15 500 | ×2.25 | ×1.25 | ×1.50 | 5 sn | 200 |

- **K9.2** Çarpanlar yalnızca tam seviyeden gelir; kısmi güneş sayılmaz. [MW2]
- **K9.3** Puan 0'ın altına inmez. 5. seviyede 15 500'ün üstünde birikmez. [Biz]
- **K9.4 Puan olayları** [MW2]:
  - Düşman askeri öldürmek (bina savunurken ya da kuleyle): asker başına +10.
  - Kendi askerin saldırıda ya da kulede ölürse: asker başına −10.
  - Bina almak ya da kaybetmek: binanın el değiştirdiği andaki (düşmeden önceki) seviyesine göre.

    | | Köy Sv1–5 | Kule Sv1–4 | Demirhane |
    |---|---|---|---|
    | Tarafsızdan al | +40 / 100 / 160 / 220 / 300 | +80 / 200 / 320 / 440 | +200 |
    | Rakipten al | +100 / 250 / 400 / 550 / 750 | +200 / 500 / 800 / 1100 | +300 |
    | Kaybet | −50 / 120 / 200 / 280 / 360 | −100 / 250 / 400 / 550 | −100 |

  - Köy ya da kule işi bitince ulaşılan seviyenin puanı alınır. Köy: +50 / 100 / 150 / 200 (Sv1–4). Kule: +100 / 200 / 300 / 400 (Sv1–4).
    - MW2 tablosunda 4 değer var; 1. değeri dönüşüme (yeni 1. seviye binaya) bağladık. [Biz yorumu]
    - Demirhaneye dönüşüm puan vermez.
- **K9.5 Hareketsizlik:** oyuncu tablodaki süre boyunca hiç komut vermezse, her saniye tablodaki kadar puan kaybeder. Herhangi bir geçerli komut sayacı sıfırlar. [MW2 tablo; "hareket = komut" Biz]
- **K9.6** Kaynakta köy kaybı Sv5 "−3xx" diye eksik; −360 aldık. [Biz tahmin]

## 10. Maç sonu

- **K10.1** Hiç binası ve yolda askeri kalmayan oyuncu elenir. [MW2]
- **K10.2** Tek takım kalınca maç biter, o takım kazanır (herkes herkese karşı maçta takım = oyuncu). Elenen takım arkadaşı da kazanmış sayılır. Kimse kalmazsa berabere. [MW2, Fetih modu]
- **K10.3** Yalnızca araçlarda (bot maçları) süre sınırı vardır. Sınır dolarsa toplam askeri fazla olan kazanır, eşitse berabere. [Biz]
- **K10.4** Bot maçlarında botlar aynı adımda düşünür ve aynı durumu görür. Komutları sırayla uygulanır, sıra her turda bir kayar (K1.5'ten sonra sıra sonucu değiştirmiyor; kayma yine de duruyor). [Biz]

## 11. Komutlar

Oyuncu, bot ve ileride ağ aynı üç komutu kullanır. Geçersiz komut hiçbir şeyi değiştirmez ve sebebiyle reddedilir.

| Komut | Şart |
|---|---|
| Gönder (kaynaklar, hedef, yüzde) | Kaynaklar komutu verenin; hedef kaynaktan farklı; yüzde 25/50/75/100 |
| Yükselt (bina) | Bina komutu verenin; boşta; seviye sınırın altında; bedel kadar asker var |
| Dönüştür (bina, yeni tür) | Bina komutu verenin; boşta; yeni tür farklı; 30 asker var |


## 12. Oyuncu sayısı ve takımlar

- **K12.1** Maç 2, 3 ya da 4 oyuncuyla oynanır: herkes herkese karşı ya da iki takım (2'ye 2). Takımlar maç başında verilir; harita takımdan bağımsızdır. [MW2]

  | Tür | Harita | Takımlar (1.–4. oyuncu) |
  |---|---|---|
  | 1v1 | duel-01 | 1, 2 |
  | 3 kişi | trio-01 | 1, 2, 3 |
  | 4 kişi | quad-01 | 1, 2, 3, 4 |
  | 2v2 | quad-01 | 1, 2, 1, 2 (1+3 solda, 2+4 sağda) |

- **K12.2 Müttefik:** aynı takımdaki oyuncu. Müttefik binasına giden sıra takviyedir: askerler binaya eklenir, bina sahibinde kalır, puan verilmez. Müttefik binası yükseltilemez, dönüştürülemez, ondan asker gönderilemez. [MW2; puansızlık Biz]
- **K12.3** Sahipli kule müttefik sıralarına ateş etmez. Tarafsız kule herkese ateş eder. [MW2]
- **K12.4** Moral, demirhane ve nüfus tavanı oyuncu başınadır; takımca paylaşılmaz. Müttefike giden asker varınca onun nüfusuna sayılır. [Biz]
- **K12.5** Oyuncular tek tek elenir (K10.1). Bir takımın bütün oyuncuları elenince takım elenir; tek takım kalınca o takım kazanır (K10.2). [MW2]
- **K12.6 Harita adaleti:** her oyuncu yeri simetriyle bir diğerine dönüşür. duel-01 ve quad-01 aynalıdır, yollar birebir eşit. trio-01 merkez etrafında 120° dönmeyle eşlenir; koordinatlar 6 basamağa yuvarlandığı için yol uzunlukları binde 5 içinde eşit. Testler bunu denetler. [Biz]
  - Bir yolun binanın tam üstünden geçtiği (iki yanı eşit) durumlar yalnızca simetri ekseninde olabilir. Bu yüzden quad-01'in tam ortasında bina yok: köşeden köşeye çapraz yollar oradan geçer.
