# Mushroom Wars 2 — Oyun Analizi (referans, 5. tur)

Araştırma: 9 Aralık 2026, beş tur. 3. turda ek olarak: mw2.su Rusça sayfaları ve yama notları,
topluluğun saldırı/savunma hesaplayıcısı (Google Sheets, mw2.su'dan bağlantılı; formülleri
hücre hücre okundu) ve geliştirici kanalındaki kampanya videosundan kare kare gözlem.
4. turda: Steam resmi duyuru/yama arşivi (269 duyuru, 2016–2019), App Store sürüm notları
(2024–2026), PlayStation fan wiki'si ve @MushroomWars2Tormoz kanalındaki çok oyunculu maç
videolarında **oyun içi istatistik çubuklarının** (savunma/saldırı/hız %) kare kare okunması.
5. turda: Rusça (mw2.su tamamı, VK, 4pda), Çince (TapTap'teki resmi operatör hesabı 大帅菇,
bilibili, Xiaomi), Japonca/Korece kaynaklar, Steam rehberleri ve geliştirici cevapları, TouchArcade,
GitHub (stüdyonun CTO'sunun reposu), Wayback arşivi; ayrıca 2021–22 turnuva maçı videosunda
istatistik çubuğu, yükseltme ve asker çıkışının kare kare ölçümü.

**Kaynaklar ve güvenilirlik:**
- **mw2.su** (oyunun "fizik" sayfaları): bir Steam başlığında geliştirici (T_ormoz) mekanik sorusuna
  bu siteyi kaynak gösterip "siteye ekleyeceğim" yazmış → site geliştirici ekipten biri tarafından
  tutuluyor. Fan wiki (fandom) sayıları bu siteden birebir kopya. Veriler 2018–2025 arası.
  Resmi Steam duyurusu (13 Haz 2019) siteye "the official MW2 website" diyor. T_ormoz'un
  kendisi 2019'da "geliştirmede değilim, topluluk yöneticisiyim" yazmış [T] → **yarı resmi**:
  topluluk yöneticisi yazıyor, veri madenciliği değil.
- **AIVERSE (github.com/chromealex/AIVERSE):** Zillion Whales'in kurucu ortağı/CTO'su Alex
  Silaev'in açık kaynak motoru. İçinde stüdyonun sonraki oyunu Bunker Wars'un yapay zekâsı
  C++'a aktarılmış; orijinal sınıf adları ve `MW2Data/Gameplay/...` yolları korunmuş, belgede
  "Bunker Wars (Mushroom Wars 2 codebase)" yazıyor. MW2'nin kendisi değil, kardeş oyun →
  güçlü ipucu, kesin kanıt değil. Motorun kendi şablon sayıları ise uydurma ("MW2 tablolarını
  yayınlamıyor, sayılar yaklaşık" notuyla).
- Steam geliştirici cevapları; Google Play, Steam ve resmi site.
- İncelemeler: Pocket Gamer, GamingTrend, KeenGamer, Stratege (RU), Playground (RU).
- Rehberler: LevelWinner, BlueStacks, Xbox Wire. Tasarım analizi: DTF (Dmitriy Nasonov, 2020).

Güven etiketleri: **[D]** doğrulandı (birden fazla kaynak veya geliştirici) · **[T]** tek
kaynak/sayısal tablo · **[?]** belirsiz veya çıkarım.

> Not: Bu belge türü anlamak için. Mekanikleri (bina ele geçirme, yükseltme, moral, kahraman
> yetenekleri) kendi oyunumuzda kullanabiliriz; isimler, kabileler, kahramanlar, yetenek setleri,
> görseller, müzik ve haritalar birebir alınmayacak. Bizim oyunun kendi teması ve karakterleri olacak.

---

## 1. Künye

| Alan | Bilgi |
|---|---|
| Geliştirici | Zillion Whales (Unity + özel C++ render eklentisi) |
| Yayıncı (mobil) | Azur Interactive Games (Azur Games) |
| İlk çıkış | 13 Ekim 2016 (iOS/tvOS); sonra Android, PC, Switch (2018), PS4, Xbox One |
| Tür | Gerçek zamanlı strateji (RTS) + kule savunma + MOBA benzeri kahraman yetenekleri |
| Soy ağacı | Galcon (2008) → Mushroom Wars (2009, PS3) → Mushroom Wars 2. Aynı aile: Phage Wars, Civilization Wars, State.io |
| Google Play | 4.2★, ~164K yorum, 5M+ indirme, PEGI 16, reklam + IAP (rastgele ödüllü), son güncelleme 27 Eki 2026 |
| Canlı etkinlik | "Christmas Arena: Snow Princess Sato'Shii" (01/01'de bitiyor) |
| Steam | 14.99 $, "Mixed" (%59 olumlu, 861 yorum), Metacritic PC 76, Switch 72 |
| Diller | 11 dil, Türkçe dahil |

Mobilde iş modeli: ücretsiz + reklam + IAP. PC/konsolda ücretli + bölüm DLC'si.

---

## 2. Çekirdek döngü [D]

1. Harita, sabit **binalardan** oluşur; her birinin üstünde asker sayısı yazar. Kamera sabit, tek ekran.
2. Senin **köylerin** zamanla asker üretir. Kule ve demirhane üretmez.
3. Kaynak binadan hedefe sürükle → seçilen yüzde (%25/50/75/100) yola çıkar.
4. Askerler binadan **8'lik dalgalar** hâlinde çıkar ve yürür (anlık değil).
5. **Yolda savaş yok:** karşılaşan rakip birlikler birbirinin içinden geçer. Savaş yalnızca
   binanın içinde olur. Yoldaki tek tehdit kuleler (ve yetenekler).
6. Kendi binana göndermek = takviye. Nötr/düşman binaya göndermek = saldırı.
7. Savunan sıfırın altına düşerse bina el değiştirir ve **1 seviye düşer**.
8. Kazanma: tüm düşman binalarını almak (veya moda göre özel binalar).
   Kaybetme: hiç binan ve askerin kalmaması.
9. Maç süresi 3–5 dakika.

**Nüfus kuralları:**
- Her köyün kendi **kapasitesi** var; kapasite dolunca o köy üretmez. [D]
- **Küresel tavan:** toplam asker sayın, sahip olduğun tüm köylerin kapasite toplamına
  ulaşınca hiçbir köy üretmez (geliştirici onayı, Steam 2018). Tavanı artırmanın yolu: yeni
  köy almak veya köy yükseltmek. [D]
- Takviye ile bir köy kapasitesinin üstüne doldurulabilir (LevelWinner rehberi). [D]
- **Fazla askerler büyük olasılıkla erimez** [T]: Rusça, Çince ve İngilizce hiçbir kaynakta
  erime yok. Stüdyo kodundan türeyen yapay zekâ, bir binanın kendi kapasitesinin üstünde
  üretmediğini varsayıyor (`min(üretim × süre, kapasite − mevcut)`) ve erime modellemiyor.
  Videoda 40 askerli bir kule 28 sn boyunca 40'ta kaldı. Resmi Çin hesabı: "köy kapasitesi
  doluysa üretim hızlandırma yeteneği işe yaramaz" → köy kendi kapasitesinde de durur.
- **Nötr binalar üretmez**, sabit garnizonla bekler. Video gözlemi (geliştirici kanalı, kampanya
  1. görev): 5 askerli nötr köyler 17 saniye boyunca 5'te kaldı (üretselerdi ~10 olurdu). [D]
  Bir artefakt metni "nötr binaların üretimini durdurur" diyor; bazı harita/modlarda istisna olabilir.
- Kampanya 1. görev başlangıcı: iki tarafın da 60 askerli tek köyü var; nötrler 5 / 10 / 20 asker.

**Bilgi gizleme:** Kolay zorlukta düşman sayıları görünür; üstünde sadece kendi ve nötr
binaların sayısı görünür. Üst çubuk her oyuncunun toplam asker sayısını gösterir. Tekrar
izlemede gerçek sayılar açılır. [D]

---

## 3. Binalar

### Ortak kurallar [D]
- Köy, kule ve demirhane birbirine **30 asker** karşılığında dönüştürülür (süre 5 sn).
  Dönüşen köy/kule **1. seviyeden** başlar.
- Yükseltme bedeli o binanın içindeki askerden ödenir.
- Ele geçirilen köy/kule 1 seviye düşer; 1 saniye içinde geri alınırsa düşmez (zincirleme).
- Köy kuleye çevrildiği sürece üretmez; demirhane kuleye çevrildiği sürece bonus vermez.
- **Yükseltme sırasında üretim sürer, eski seviyenin hızıyla** [D, video ölçümü]: turnuva
  maçında 1. seviye köy 21.6 sn'de 5 asker ödeyip yükseltmeye girdi (sayaç 5 → 0, inşaat tozu).
  24.5 sn'de, yani önceki askerden tam 3.0 sn sonra (Sv1 hızı), yükseltme sürerken 1 asker
  üretti. ~25.7 sn'de yükseltme bitti (pasif yükseltme hızıyla ~4 sn) ve sonraki asker Sv2
  hızıyla geldi. Üretim sayacı sıfırlanmıyor.
- **Yükseltme bitene kadar bina eski seviyesinde sayılır** [T]: Pahom'un yeteneği süren
  yükseltmeyi iptal edip binayı 1 seviye düşürüyor ("3→4 yükselirken 2'ye iner"); ödenen asker
  geri gelmez. Dönüşüm iptal edilirse 30 asker yanar (mw2.su + resmi Çin hesabı).
- Yükseltme sırasındaki savunma için doğrudan kaynak yok; yukarıdakine göre eski seviyenin
  savunması geçerli olmalı. [?]

### Köy (Village) — üretim [T, maliyetler D]
| Seviye | Savunma | Kapasite | Üretim (asker/sn) | Bu seviyeye çıkma bedeli | Süre |
|---|---|---|---|---|---|
| 1 | ×1.00 | 20 | 0.33 (3 sn'de 1) | 30 (dönüşüm) | 5 sn |
| 2 | ×1.10 | 40 | 0.66 | 5 | 5 sn |
| 3 | ×1.20 | 60 | 1.00 | 10 | 10 sn |
| 4 | ×1.30 | 80 | 1.33 | 20 | 15 sn |
| 5 | ×1.40 | 100 | 1.66 | yükseltilemez | — |

- 5. seviye sadece haritada hazır gelir.
- Yükseltme çok ucuz (5/10/20) ama kapasite ve üretimi ikiye-üçe katlıyor → erken yükseltme güçlü.
- Saldırı altındayken üretmeye devam eder.

### Kule (Tower) — savunma [T]
| Seviye | Savunma | Menzil | Atış hızı | Bu seviyeye çıkma bedeli | Süre |
|---|---|---|---|---|---|
| 1 | ×1.40 | ×1.00 | 90 | 30 (dönüşüm) | 5 sn |
| 2 | ×1.70 | ×1.10 | 120 | 20 | 5 sn |
| 3 | ×1.90 | ×1.25 | 150 | 20 | 10 sn |
| 4 | ×2.00 | ×1.40 | 180 | 20 | 15 sn |

- Üretmez ama asker barındırır. Menzildeki düşmana **tek hedefli** ateş eder; **her atış 1
  asker öldürür** [T+]: stüdyonun kod tabanından türeyen yapay zekâ kodunda
  "TowerModule … one unit per shot" yazıyor (AIVERSE `BwAIWorld.cpp`). Resmi Çin hesabı "bir atış
  bir mantar", LevelWinner "aynı anda tek hedef" diyor. Kenor'un yeteneği mermiye 45–55 birim
  patlama yarıçapı ekliyor → normal atışta alan hasarı yok.
- Atış hızı birimi **dakikada atış** (çözüldü) → saniyede 1.5 / 2 / 2.5 / 3.
- **Yanından geçen düşman askerlerini de vurur**, sadece kendisine saldıranları değil [D:
  mw2.su ipucu, LevelWinner, resmi Çin hesabı]. Kule öldürmesi moral puanı verir.
- Menzil yalnızca göreli (%100/110/125/140); mutlak değer hiçbir kaynakta yok. Ölçek için:
  asker hızı 90 birim/sn.
- Görünmez askerleri (Cree) ve portal yeteneğiyle gidenleri vurmaz.
- **Nötr kuleler herkese ateş eder**, sahipli kule sadece düşmana. [T]
- Kulenin öldürdüğü düşman = sana moral.

### Demirhane (Forge) — küresel güçlendirme [T]
| Toplam demirhane | Savunma | Saldırı |
|---|---|---|
| 1 | ×1.25 | ×1.50 |
| 2 | ×1.35 | ×1.75 |
| 3 | ×1.45 | ×1.90 |
| 4 | ×1.50 | ×2.00 |

- Tek seviyeli, yükseltilemez, üretmez, kendi savunma bonusu yok (bina çarpanı ×1). 5.'si bonus eklemez.
- **Saldırı değerleri doğrulandı [D]:** Oyun içi istatistik çubuğu (Tormoz, "Naked Ayner" maçı):
  2 demirhane + 2 moral → savunma 203 = 1.50 × **1.35**, saldırı 260 = 1.10 × 1.35(pasif) × **1.75**;
  3 demirhane + 3 moral → savunma 254 = 1.75 × **1.45**, saldırı 295 = 1.15 × 1.35(pasif) × **1.90**.
  Topluluk hesaplayıcısının saldırı sütunu (1.25–1.50) hatalı: savunma değerlerini kopyalamış.
- **Güncel sürümde tekrar doğrulandı [D]:** 2021–22 turnuva maçında (pasifler Tier 3,
  artefakt yok) 1 demirhane alınınca çubuk 150/126/125'ten 188/190/125'e çıktı. Hız aynı kaldı,
  savunma ×1.25, saldırı ×**1.50** arttı. Mart 2019 yaması "demirhane varken aşırı yüksek
  saldırı katsayısı" hatasını düzeltmiş; bu ölçümler yamadan sonraki sürüme ait → tablo güncel.
- Kural: her 4 üretim binasına 1 demirhane. Saldırıdan önce bir binayı demirhaneye çevirmek
  yaygın taktik (askerler hedefe girmeden demirhane hazır olmalı).

### Özel binalar
- **Ana üs (bazı haritalarda):** Sv4 köyden %20 fazla üretim, %10 fazla savunma; yükseltilemez,
  ele geçirilince seviye düşmez. [T, oyun içi kütüphane ekranı, Çince oyuncu gönderisi]
- **Domination köyü:** tek seviye, dönüştürülemez, sabit savunma/üretim/kapasite (sayı yok);
  bina hedefli yeteneklerden etkilenmez, alan yetenekleri etkiler.
- **King of the Hill köyü:** aynı mantık, "hafif zırhlı"; tutulan her biri puanı saniyede 1 düşürür.

### Harita bölgeleri / modifiye ediciler [T, DTF + incelemeler]
| Bölge | Etki |
|---|---|
| Üretim artırıcı | Bölgedeki köyler 2 kat hızlı üretir |
| Üretim engelleyici | Bölgedeki köyler hiç üretmez |
| Yavaşlatıcı / hızlandırıcı | Geçen askerler 2 kat yavaş / hızlı |
| Donma kristali | Periyodik soğuk dalga, yakalananlar 10 sn duramaz-hareket edemez |
| Mağaralar | Bağlı binalar arası anında ışınlanma |
| Mezarlık | Ölen askerler dolunca rastgele köylere ölü ordusu çıkar |
| Karıncalar | Yolu kapatır; haritanın bir yarısı tek renk olunca kalkar |
| Rüzgâr | Yönü değişir, hızı etkiler |
| Alev | Özel bölgelerde tutuşur, girenleri yakar |
| Boss | Örn. ortadaki kurbağa, geçen askerleri diliyle yer |

---

## 4. Savaş matematiği [D formül / T katsayılar]

Askerler binaya **dalgalar** hâlinde girer (tam dalga = 8 asker). Her dalga için:

```
Bu = (a / d) × Wu
  Bu = binada ölen savunan asker sayısı
  a  = saldıranın toplam saldırı çarpanı  = moral saldırı × demirhane saldırı × yetenekler
  d  = savunanın toplam savunma çarpanı   = bina savunması × moral savunma × demirhane savunma × yetenekler
  Wu = o dalgadaki asker sayısı
Du (binadaki asker, ondalıklı) -= Bu
  Du ≥ 0  → saldırı başarısız, bina savunanda kalır
  Du < 0  → bina ele geçer, |Du| kadar asker içeride kalır
```

- 0 moral, demirhanesiz, 1. seviye köyde: 10 saldıran = 10 savunan ölür (1'e 1).
- **Ele geçirmek için gereken asker** (topluluk hesaplayıcısı): `yukarı_yuvarla((D × d + 1) / a)`.
  Savunanı tam sıfırlamak yetmez, en az 1 fazlası gerekir. Örnek: 10 askerli 1. seviye köy,
  Dora'nın tavuğu yemiş saldırgan (a = 0.7) → (10 + 1) / 0.7 = 15.7 → 16 asker. [D]
- Hesaplayıcıdaki savunma çarpanları tablolarla birebir: köy 1.0/1.1/1.2/1.3/1.4,
  kule 1.4/1.7/1.9/2.0, kontrol noktası (domination/tepe) ×1.1, moral 1.25→2.25, demirhane 1.25→1.5. [D]
  (Hesaplayıcının saldırı tarafındaki demirhane ve Ayner değerleri hatalı/eski; bkz. demirhane ve kahraman bölümleri.)
- **Tüm çarpanlar birbiriyle çarpılır** (moral × demirhane × pasif × yetenek); oyun içi çubuklarla doğrulandı. [D]
- **Stüdyo yapay zekâsının saldırı hesabı** (AIVERSE, Bunker Wars portu, `CalculateNeedCount`)
  aynı modeli kullanıyor ve şunları teyit ediyor [T]:
  - Gereken asker ≈ savunan × (hedef savunması / saldıran saldırısı), artı yoldaki kulelerin
    öldüreceği asker (atış başına 1), artı yürüyüş süresince hedefin üreteceği asker.
  - Hedefin bu üretimi, kendi kapasitesine kadar kesiliyor (kapasite üstü üretim yok).
  - Demirhane sayısı en fazla 4 sayılıyor; yapay zekâ 5. demirhaneyi hiç kurmuyor.
  - Savunan, tutunursa bir sonraki moral seviyesine çıkabilir (`CalcAdditionalDefenseByMorale`).
- **Oyun içi göstergeler:** sol altta oyuncunun toplam savunma/saldırı/hız yüzdesi; binanın yanında
  savunma % ve kapasite (örn. nötr köy "🛡110 / 40" = Sv2, "🛡120 / 60" = Sv3; yükseltmede "+10 / +20"). [D]

**Gözlenen akış hızları (video):** [D]
- Bina, iki hedefe aynı anda gönderirken her 0.25 sn'de 8 asker (saniyede ~32) boşalttı:
  100 → 87 → 71 → 55 → 39 → 31 → 23 → 15 → 11. Başka bir maçta 60 asker ~2 sn'de çıktı.
- Tek hedefe gönderim (2021–22 turnuva maçı, moral 4, hız %146): 29 askerlik köy ~0.6 sn'de
  boşaldı (29 → 23 → 18 → 14 → 11 → 8 → 6 → 4 → 3 → 1 → 0, yaklaşık 1/30 sn aralıklarla okundu).
  Sayaç sabit 8'lik adımlarla değil, önü kalın, arkası incelen bir kol hâlinde azalıyor:
  ≈ 45–50 asker/sn. [D]
- Stüdyo kodundan türeyen yapay zekâda sıra aralığı **mesafeyle** tanımlı:
  `rowTime = rowsOffset / unitsSpeed`, yani bir sıra, önceki sıra belli bir mesafe yürüyünce
  çıkıyor. Hızlı askerler (yüksek moral, hız pasifi) binadan da hızlı çıkar. Ölçümlerle uyumlu
  (moral 4'te 45–50/sn, daha düşük moralli maçlarda ~30/sn), ama MW2'nin kendi sabiti bilinmiyor. [T]
- Bir köyün üretimi 5 sn'de 13 → 18 (saniyede 1.0) ölçüldü; tablodaki 3. seviye hızıyla uyumlu.
- Saldırı uzadıkça köy üretir, kule ateş eder, rakip takviye yollar → **en çok askeri en kısa
  sürede** sokmak esas.

**Örnek:** 0 moral, demirhanesiz (a = 1), 2. seviye köye (d = 1.10, içinde 30 asker) 40 askerle
saldırı → 40 / 1.10 ≈ 36.4 asker öldürür → köy ~6 askerle ele geçer ve 1. seviyeye düşer.

**Hareket:** [T]
- Temel hız 90 birim/sn; moral en fazla +%50 (135 birim/sn); pasif yetenek +%3 / +%7 / +%15.

**İleri teknikler:** [D]
- **Senkron saldırı:** farklı uzaklıktaki binalardan, hepsi aynı anda varacak şekilde yollamak.
- **Yılan (Snake):** asker binadan dalga dalga çıkar ve önceki dalga çıkmadan yeni emir
  verilemez. %25 ile ≤35 askerlik binadan her emir tek dalga (≤8.75) eder → hızlı art arda
  dokunarak dalgalar normalden sık ve yoğun gönderilir. %50'de eşik 17, %75'te 11. Ek faydası:
  rakibe saldırıyı olduğundan küçük gösterir. İlk oyundaki bir hata, özelliğe dönüşmüş.
- **Çoklu seçim (mobil):** ekrana 3 parmakla hafifçe dokun, basılı tutup sürükleyerek köyleri
  seç; diğer elle hedefi göster. PC'de sol tık sürükle + sağ tık.

---

## 5. Moral (oyunun kalbi) [T]

0–5 arası "güneş". Yarım güneşler sadece ilerlemeyi gösterir.

| Moral | Seviye bedeli (puan) | Savunma | Saldırı | Hız | Enerji katsayısı k |
|---|---|---|---|---|---|
| 0 | — | ×1.00 | ×1.00 | ×1.00 | 5 |
| 1 | 500 | ×1.25 | ×1.05 | ×1.10 | 4 |
| 2 | 1000 | ×1.50 | ×1.10 | ×1.20 | 3 |
| 3 | 2000 | ×1.75 | ×1.15 | ×1.30 | 2 |
| 4 | 4000 | ×2.00 | ×1.20 | ×1.40 | 1 |
| 5 | 8000 | ×2.25 | ×1.25 | ×1.50 | 1 |

**Seviye bedeli = geçiş bedeli** [T]: tablo başlığı İngilizcede "Level Up Cost", Rusçada
«Стоимость перехода» ("geçiş bedeli"). Rusça metin: "bir moral seviyesinden diğerine geçmek için
belirli sayıda puan kazanmak ya da kaybetmek gerekir." Yani 0→1: 500, 1→2: 1000, 2→3: 2000,
3→4: 4000, 4→5: 8000 (0'dan 5'e toplam 15 500).

**Kısmi güneşler sayılmaz** [D]: resmi Steam duyurusu (Morale Info, 18 Haz 2018): "Half Suns
don't count; they only show how far you are from the closest whole Sun." Video ölçümü de
destekliyor (turnuva maçı, 2021–22):
- Güneş dolarken çubuk sabit kalıyor (100 / 115 / 104).
- Güneş tamamlandığı karede değerler ~0.8 sn'lik bir animasyonla yeni seviyeye kayıyor:
  100 → 106 → 114 → 123 → 125.
- Önceki turda "kesirli moral" sandığım ara değerler (126/142/119 vb.) bu animasyona denk gelmiş.

**Çubuk formülü** (aynı maçta 30'dan fazla okumanın hepsi birebir tuttu; m = tam güneş sayısı):
savunma = (1 + 0.25m) × demirhane; saldırı = (1 + 0.05m) × 1.15 (pasif) × demirhane;
hız = (1 + 0.1m) × 1.045 (pasif). Örnek: m4 + 1 demirhane → 250 / 207 / 146.
Çubuk, oyuncunun sol alttaki (i) düğmesine basınca açılıyor; yanlarında iki oyuncunun güneşleri var.

Dikkat: savunma bonusu saldırıdan çok daha büyük. 4 morallı savunan asker, 0 morallı
saldırganın 2 askeri değerinde.

**Kazanma (puan):**
| Olay | Puan |
|---|---|
| Saldıran düşman askerini öldürmek (kuleyle dahil) | +10 / asker |
| Nötr köy al (Sv 1–5) | +40 / +100 / +160 / +220 / +300 |
| Nötr kule al (Sv 1–4) | +80 / +200 / +320 / +440 |
| Nötr demirhane al | +200 |
| Rakip köyü al (Sv 1–5) | +100 / +250 / +400 / +550 / +750 |
| Rakip kulesi al (Sv 1–4) | +200 / +500 / +800 / +1100 |
| Rakip demirhanesi al | +300 |
| Köy yükselt (Sv 1–4) | +50 / +100 / +150 / +200 |
| Kule yükselt (Sv 1–4) | +100 / +200 / +300 / +400 |

**Kaybetme (puan):**
| Olay | Puan |
|---|---|
| Saldırıda veya kulede ölen kendi askerin | −10 / asker |
| Köy kaybı (Sv 1–5) | −50 / −120 / −200 / −280 / −3xx |
| Kule kaybı (Sv 1–4) | −100 / −250 / −400 / −550 |
| Demirhane kaybı | −100 |

**Hareketsizlik cezası:**
| Moral | Kaç sn boş durunca düşmeye başlar | Saniyede düşüş |
|---|---|---|
| 0 | 10 | −10 |
| 1 | 9 | −20 |
| 2 | 8 | −25 |
| 3 | 7 | −50 |
| 4 | 6 | −100 |
| 5 | 5 | −200 |

Tasarım anlamı:
- Başarılı savunma morali artırır, başarısız saldırı düşürür → **kötü saldırı iki kat cezalı**.
- Hareketsizlik cezası **kaplumbağa oyununu** engeller; yüksek moral hızla erir → avantajı
  kullan ya da kaybet.
- Moral = **geri dönüş (comeback)** mekanizması. Kural: "2 moral üstündeki rakibe saldırma;
  savun, yükselt, onun morali erisin."
- Moral sabit tutma hilesi: kule yap, yükselt; bitince köye çevir, onu yükselt.
- Kampanyada moral 1. bölümün 9. görevinde, kahraman yetenekleri 14. görevde açılıyor →
  mekanikler kademeli öğretiliyor.

---

## 6. Kahramanlar ve enerji [T]

- Maçtan önce bir kahraman seçilir; sahada birim değil, "komutan". 4 aktif yetenek
  (artefakt "büyü parşömeni" ile 5.).
- **Enerji:** maks 500. Pasif +2.5/sn. Saldırıda ölen her kendi askerin için +0.45 × k
  (k tablosu yukarıda: morali düşük olan daha çok enerji kazanır → yine comeback aracı).
  Sağlama: 4 moralde 723 asker × 0.45 × 1 ≈ 325 = 0 moralde 145 asker × 0.45 × 5 ≈ 326.
  Yeteneklerle ölen askerler enerji vermez.
- **Yetenek maliyeti (sıraya göre):**

| Yetenek | Enerji | Temel bekleme |
|---|---|---|
| 1. | 100 | 20 sn |
| 2. | 200 | 40 sn |
| 3. | 300 | 70 sn |
| 4. | 400 | 100 sn |

  500 tavan → aynı anda ya 4.+1. ya da 2.+3. kullanılabilir. Yetenek seviyesi arttıkça etki,
  bekleme süresi aralığı (20–40 / 40–60 / 70–100 / 100–140 sn) içinde değişir.
- **Rush Mode:** çok oyunculu maçlarda 120. saniyede açılır → çift enerji, yarı bekleme süresi.
- Yeteneklerdeki yüzdeler çoğunlukla **çarpan**. Yetenek seviyesi 1–5'e göre (hesaplayıcı):
  Rudo Defensive Walls savunma ×1.25 / 1.27 / 1.29 / 1.32 / 1.35 · Dora tavuk saldırıyı
  ×0.80 / 0.75 / 0.70 / 0.65 / 0.60 yapar.
- **Ayner Rage [D]:** resmi yama notu 2.6.0 (22 Eki 2018): saldırı %150 / 155 / 160 / 165 / 175,
  hız %110 / 115 / 120 / 125 / 130, Shackles süresi 8 / 9 / 10 / 11 / 12 sn. Hesaplayıcıdaki
  ×1.30–1.50 hatalı/eski.
- Resmi 2.6.0 notundaki diğer değerler (seviye 1→5): Cree Teleport %50–75, Reverse 1.5–4 sn,
  Assault Force 75–100 · Stella Silence 3.5–6 sn, Decrease Defense 1.5–2.4 sn · Trini Beehive
  hızı ×1.3–1.7, Freeze Building 4–6 sn · Pahom Resurrection %80–100, Panic %85–100 (gecikme
  2 → 1 sn) · Ankh Invincibility saniyede 6 asker.
- Diğer resmi değişiklikler: Mouro Unholy Attack 40 → 24 iskelet (Mart 2019); Pix-O UFO yarıçapı
  600 → 450, atış/sn 3.5 → 3 (Haziran 2019); "Spell Scroll" bekleme süreleri uzatıldı (Aralık 2024).
- Kule artefaktı (Kenor): "atış başına 1–2 asker öldürür" → temel kule büyük olasılıkla atış başına 1 öldürür.
- Geliştirici yorumu (Steam): "Rudo yeni başlayanlar içindir; oyuncu köyü tamamen boşaltmanın
  kötü fikir olduğunu anlayınca Rudo en zayıf kahraman olur."

### Kadro (4 kabile × 4 kahraman = 16; etkinlik kahramanları ayrıca, örn. Sato'Shii)

**Shrooms (klasik mantarlar)**
- **Rudo** (başlangıç, ücretsiz, savunma): Defensive Walls (bina savunması ×1.25–1.35, 5–10 sn) ·
  Boots of Swiftness (alanda +%45–65 hız) · Magic Star (+1 moral, 5–10 sn moral düşmez) ·
  Sabotage (30–45 askerlik saldırı başlatır).
- **Ayner** (saldırı): Shackles of War (düşman askerlerini binaya 8–12 sn zincirler) ·
  Equate Morale (herkesin moralini eşitler) · Rage (×1.5–1.75 saldırı, ×1.1–1.3 hız) ·
  Ring of Fire (alanda 100–1000 asker öldürür).
- **Kenor:** Tower Defense (dost köy/demirhane 6–8.5 sn aynı seviye kuleye döner) · Explosive
  Shells (kule mermisine alan hasarı) · Close Ranks (sonraki dalga %125–150 hızlı) · Bomb
  (binadakilerin %75–95'i + çevredekiler ölür).
- **Wilford** (ekonomi): Builder (anında bedava yükselt/dönüştür) · Production Transfer
  (tüm köylerin üretimi 8–12 sn tek binaya akar) · Arithmetical Mean (bir oyuncunun tüm
  binalarındaki askerleri eşitler) · Golden Morale (3–5 sn 5 yıldız moral).

**Proteus (uzaylılar, fizik bükme)**
- **Marty-O** (bilgi/kontrol): Spy (düşman sayısını gösterir, üretimi yavaşlatır) · Fog of War
  (15 sn sis; kuleler sisteki askere ateş edemez) · Hypnosis (binadaki askerlerin %70–80'ini
  ele geçirir) · Energy Shield (geçen düşmanı öldüren kalkan).
- **Cree** (hareket): Teleport (askerlerin %50–75'ini dost binaya ışınlar) · Invisibility
  (10–15 sn görünmezlik) · Reverse (alandaki düşmanları geri yollar) · Assault Force
  (binaya 75–100 asker ekler).
- **Zik** (zaman): Secret Service (saldıranları gösterir) · Time Loop (düşmanları 3 sn önceki
  konumuna döndürür) · Shortcut (sonraki dalgadan bir kısmı hızlı varır) · Chain Reaction
  (tek renkten 70–100 asker yok eder).
- **Pix-O:** UFO (alana ateş) · Accelerating Pulse (anlık hızlandırma) · Energy Aura / Gravity
  (her askerin etrafında temasla öldüren kalkan; düşmanı havaya kaldırıp düşürme).

**Shii'Mori (amazonlar, elementler)**
- **Stella:** Speed Up Production (köy üretimi +%150–200) · Silence (3.5–6 sn kimse yetenek
  kullanamaz) · Decrease Defense (binanın savunmasını 1.5–2.4 sn sıfırlar) · Treason
  (alandaki 30–40 düşman askerini kendi tarafına çevirir).
- **Trini:** Freeze Building (binayı 5–8 sn işlevsiz bırakır) · Beehive (50–100 askeri havadan
  yollar) · Ring of Frost (8–12 sn dondurur) · Tornado (değdiğini öldüren, binalardan asker
  emen kasırga).
- **Dora:** Accelerating Vortex (geçenlere %150 hız) · Freeze Morale (10–15 sn herkesin
  morali donar) · tavuğa çevirme (düşmanların büyü/moral/demirhane etkisi silinir, saldırı
  −%20–40) · Magnet (çevredeki tüm askerleri binaya çeker).
- **Chia:** Totem of Rage (alana ekstra demirhane etkisi) · Rain (yavaşlatma) · Rolling Stones
  (askerler kayaya döner: çok hasar verir ama bina alamaz) · Sandstorm (düşmanlar yolunu
  kaybeder, bir kısmı nötre döner).

**Grims (nekromanserler, ölüm)**
- **Pahom:** Downgrade (düşman bina seviyesini 1 düşürür) · Resurrection (son 5 sn'de ölenlerin
  %80–100'ünü diriltir) · Home (alandaki askerleri çıkış noktasına döndürür) · Panic
  (binadakilerin %85–100'ünü dışarı kaçırır).
- **Ankh:** Soul Hunter (kule menzili +%120–150; vurulanlar Ankh askeri olarak doğar) ·
  Invincibility (bina yenilmez ama içindeki kendi askerini saniyede 6 tüketir) · Ring of
  Slow-Mo (2–3 kat yavaşlatma) · Plague (bulaşıcı salgın: saniyede 2–4 ölüm, üretim düşer).
- **Klotz:** Turncoats (düşman köyün ürettikleri 8–10 sn Klotz'a koşar) · Charm (dost binaya
  saldırı engelleyen kalkan) · Exchange (düşman binasını rastgele kendi binanla takas) ·
  Concomitant Casualties (binada öldürülen askerler en yakın 3–5 düşman binasında da ölür).
- **Mouro:** Unholy Attack (yerden iskelet birliği) · Skill Steal (rakibin son yeteneğini
  kopyalar) · Bloody Victim (kaybedilen asker moral kazandırır) · Cauldron (düşman binayı
  1. seviye nötr yapıp kazanla kapatır).

### Yetenek arketipleri (kendi tasarımımız için)
| Arketip | Örnek etki |
|---|---|
| Savunma buff'ı | bina savunması ×, kalkan, yenilmezlik |
| Saldırı buff'ı | saldırı ×, hız +%, ekstra demirhane |
| Ekonomi | üretim hızlandırma, bedava yükseltme, üretimi aktarma, asker ekleme |
| Alan hasarı | ateş halkası, bomba, kasırga, salgın |
| Kontrol | dondurma, yavaşlatma, geri gönderme, zincirleme, susturma |
| Dönüştürme | hipnoz, ihanet, takas, ruh çalma |
| Bilgi | casus, sis, gizli saldırıyı gösterme |
| Moral | +1 yıldız, moral eşitleme, moral dondurma |

---

## 7. Modlar [D]

| Mod | Kural |
|---|---|
| Conquest (Fetih) | Tüm düşman binalarını al |
| Domination | Tüm domination köylerini al; rakip hepsini alırsa geri almak için 1 sn |
| King of the Hill | Her oyuncu 300 puanla başlar (2v2'de takım 600); tutulan her tepe köyü −1/sn; ilk 0'a inen kazanır (puanlar ondalıklı) |
| Kampanya | 4 bölüm (kabile başına) × 50 görev, boss savaşları; zorluk kademeli açılır |
| Skirmish / Özel | Botlara veya arkadaşlara karşı, 29 harita (PC 2017) |
| Online | 1v1, 2v2, 1v1v1, 1v1v1v1; dereceli (Elo eşleştirme), tekrar izleme, izleyici modu |

---

## 8. Meta ilerleme ve para kazanma

- **Trophy Road** (dereceli puan yolu): toplam puan = tüm kahramanların puan toplamı;
  yüksek puanlı kahramanla kazanmak daha az puan verir → farklı kahraman oynamaya teşvik.
  Sezon 1 takvim ayı; sezon sonunda 500 üstündeki puanın %50'si silinir.
  Özellikler puanla açılır: Premium 200, Mushroom Pass 250, King of the Hill 400, Günlük görevler
  600, Pasif yetenekler 650, Domination 850, Artefakt dövme 1000, 1v1v1 1300, 1v1v1v1 1700, 2v2 2000.
- **Sandıklar:** zamanlı açılır; reklam izlemek süreyi 1 saat kısaltır; 10 reklam → özel sandık;
  mağazada 4 saatte bir bedava sandık.
- **Kartlar + altın:** kahraman yeteneklerini yükseltir.
- **Kahraman ruhları:** yeni kahraman açar.
- **Rünler:** profil seviyesi başına 4, kahraman açma, yetenek yükseltme, sandık. Pasif ağaçlar için.
- **Pasif yetenek ağaçları** (rün + altın): Tahta → Bakır → Demir → Gümüş → Altın → Elmas;
  sırayla açılır. İngilizce sayfa (2019–2022) 6 ağaç diyor. Rusça sayfa Ağustos 2022'de
  güncellenmiş ve 10 kademe (I–X) diyor → sayı zamanla 6'dan 10'a çıkmış. Her ağacın tüm
  pasifleri bitmeden sonraki açılmaz. Toplam 26 pasif: 15 sıradan, 7 güçlü, 4 epik. Değeri
  bilinen tek pasif hareket hızı (+%3 / +%7 / +%15). Moral pasifleri 4.18'de (Ara 2021) yeniden
  dengelendi (6 seviye): moral bekleme +%3…+20, düşüş hızı −%4…−25, kule puanı +%15…+100,
  yükseltme puanı +%2…+12, kayıp puanı −%4…−25. Sıradan (yükseltme/dönüşüm hızı, moral düşüşü, enerji, sandık hızı),
  Güçlü (köy kapasitesi, kule menzili/hızı, üretim hızı, sıra yoğunluğu, hareket hızı),
  Efsanevi (demirhane saldırısı, koruma, köy ve kule savunması).
- **Artefaktlar:** kahraman başına 4 yuva (silah, zırh, kolye, büyü parşömeni → 5. yetenek).
  Nadirlik: Gri, Yeşil, Mavi, Mor, Sarı (Efsanevi), Kırmızı (Mitik). Efsanevi silah saldırı +%8,
  zırh bina savunması +%8, kolye üretim hızı +%8; ayrıca yeteneği değiştiren özel etkiler.
- **Para birimleri:** altın (yumuşak), elmas (premium), kahraman ruhları, rünler, etkinlik paraları.
- **Mushroom Pass** (sezonluk geçiş), Premium abonelik, etkinlikler ve kozmetik skinler.
- **Yetenek şarjları:** kahraman yetenekleri sınırlı "şarj" harcıyor; Mayıs 2018'de tüm kahramanlar
  için iki katına çıkarıldı (mobilde üst sınır 26). Pasiflerde şarj kapasitesi ve dolum hızı var.
- **Dereceli sistem değişiklikleri (resmi):** çok oyunculu maçta kaybetmenin cezası azaltıldı;
  10 maçta en fazla 2'şer Triplex/Quadrex/Tepe/Domination; Aralık 2024'te "üst lig rakiple
  eşleşme çok azaltıldı"; harita rotasyonu 2 haftada bir 30–50 harita.
- **PC:** Ağustos 2019'da Steam sürümünde pasif yetenekler tamamen kaldırıldı ve PC oyuncuları
  yalnızca birbirleriyle eşleşir oldu.

---

## 9. Oyuncu ve eleştirmen şikayetleri

Play Store (2026 yorumları):
- **Pay-to-win:** pasifler, kart seviyeleri ve artefaktlar PvP'de doğrudan istatistik avantajı veriyor.
- **Agresif satın alma pop-up'ları:** her girişte ve maç sonunda.
- **Eşleştirme:** "üst üste 20 maç kaybettim".
- **Hesap/ilerleme kaybı**, yavaş destek.

Eleştirmenler ve tasarım analizi (DTF):
- "Güzel fikirler var ama yeni fikir yok" (Pocket Gamer, 3.5/5).
- **Pozitif geri besleme döngüsü:** çok binası olan daha da güçlenir; kahraman yeteneklerinin
  çoğu tek bina/birim hedefli olduğundan oyunu çevirmeye yetmiyor. KeenGamer: "binaların
  ~%70'ini alan kazanmış sayılır."
- **Köyü boşaltma tuzağı:** tamamını göndermek köyü savunmasız bırakıyor.
- **Renk karmaşası:** oyuncunun rengi maçtan maça değişiyor; 2v2'de kimin kim olduğu zor okunuyor.
  Öneri: sabit renkler (sen hep aynı renk, müttefik yeşil).
- **Atlanamayan eğitim** sinir bozucu.
- Bazı görevler oyuncuyu çok dezavantajlı başlatıyor; rakibin kahraman yetenekleri ezici
  gelebiliyor; hikaye zayıf (GamingTrend, 85).

Övülenler: basit kontrol + derin taktik, kısa maçlar, kahraman yeteneklerinin maçları
taze tutması, sevimli görsel stil, binlerce askerin aynı anda akışı.

---

## 10. Hâlâ belirsiz olanlar

| Soru | Durum | Bizim için önemi |
|---|---|---|
| Kule atış hızı birimi | **Çözüldü: dakikada atış** (PS wiki tablosu) → saniyede 1.5 / 2 / 2.5 / 3 | — |
| Kule atış başına kaç asker öldürür | **Çözüldü (güçlü ipucu): 1** (stüdyo kodundan türeyen AI: "one unit per shot"; resmi CN hesabı; LevelWinner). Geçen askerleri de vurur | — |
| Nötr binalar üretir mi | **Çözüldü: üretmez** (iki ayrı video gözlemi) | — |
| Demirhane saldırı çarpanı | **Çözüldü: 1.50 / 1.75 / 1.90 / 2.00** (oyun içi çubuk; 2019 yaması sonrası maçta 1 demirhane = ×1.50 tekrar ölçüldü) | — |
| Ayner Rage | **Çözüldü: %150–175** (resmi yama notu) | — |
| Bölüm sayısı | **Çözüldü: 4 × 50** (3. bölüm Şubat 2019; 4. bölüm videoları ~2022) | — |
| Kahraman sayısı | **Çözüldü:** çıkışta 12 → Sato'Shii Ara 2017 (13.) → Wilford Eki 2018 → 3. bölümle +4 (Şub 2019) → bugün ~23 | — |
| Yükseltme sırasında üretim | **Çözüldü: sürer, eski seviyenin hızıyla** (video, kare kare); yeni hız yükseltme bitince başlar | — |
| Yükseltme sırasında savunma | Doğrudan kanıt yok; bina bitene kadar eski seviyede sayılıyor (Pahom iptali) → büyük olasılıkla eski savunma | Düşük |
| Kısmi moral güneşi etkisi | **Çözüldü: sayılmaz** (resmi Steam duyurusu + video: değerler yalnızca tam güneşte değişiyor; ara değerler ~0.8 sn'lik animasyon) | — |
| Pasif ağaç sayısı | **Çözüldü:** 6 ağaç (2019–22) → 10 kademe (RU sayfa, Ağustos 2022 güncellemesi). PC'de 2019'da pasifler kaldırıldı | — |
| Moral bedelleri toplam mı eşik mi | **Büyük olasılıkla geçiş bedeli** (EN "Level Up Cost", RU «Стоимость перехода», "bir seviyeden diğerine geçmek için") → 0'dan 5'e toplam 15 500 | Düşük |
| Kapasite üstü askerler erir mi | **Büyük olasılıkla erimez** (hiçbir kaynakta yok; stüdyo AI kodu erime modellemiyor; kule 28 sn sabit kaldı). Üretim hem köyün kendi kapasitesinde hem küresel tavanda durur | Düşük |
| Dalgaların binadan çıkış aralığı | **Kısmen:** moral 4'te 29 asker ~0.6 sn'de çıktı (≈45–50/sn); stüdyo AI kodunda aralık = sıra mesafesi / asker hızı. Kesin sabit bilinmiyor | Kendimiz belirleyeceğiz |
| Güncel sürüm değerleri | Tablolar 2017–2018; 2021–22 maçında çubukla tekrar doğrulandı (moral, demirhane). mw2.su'daki son yama notu 4.38 (Ekim 2023); 4.18'de (Aralık 2021) moral pasifleri yeniden dengelenmiş | Orta: başlangıç dengemiz bu sayılar |

Kalan iki küçük boşluk (yükseltme sırasındaki savunma, sıra aralığının tam sabiti) oyunun
kendi verisi olmadan kesinleşmez. Bunları test ederek biz belirleyeceğiz.

---

## 11. Bizim oyun için çıkarımlar

**Denge kararı (9 Ara 2026):** Başlangıç dengesi olarak MW2'nin sayılarını alıyoruz. Bunlar
yıllarca oynanıp ayarlanmış, kanıtlanmış değerler. Oyun kuralları ve sayılar genellikle telifle
korunmaz; korunan şeyler isim, görsel, müzik, metin, kod ve harita tasarımıdır.
- **Doğrudan alınacaklar:**
  - Köy, kule ve demirhane tabloları; yükseltme ve dönüşüm bedel ve süreleri.
  - Savaş formülü; moral tablosu, puan kazanma/kaybetme ve hareketsizlik cezası.
  - Enerji (500 / +2.5 sn / 0.45 × k); yetenek yuvası bedelleri ve bekleme süreleri.
  - Küresel nüfus tavanı; 8'li sıralar; asker hızı.
- **Pasifler ve artefaktlar olmadan başla:** MW2'nin PC sürümü de 2019'dan beri pasifsiz
  oynanıyor, yani bu temiz ve dengeli bir taban.
- **Bizim belirleyeceklerimiz:**
  - Mesafe ölçeği: harita boyutu, kule menzilinin mutlak değeri, 90 birim/sn'nin bizim
    ekrandaki karşılığı.
  - Sıra aralığı.
  - Kahraman yetenekleri: kendi kahramanlarımız, kendi yeteneklerimiz.
  - Haritalar: kendi tasarımımız.
- Haritalar ve yetenekler farklı olacağı için ilk testlerde küçük ayarlar gerekebilir.

**Al (türün kanıtlanmış çekirdeği):**
- Düğüm ele geçirme + yürüyen asker akışı (yolda savaş yok) + yüzde ile gönderim.
- Üç rol: üretim / savunma / küresel buff binası, aralarında sabit bedelli dönüşüm.
- Yükseltme bedelinin asker olması (ekonomi = ordu, tek kaynak) + küresel nüfus tavanı.
- Momentum mekanizması (moral benzeri) + hareketsizlik cezası.
- Enerjiyle dolan 4 aktif yetenek (100/200/300/400 gibi artan maliyet); geç oyunda hızlanma.
- Mekanikleri kampanyada kademeli açmak; 3–5 dakikalık maçlar.

**Kaçın (oyuncuların en çok kızdığı yerler):**
- Dereceli PvP'de parayla alınan istatistik avantajı.
- Agresif pop-up'lar, zamanlı sandık + reklam duvarı.
- Adaletsiz eşleştirme; atlanamayan eğitim; değişen oyuncu renkleri.

**Farklılaş (yeni fikir eksikliği en büyük eleştiri):**
- Kendi tema, kabileler ve kahramanlar.
- Kartopu etkisini kıran mekanikler (ör. çok binası olana artan bakım, alan etkili geri dönüş yetenekleri).
- Harita mekanikleri (köprüler, nehirler, hava durumu, döner yollar) ile çeşitlilik.
- Adil ve öğretici yapay zeka + kısa öğretici kampanya.
