# BigWars — MVP Planı (v1)

Tarih: 9 Aralık 2026 · Durum: taslak, onay bekliyor · Dayanak: [mw2-analiz.md](mw2-analiz.md)

---

## 1. MVP nedir?

**Tek cümle:** Telefonda, yapay zekâya karşı 1'e 1 oynanan, 3–5 dakikalık bina ele geçirme
strateji oyunu. Hiç yetenek yok; kazananı sadece asker yönetimi belirler.

> **Asıl hedef: PvP çok oyunculu.** BigWars insanların birbirine karşı oynaması için yapılıyor.
> MVP yapay zekâya karşı, çünkü önce oyunun eğlenceli olduğunu ucuza kanıtlamak gerekiyor.
> Ama her karar PvP'ye göre verilir:
> - Çekirdek deterministik: aynı komutlar her cihazda aynı sonucu verir.
> - Oyuncu, bot ve ağ aynı komutları kullanır (K11).
> - Aynı çekirdek ileride sunucuda da çalışır.
>
> PvP, MVP'den hemen sonraki ilk iştir (§5).

| MVP'de VAR | MVP'de YOK (sonraki fazlara) |
|---|---|
| Köy (üretim), kule (savunma), demirhane (küresel güç) | Aktif yetenekler (kahraman yetenekleri) |
| Yükseltme ve dönüşüm (bedeli askerle ödenir) | Pasif yetenekler, artefaktlar |
| Savaş formülü, ele geçirince seviye düşmesi | Enerji (yalnızca yetenekler için vardı) |
| **Moral** (yetenek değil, çekirdek kural; geri dönüş mekanizması) | Kahramanlar |
| Küresel nüfus tavanı, nötr binalar, kuleler | Çok oyunculu (PvP), dereceli, sıralama: MVP'den hemen sonra, asıl hedef |
| Yapay zekâ: 3 zorluk | Domination, Tepenin Kralı, 2v2, 3–4 kişilik |
| 5 harita, kısa ve atlanabilir öğretici | Kampanya, mağaza, para, sandık, reklam |
| Android sürümü | iOS (Mac gerektirir; MVP sonrası) |

**Denge:** MW2'nin sayıları, pasifsiz hâliyle (analiz §11, "Denge kararı").

**MVP'nin cevaplaması gereken tek soru:** *Bu oyun eğlenceli mi?* Ölçüt: test oyuncuları
maç bitince "bir tane daha" diyor mu, kontroller telefonda rahat mı?

---

## 2. Beyin fırtınası

### 2.1 Temel mimari kararları

1. **Önce simülasyon, sonra görüntü.** Oyunun kuralları ekrandan bağımsız, saf bir kod
   katmanı ("çekirdek") olur. Ekran sadece çekirdeği çizer.
   - Kuralları ekransız test edebiliriz (MW2 sayılarıyla birebir mi?).
   - Botları birbirine karşı binlerce kez oynatıp harita dengesini ölçebiliriz.
   - İleride PvP sunucusu aynı çekirdeği kullanır; tekrar izleme (replay) bedavaya gelir.
2. **Deterministik, sabit adımlı simülasyon.** Örn. saniyede 20 adım ve tam sayı veya
   sabit noktalı matematik. Aynı başlangıç ve aynı komutlar her zaman aynı sonucu verir.
   PvP ve tekrar izleme için şart; sonradan eklemek çok zor, baştan yapılmalı.
3. **Tüm sayılar tek bir denge dosyasında** (`balance.json`). Köy, kule, demirhane tabloları,
   moral puanları ve hızlar burada durur; kodda sabit sayı olmaz. Ayar yapmak için kod
   değişmez.
4. **Askerler sıra sıra simüle edilir, tek tek çizilir.** Çekirdek "8'lik sıra" grubunu takip
   eder (konum, sayı, sahip). Ekranda her asker ayrı görünür. Böylece binlerce asker ucuza
   gelir.
5. **Haritalar veri dosyasıdır** (JSON): binalar (tür, seviye, sahip, asker, konum), engeller.
   Haritalar basit bir editörle yapılır, koda gömülmez.
6. **MW2'nin şikayet edilen yerlerinden baştan kaçın:**
   - Öğretici kısa ve atlanabilir.
   - Sen her maçta aynı renktesin (örn. hep mavi).
   - Renkler renk körlüğüne uygun.
   - Parayla güç yok.

### 2.2 Motor seçimi (öneri)

| | Unity (C#) | Godot (GDScript/C#) | **TypeScript + Phaser + Capacitor** |
|---|---|---|---|
| Mobil performans | Çok iyi | İyi | İyi (2D için yeterli; düşük uç Android'de test şart) |
| Geliştirme hızı | Orta (ağır editör) | İyi | **En hızlı** (tarayıcıda anında dene) |
| Benim test edebilmem | Zor (editör gerekir) | Orta | **Kolay**: tarayıcıda açıp kendim oynayıp ölçebilirim |
| Ekransız çekirdek + bot testleri | Mümkün | Mümkün | **Doğal** (Node'da aynı kod çalışır) |
| İleride PvP sunucusu | Ayrı sunucu kodu | Ayrı sunucu kodu | **Aynı çekirdek** sunucuda da çalışır |
| Reklam/IAP eklentileri | En olgun | Zayıf | Yeterli (Capacitor eklentileri) |
| Maliyet | Ücretsiz katman, lisans koşulları | Ücretsiz, açık kaynak | Ücretsiz, açık kaynak |

**Önerim: TypeScript + Phaser + Capacitor.** Oyun 2D, mantığı hafif. Darboğaz grafik değil,
kurallar ve dengeyi doğru kurmak. Bu yığın en hızlı denemeyi, en kolay testi ve ileride
PvP'ye en kısa yolu veriyor. Çekirdek motor bağımsız olduğu için gerekirse ileride ekran
katmanı başka motora taşınabilir.

### 2.3 Kontroller (mobil)

- **Gönderme:** binadan hedefe parmakla sürükle → seçili yüzde yola çıkar.
- **Yüzde seçici:** ekran kenarında %25 / 50 / 75 / 100.
- **Çoklu seçim:** bir binadan başlayıp parmağı diğer binaların üstünden geçirerek seç,
  hedefte bırak. MW2'deki üç parmak hareketine gerek kalmaz.
- **İki parmak:** bir parmak kaynakları tutarken ikinci parmakla hedefe dokun; seçim kalır,
  başka hedeflere de dokunulabilir. Yüzde düğmesi de başka parmakla her an değişir;
  gönderim, gönderildiği andaki yüzdeyle yapılır.
- **Bina menüsü:** binaya dokun → halka menü: Yükselt (bedeli yazar) · Kuleye çevir (30) ·
  Demirhaneye çevir (30) · Köye çevir (30).
- **Bilgi:** binaya basılı tut → savunma %, kapasite, seviye. Basılı tutmak seçimi bozmaz.
- **Menüler:** ana menü (oyna, rakip seçimi, kılavuz); oyunda sol üstte duraklatma
  (devam, yeniden başla, kılavuz, ana menü). Uygulama arka plana geçince maç duraklar.
- "Yılan" tekniği (art arda %25 gönderme) kurallardan kendiliğinden çıkar; ayrıca kodlanmaz.

### 2.4 Haritalar

- 1v1, ayna simetrik, 10–20 bina. Her oyuncunun bir ana köyü var, ortada nötrler.
- Her binadan her binaya gönderilebilir. Yollar aradaki binaların etrafından dolanır;
  harita yüklenirken her bina çifti için bir kez hesaplanır (K5.5). Engelli haritalarda
  (Faz 4) aynı yere A* gelecek.
- Mesafe ölçeği: MW2'deki "90 birim/sn" bizim ekranda belirlenecek. Başlangıç hedefi:
  haritanın bir ucundan öbür ucuna yürüme ~10 sn. Kule menzili de buna göre ayarlanır.
  Gri kutu testinde ayarlanır.
- Harita bölgeleri (hızlandırıcı, üretim artırıcı vb.) MVP'de yok.

### 2.5 Yapay zekâ

- **Mimari:** AIVERSE'teki stüdyo yapay zekâsından esinlenen bir **sıralayıcı**. Kod
  kopyalanmaz. Her saniye her bina için olası hamleler puanlanır: savun, yükselt, takviye et,
  saldır, dönüştür. En iyisi uygulanır.
- **Gereken asker hesabı:**
  savunan × (savunma / saldırı) + yoldaki kulelerin öldüreceği + hedefin yolda üreteceği.
- **Zorluk ayarları:**
  - tepki gecikmesi,
  - hata payı,
  - dakikadaki hamle sınırı,
  - aynı anda tek yükseltme,
  - en fazla hedef sayısı.
- **Oyuncu hızına uyum:** botun komut sıklığı oyuncununkine yakın tutulur; ne çok hızlı ne
  çok yavaş olur.
- **Denge aracı:** bot bota karşı, ekransız, binlerce maç. Ayna haritada her iki taraf
  %45–55 kazanmalı.

### 2.6 Riskler

| Risk | Etkisi | Önlem |
|---|---|---|
| Düşük uç Android'de akıcılık | Oyun takılır | Faz 2'de ucuz bir telefonda test; askerler toplu çizim (sprite batch) |
| Kontroller telefonda zor | Oyuncu bırakır | Faz 2'de 5 kişiyle erken test; kontrol bir karar kapısı |
| Yapay zekâ ya aptal ya haksız | Sıkıcı ya da sinir bozucu | Zorluk ayarları + bot-bot ölçüm + insan testi |
| Kapsam şişmesi | MVP hiç bitmez | §1 tablosundaki "YOK" listesine dokunulmaz |
| Mesafe ve hız ölçeği yanlış | Maç çok yavaş ya da çok hızlı | Denge dosyasından ayarlanır, kod değişmez |
| MW2'ye fazla benzemek | Mağaza reddi, hukuki risk | Kendi isim, tema, görsel, harita, ses; sadece kurallar ve sayılar ortak |

---

## 3. Fazlar

Her faz bir **çalışan çıktı** ile biter. "Bitti" ölçütü sağlanmadan sonraki faza geçilmez.

### Faz 0 — Hazırlık ve kararlar
**Amaç:** Temeli atmak.
- **Kararlar:** motor (§2.2), önce Android. Tema Faz 5'e kadar bekleyebilir.
- **Proje iskeleti:** çekirdek, ekran ve araçlar ayrı klasörlerde. Test altyapısı, git deposu.
- **`balance.json`:** analizdeki tüm MW2 sayıları tek dosyada.
- **Kural kitabı (`docs/kurallar.md`):** analizden süzülmüş, tartışmasız, MVP'ye ait kurallar.
  Kodun "doğru"su bu belge olur.

**Bitti:** boş proje tarayıcıda ve Android'de açılıyor; testler çalışıyor; kural kitabı ve
denge dosyası onaylandı.

**Durum (9 Ara 2026):** iskelet, Android derlemesi ve performans kapısı tamam
([performans-kapisi.md](performans-kapisi.md)). Kural kitabı ve `src/core/balance.json`
yazıldı ve onaylandı (kullanıcı kararları bize bıraktı).

### Faz 1 — Çekirdek simülasyon (ekransız)
**Amaç:** Oyunun tüm kuralları, ekransız ve test edilmiş olarak.
- **Binalar:**
  - Köy, kule ve demirhane; seviyeler, kapasite, üretim.
  - Yükseltme: bedel ve süre; yükseltme sırasında eski hızla üretim.
  - Dönüşüm: 30 asker, 5 sn, 1. seviyeden başlar.
- **Gönderme ve savaş:**
  - Gönderme yüzdeleri, 8'lik sıralar, sıra aralığı, yol üzerinde yürüyüş, yolda savaş yok.
  - Savaş: her sıra binaya girerken `ölen = (saldırı / savunma) × sıra`. Ele geçirince
    seviye düşer, 1 sn içinde geri alınırsa düşmez.
- **Kule:** menzil ve atış hızı, atış başına 1 ölü, yoldan geçenleri de vurur, nötr kule
  herkesi vurur.
- **Demirhane:** küresel çarpanlar, en fazla 4 sayılır.
- **Moral:** puan kazanma/kaybetme, seviye geçiş bedelleri, hareketsizlik cezası, kısmi
  güneş sayılmaz.
- **Nüfus ve maç:** köy kapasitesi ve küresel tavan; kazanma ve kaybetme.
- **Komut arayüzü:** gönder, yükselt, dönüştür. Bu arayüzü ileride oyuncu, bot ve ağ aynı
  şekilde kullanır.
- **Komut satırı aracı:** iki basit bot birbirine karşı maç oynar, sonucu yazar.

**Bitti** (örnek testler):
- 1. seviye köy 3 sn'de 1 asker üretiyor.
- Moral 0, demirhane yok, 30 askerli 2. seviye köye 40 askerle saldırı: köy ele geçiyor,
  içeride ~6 asker kalıyor, köy 1. seviyeye düşüyor.
- Yükseltme sırasında üretim eski hızla sürüyor.
- 5. demirhane bonus vermiyor; nüfus tavanında üretim duruyor; yarım güneş bonus vermiyor.
- Aynı başlangıçla 1000 maç, 1000 aynı sonuç (determinizm).
- 1000 bot maçı bir dakikadan kısa sürede bitiyor.

**Durum (9 Ara 2026):** tamamlandı.
- **Kod:** çekirdek `src/core/`, botlar ve maç yürütücüsü `src/ai/`, test haritası
  `src/content/maps/duel-01.json`. Komut satırı aracı: `npm run botmatch -- --help`.
- **Testler:** 37 test geçiyor. Yukarıdaki örneklerin hepsi var.
- **Ölçümler (masaüstü, tek çekirdek):**
  - 1000 maç 3,4 sn sürdü; saniyede ~440 bin adım.
  - Aynı tohumla oynanan 1000 maçta 1 farklı sonuç çıktı: hepsi aynı.
  - Ayna maçlarda 1. oyuncu %49–51 kazanıyor (2000'er maç).
  - Reddedilen bot komutu: 0.
- **Faz 2'ye not:** bot maçları ortalama 1 dk 15 sn – 2 dk 35 sn sürüyor; hedef 3–5 dk.
  Mesafe ölçeği Faz 2'de ayarlanacak.

### Faz 2 — Gri kutu prototip (oynanabilir)
**Amaç:** "Eğlenceli mi?" sorusunu ilk kez telefonda test etmek. Görsel yok, sadece
şekiller: daireler binalar, noktalar askerler.
- **Ekran:** çekirdeği çizen katman. Bina sayıları, sıralar, kule atışları, ele geçirme anı.
- **Kontroller:** §2.3'teki tüm kontroller.
- **Arayüz:**
  - Üst çubukta iki oyuncunun toplam askeri.
  - Moral güneşleri.
  - Savunma / saldırı / hız çubuğu.
  - Bina menüsü.
- **Yapay zekâ ve harita:** basit "açgözlü" bot; tek test haritası.
- **Ayar:** mesafe ölçeği ilk kez burada belirlenir (maç 3–5 dk olacak şekilde).

**Bitti:**
- Ucuz bir Android telefonda 1000 asker ekrandayken akıcı.
- Baştan sona bir maç oynanabiliyor.
- 5 kişi denedi ve geri bildirimleri yazıldı.

**Karar kapısı:** Kontroller ya da temel his kötüyse Faz 3'e geçilmez; önce düzeltilir.

**Durum (9 Ara 2026):** oynanabilir sürüm hazır; telefonda insan denemesi bekleniyor.
- **Kod:** `src/game/` (ekran, kontroller, arayüz), `src/render/` (ortak çizim). Adres
  çubuğu ayarları: `?bot=saldirgan|ekonomist`, `?think=20`, `?seed=5`, `?play` (menüyü
  atla), `?demo` (iki bot oynar). `?bench` Faz 0 testini açar.
- **Yapılanlar:**
  - Sürükle-bırak gönderme ve geçilen binaları birlikte seçme.
  - Halka menü (yükselt, dönüştür), basılı tutunca bilgi, yüzde seçici.
  - Üst çubuk, moral güneşleri, çarpanlar, başlangıç ve maç sonu ekranı.
  - Android'de tam ekran.
- **Rakip:** Faz 3 ile Kolay, Orta, Zor (aşağıda). Eski `ekonomist` ve `saldirgan` adresle seçilebilir.
- **Mesafe:** ana köyden ana köye yürüyüş ~12 sn; plandaki başlangıç hedefi (~10 sn)
  ile uyumlu. Kesin ayar insan denemesinden sonra.
- **Performans dersi:** Phaser 4'te `Graphics` ve şekil nesneleri her karede yeniden
  üçgenleniyor. Bu yüzden şekiller açılışta atlasa çizilip resim olarak gösteriliyor.
  - Kare başına çizim süresi 9,7 ms'den 1,7 ms'ye indi (masaüstü, 1×).
  - 4× yavaşlatmada oyunun kare başına işi 5,8 ms.
  - Sık değişen sayılar `Text` yerine bitmap yazı tipiyle yazılıyor, çünkü `Text` her
    değişimde dokuyu yeniden çiziyor.
- **İlk geri bildirimden sonra eklenenler:**
  - Ana menü, duraklatma menüsü (yeniden başla dahil) ve kısa kılavuz. Kılavuz ilk oyunda
    kendiliğinden açılır.
  - İki parmakla gönderme; basılıyken yüzde değiştirme.
  - Menü açıkken başka binaya dokununca onun menüsü açılıyor.
  - Askerler binaların etrafından dolanıyor (çekirdek kuralı, K5.5).
  - Rakibin savunma, saldırı ve hız yüzdeleri sağ altta.
  - Yollar binaya teğet yaklaşıp yayla dolanıyor; en sert dönüş 18,6°. Her 8'li sıra binanın
    iki yanına bölünüp sonra birleşiyor (K5.5).
  - Yarım sıralar binanın daha yakınından geçiyor. Askerler yavaşladı: 90 → 60 birim/sn
    (geri bildirim: "çok hızlı"). Ana köyden ana köye ~18 sn.
  - Aynı botla 1000 maçta taraf dengesi %50,3 / %49,7. Belirlenimlilik korunuyor.
- **Telefonda akıcılık (10 Ara 2026, Mali-G72):** menüdeki gizli test, 1049 asker yoldayken
  59,6 fps, takılma %0,3, kare aralığı p95 19,9 / p99 24,6 ms, işlem 6,2 / 8,2 ms. "1000 asker
  akıcı" ölçütü geçti.
- **2, 3, 4 oyuncu ve 2v2 (K12):** menüde maç türü seçiliyor (1v1, 3 kişi, 4 kişi, 2v2).
  - Haritalar: duel-01 ve quad-01 birebir ayna, trio-01 merkez etrafında 120° dönme.
  - Üst çubuk oyuncu başına renkli parça. Solda sen ve müttefikin, sağda rakipler; birden çok
    rakipte güneş satırları ve sağ alttaki çarpan satırları küçülüyor, haritaya binmiyor.
  - Elenince "Elendin" ekranı: izle, tekrar oyna, ana menü. Takım oyununda "Takımın kazandı".
  - Aynı tür botlarla 300'er maç, oyuncu yerine göre kazanma:
    - 1v1: %52,7 / %47,3.
    - 4 kişi: %22–29.
    - 2v2: %48,7 / %51,3.
    - 3 kişi (ekonomist): %33 / %33 / %33.
  - **Bilinen sorun (Faz 3, incelendi):** 3 kişide üç aynı botla üstteki yer zayıf; bkz. Faz 3 durumu.
    - Bina numaralarını ve oyuncu numaralarını değiştirmek bunu değiştirmiyor; zayıf olan hep
      üstteki yer.
    - Olası neden: 120° dönme kayan noktada birebir değil, yollarda piksel altı farklar kalıyor.
      Aynı adımda varışlarda (K1.5) bu fark kazananı seçiyor olabilir.
    - Faz 3'te bunu ölçüp düzelt.
- **Kalan:** 5 kişilik deneme ve geri bildirim.

### Faz 3 — Yapay zekâ
**Amaç:** Hem yeni başlayana hem iyi oyuncuya uygun rakip.
- §2.5'teki sıralayıcı, gereken asker hesabı ve zorluk ayarları.
- **3 zorluk:** Kolay (geç tepki, hata yapar), Orta, Zor (hızlı, hatasız, morali iyi kullanır).
- **Kalıplar:** savunmada takviye, morali yüksek rakibe saldırmama, demirhane zamanlaması,
  kuleli yollardan kaçınma.
- **Denge aracı:** bot bota karşı binlerce maç, harita başına kazanma oranı raporu.

**Bitti:**
- Kolay botu yeni başlayan yeniyor; Zor bot yeni başlayanı yeniyor.
- Ayna haritada bot-bot kazanma oranı her taraf için %45–55.

**Durum (10 Ara 2026): üç zorluk menüde.** `src/ai/SimpleBot.ts` içindeki `kolay`, `orta`, `zor`.
- **Farklar:**
  - Kolay: 2,5 sn'de bir düşünür, %30 dalar, %35'e kadar az asker yollar, savunmaz.
  - Orta: 1,25 sn'de bir düşünür, savunur, köyü 3. seviyeye kadar büyütür.
  - Zor: 0,5 sn'de bir düşünür, köyü 4. seviyeye kadar büyütür, %40 fazla askerle saldırır.
- **Ölçüm (1v1):** Zor, Orta'yı %83 yeniyor; Orta, Kolay'ı %100. Zor'a karşı taraf dengesi
  1v1 %53/47, 2v2 %47/53, 4 kişi %22–30. Maç ~4 dk.
- **Denenip atılanlar:** "gereken kadar yolla" ve "arka binalardan cepheye taşı" botu belirgin
  zayıflattı.
- **3 kişi:** aynı yeri hep tam ortadan geçen yollar dolandıran kural kayan noktaya
  duyarlıydı. Eksene hizalı yer öbürlerinin ayna görüntüsü gibi dolanıyordu. Kural toleranslı
  yapıldı; yolların şekli artık dönmeyle örtüşüyor (test var). Üç aynı Zor bot yine de 2. yeri
  hep eler. Neden: aynı botlar birebir eşit durumlarda hep aynı kararı veriyor; harita 0,000001°
  döndürülünce 2. yer %17–27'ye çıkıyor. İnsanlı maçta yer avantajı yok.
- **Kalan:** insanla deneme (Kolay'ı yeni başlayan yenebiliyor mu).

### Faz 4 — İçerik: haritalar ve öğretici
**Amaç:** Tekrar oynanabilirlik ve ilk izlenim.
- **Harita editörü:** basit, tarayıcıda; bina koy, engel çiz, JSON kaydet.
- **5 harita:** farklı karakterlerde.
  - Küçük ve hızlı.
  - Kuleli darboğaz.
  - Ortada demirhane.
  - Çok nötrlü.
  - Geniş, uzun maç.
- **Öğretici (en fazla 2 dakika, atlanabilir):**
  - gönder → ele geçir
  - yükselt
  - kule
  - demirhane
  - moral
- **Maç akışı ekranları:** maç sonu (kazandın/kaybettin, süre, asker istatistiği), harita ve
  zorluk seçimi, basit ayarlar (ses, titreşim).

**Bitti:** 5 harita denge aracından geçti; öğretici yeni bir kişiye denetildi.

### Faz 5 — Tema, görsel ve ses
**Amaç:** Oyuna kimliğini vermek.
- **Tema kararı** (aday fikirler için §4).
- **Görsel:**
  - Sanat yönü: renk paleti, sabit oyuncu renkleri, renk körü kontrolü.
  - Bina ve asker çizimleri, animasyonlar.
  - Ele geçirme, yükseltme ve kule atışı efektleri.
- **Ses:** müzik, efekt sesleri, titreşim.
- **Arayüz:** cilalama, yazı tipleri, Türkçe ve İngilizce metin.

**Bitti:**
- Tüm gri kutular yerini gerçek görsele bıraktı.
- Ucuz telefonda hâlâ akıcı.

**Durum (10 Ara 2026): orta çağ teması, ilk hâli.** Tema kararı: orta çağ savaşçıları
(kullanıcı isteği). Her şey kodla tuvale çiziliyor (`src/render/medieval.ts`); dosya yok.
- **Binalar:**
  - Köy: ahşap kulübe. Kule: taş gözcü kulesi. Demirhane: ocaklı taş atölye.
  - Çatı ve flama sahibin renginde. Sahipli demirhanenin bacası tüter.
- **Askerler:** demirhane sayısıyla gelişir: Köylü (sopa) → Mızrakçı → Muhafız (yuvarlak
  kalkan) → Şövalye (sorguç, pelerin) → Paladin (flamalı mızrak).
  - Aşama sol altta yazar. Değişince ekranda kısa bir bildirim çıkar.
- **Zemin:** çimen, ot, çiçek, taş, çalı, kenarda ağaçlar.
  - Binaların altı toprak.
  - Bina aralarına ve arayüzün altına süs konmaz.
- **Ölçüm:** 1072 asker, masaüstünde işlemci 4 kat yavaşlatılmış: 59,9 fps, kare başına
  işlem ortalama 7,5 ms. Telefonda yeniden ölçülecek.

**Durum (10 Ara 2026): görsel yenileme.** Kullanıcı "grafikler çok basit" dedi; güncel
mobil oyunlara yakın bir görünüm hedeflendi. Hâlâ hepsi kodla, açılışta bir kez çiziliyor;
oyun sırasında filtre yok (ucuz telefonda hız için).
- **Çizim dili:** ışık sol üstten, gradyanlar, bulanık yumuşak gölgeler, ince sıcak konturlar.
  Yardımcılar `src/render/paint.ts`'te.
- **Binalar** (`src/render/buildings.ts`): eğik 2.5B bakış.
  - Köy: ön alınlıklı, saz çatılı yarı ahşap ev.
  - Kule: yuvarlak taş gövde, mazgallar, sivri külah, dalgalanan flama.
  - Demirhane: kiremit çatı, baca, ocak ışığı, örs.
- **Zemin** (`src/render/terrain.ts`):
  - Üç katman gürültülü çimen. Binaların altında toprak meydan.
  - Binalar arasında toprak yollar: tekerlek izi ve çakıl.
  - Gölet, ot, çiçek, kaya ve çalı; kenarlarda ağaç.
  - Işık gradyanı ve kenar kararması.
- **Arayüz** (`src/render/ui-art.ts`):
  - Bina sayısı sahibin renginde kapsül rozette. Seviye altın yıldızlarla gösterilir.
  - Düğmeler gradyanlı, gölgeli, cam parlaklı; dokununca basılır. Seçili olan altın renkte.
  - Üst çubuk parlak, moral güneşleri ışınlı.
  - Yarı saydam kartlar: alt köşelerdeki çarpanlar, bina bilgisi, menü seçenekleri.
- **Efektler:**
  - Kule ok atar, ok kavisle uçar.
  - Ele geçirmede halka ve kıvılcım saçılır.
  - Yükseltme ve dönüşüm bitince altın parıltılar yükselir.
  - İlerleme halkası boncuklarla gösterilir.
- **Çoklu seçim:** artık ok çizilmez, seçili binalar yanıp söner. Tek binadan sürüklerken
  ok yine görünür.
- **Ölçüm:** masaüstünde 1075 askerle 60 fps.
- **Kalan:** ses, telefonda ölçüm, İngilizce metin.

**Durum (10 Ara 2026): 3B modellerden pişirilmiş binalar ve askerler.** Elle çizilen bina
ve asker kodu (`render/buildings.ts`, `render/medieval.ts`) kaldırıldı.
- **Kaynak:** Kenney'nin ücretsiz (CC0) paketleri: Castle Kit, Fantasy Town Kit, Mini
  Characters, Survival Kit. Yalnızca kullanılan modeller `art-src/kenney/` altında, her paketin
  lisansıyla.
- **Pişirme** (`bake.html`, `src/bake/`): `npm run dev` açıkken `/bake.html` açılır.
  - three.js modelleri oyunun bakışıyla çizer: dik izdüşüm, hafif yukarıdan, ışık sol üstten.
  - Her resim iki katmandır: kendi renginde resim (gölge ve kontur dahil) ve takım rengine
    boyanan gri katman (çatı, bayrak, giysi, sorguç, kalkan).
  - Sonuç `src/assets/baked/sprites.png` ve `sprites.json` olarak yazılır. Oyun açılışta bu
    sayfayı yükler, atlasa kopyalar; askerleri her oyuncu rengine bir kez boyar.
  - three.js yalnızca geliştirme aracıdır, oyun paketine girmez.
- **Binalar:** köy 5 seviye (kulübe → iki katlı konak), kule 4 seviye (altıgen gözcü kulesi
  → yan kuleli çatılı kale kulesi), demirhane (taş atölye, baca, örs).
- **Askerler:** köylü (kasket, balta), mızrakçı (miğfer, mızrak), muhafız (kılıç, yuvarlak
  kalkan), şövalye (zırh, sorguç, büyük kalkan), paladin (altın zırh). 6 karelik yürüyüş.
- **Kalan:** telefonda ölçüm, İngilizce metin.

### Faz 6 — Mobil sürüm ve kapalı beta (MVP'nin sonu)
**Amaç:** Gerçek oyuncularla gerçek telefonlarda doğrulamak.
- **Sürüm:**
  - Capacitor ile Android paketi.
  - Kayıt sistemi: hangi haritalar ve zorluklar kazanıldı.
  - Çökme raporlama.
  - Gizliliğe saygılı temel ölçümler: maç süresi, kazanma oranı, terk etme anı.
- **Cihaz testi:** 3 cihaz (düşük, orta, yüksek); pil ve ısınma kontrolü.
- **Kapalı beta:** 10–20 kişi (Play Store dahili test kanalı), geri bildirim formu, denge
  ayarları.

**Bitti:**
- Çökme yok; orta telefonda 60 fps.
- Ortalama maç süresi 3–5 dk.
- Beta oyuncularının çoğu birden fazla maç oynuyor.

---

## 4. Tema fikirleri (Faz 5'e kadar karar verilebilir)

Kural: mantar değil, MW2'ye benzemeyen, kendi karakteri olan bir dünya.

| Fikir | Üretim binası | Kule | Güç binası | Not |
|---|---|---|---|---|
| Karınca kolonileri | Yuva | Asker karınca tepesi | Kraliçe odası | Sürü hissi çok doğal |
| Arılar ve eşek arıları | Kovan | İğneli gözcü | Bal deposu | Sevimli, renkli |
| Oyuncak askerler | Oyuncak kutusu | Mandal top | Pil istasyonu | Çocuk odası haritaları |
| Mutfak savaşı | Fırın | Biber kulesi | Baharat dolabı | Komik, yemek temalı |

Oyunun adı: **BigWars** (9 Ara 2026). Tema bu ada uyacak şekilde seçilecek.

---

## 5. MVP sonrası yol haritası (sıra değişebilir)

1. **Çok oyunculu (PvP), asıl hedef:**
   - **Sunucu:** aynı çekirdek sunucuda çalışır ve maçın tek doğrusu sunucudur; hile
     yapılamaz.
   - **Girdi:** oyuncular yalnızca komut gönderir.
   - **Gecikme:** komutlar birkaç adım sonrasına planlanır, böylece ağ gecikmesi
     hissedilmez.
   - **Bağlantı:** kopunca maça geri dönülebilir.
   - **Sıra:** önce arkadaşla oda kodu, sonra eşleştirme, dereceli maç ve sıralama.

   **Durum (10 Ara 2026): oda koduyla arkadaş maçı çalışıyor (yerelde).**
   - **Sunucu:** `npm run server`, ek paket yok (`src/server/`). 4 haneli oda kodu; 1v1, 3
     kişi, 4 kişi, 2v2. Boş yerlere bot oturur.
   - **Yöntem (lockstep):** sunucu komutları toplar, her 100 ms bir tur yayınlar. Her cihaz
     maçı kendisi hesaplar; turdaki komutlar herkeste aynı adımda uygulanır.
   - **Hile ve hata:** başkası adına komut verilemez (sunucu oyuncuyu düzeltir). Cihazlar
     her 5 sn durum özeti yollar; özetler tutmazsa maç "eşitlenemedi" diye biter.
     - Sunucu maçı kendisi hesaplamıyor; özet tutmayınca kimin hileli olduğunu bilemez.
       Gerekirse çekirdek sunucuda da koşabilir (saf TypeScript).
   - **Ayrılan ya da kopan oyuncu:** yerine herkeste aynı turda bot geçer. Geri dönme yok.
   - **Test:** iletiler, çerçeveler, iki istemcinin aynı sonucu bulması, ayrılma ve özet
     uyuşmazlığı (`src/server/online.test.ts`). Tarayıcıda iki sekmeyle 2v2 denendi.
   - **Yayına almadan önce:**
     - Sunucu bir makinede barınmalı ve TLS (`wss://`) ile açılmalı. Android uygulaması
       `https` içinde çalışır; düz `ws://` engellenir.
     - Uygulamanın varsayılan sunucu adresi o adrese çevrilmeli. Şimdilik ekrandaki
       "Sunucu adresi" ile girilir.
2. **Yayın (soft launch):** PvP ile birlikte, birkaç ülkede mağaza sayfası. 1., 7. ve 30.
   gün geri dönme oranı ölçülür.
3. **Kahramanlar ve aktif yetenekler:** enerji sistemi (500 / +2.5 sn), kendi kahramanlarımız
   ve kendi yeteneklerimiz.
4. **Modlar:** Domination, Tepenin Kralı, 2v2, 3–4 kişilik.
5. **Kampanya:** mekanikleri kademeli öğreten bölümler.
6. **Gelir:** parayla güç olmadan; kozmetik, isteğe bağlı ödüllü reklam.

---

## 6. Şimdi gereken kararlar

1. **Motor:** TypeScript + Phaser + Capacitor (öneri). Onay ya da başka tercih.
2. **Platform:** Önce Android. iOS, MVP sonrası Mac ile.
3. **Tema:** Şimdi seçmek şart değil; Faz 5'te seçilebilir.
