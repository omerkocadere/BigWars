# OmerWars — Faz 0 Performans Kapısı

**Soru:** Phaser 4 + Capacitor (Android WebView), ekranda 2000 asker ve 20 binayı akıcı çizebilir mi?
**Geçme şartı** ([motor-secimi.md](motor-secimi.md) §4): orta seviye telefonda 60 fps, ucuz telefonda en az 30 fps.
Geçemezse Godot 4.7'ye geçilir.

**Durum (9 Ara 2026):** **Geçti.** Gerçek telefonda (Samsung, Mali-G72 GPU) tüm ayarlar ~60 fps aldı. Phaser ile devam. Ayrıntı: §6.1.

## 1. Test ne çiziyor?

Kod: `src/bench/`. Oyun kuralı yok; yalnızca gerçek oyunun çizim ve güncelleme yükü taklit edilir.

- 20 bina, 4 takım + tarafsız. Binaların üstünde saniyede 20 kez değişen asker sayaçları (bitmap yazı).
- Ekranda ortalama 2000 asker. 40'lık bölükler halinde, 8'li sıralarla binalar arasında sürekli yürürler.
  - Sıralar 0,3 sn arayla çıkar.
  - Sırasını bekleyen asker binanın içindedir ve çizilmez. Havuz bu pay kadar büyütülür (2000 hedef için ~2290).
- 4 kareli yürüme animasyonu, takım rengine boyama (tint), yöne göre aynalama.
- Her karede askerler y'ye göre sıralanır: öndeki asker arkadakinin üstünde çizilir.
- Asker, bina ve rakamlar çalışma anında çizilen tek bir doku atlasında durur.
  Android'de Phaser her çizim grubunu tek dokuyla sınırlar (`autoMobileTextures`).

## 2. Nasıl çalıştırılır?

- **Tarayıcı:** `npm run build`, ardından `npx vite preview`. Sayfayı parametresiz açınca 6 ayarlık seri çalışır (~80 sn).
- **Telefon:** `npx cap sync android`, ardından `android/` içinde `gradlew assembleDebug`. Uygulamayı açıp ~80 sn beklemek yeterli; sonuç tablosu ekranda çıkar.
  - Sonuçlar konsola `[bench]` önekiyle de yazılır (`adb logcat`).
- **Tek ayar:** adres parametreleriyle verilir. Örnek: `?units=3000&hd=1&sort=0&mode=image&warmup=3&duration=15&seed=1`.
- **Ölçülen değerler:**

  | Değer | Anlamı |
  |---|---|
  | fps | Kare sayısı / süre |
  | p95 / p99 | Kare aralıklarının %95'i / %99'u bu süreden kısa |
  | JS işi | Phaser'ın karede harcadığı JS süresi (`PRE_STEP` → `POST_RENDER`); GPU süresi dahil değil |
  | takılma | 33 ms'yi aşan karelerin oranı |

## 3. İlk deneme: her asker ayrı `Image` nesnesi

Masaüstünde 60 fps. 4 kat yavaşlatılmış işlemcide 2000 askerde **43,6 fps** ölçüldü, karelerin %6'sı takıldı. 3000 askerde 18,5 fps.

Chrome performans izinden çıkan profil (4×, 2000 asker):

| Masraf | Pay |
|---|---|
| Phaser'ın nesne başına çizim adımı (`renderWebGLStep` ve altı) | %35 |
| Görüntü listesinin her karede baştan sıralanması (`depthSort`) | %15 |
| Asker yürütme döngüsü | %11 |
| Görünür nesne süzme (`getVisibleChildren`) | %8 |

**Sonuç:** Darboğaz Phaser'ın 2000 ayrı oyun nesnesini işleme maliyeti, oyun kodu değil.

## 4. Çözüm: askerler tek Blitter içinde

- Askerler `Phaser.GameObjects.Blitter` içinde hafif Bob'lar olarak çizilir (`src/bench/UnitBlitter.ts`).
- Blitter'ın `getRenderList()` metodu, kendi kurduğumuz arkadan öne listeyi döndürür.
- Derinlik sıralaması Phaser'ın genel listesi yerine eklemeli sıralamayla yapılır (`src/bench/sort.ts`). Askerler karede 1-2 piksel kaydığı için dizi neredeyse sıralı kalır, maliyet neredeyse doğrusaldır.
- Bob'un sınırı: döndürme ve ölçekleme yok. Asker için gerekmiyor; efektler ayrı nesnelerle yapılır.

Yeni profilde yürütme + sıralama payı %5'in altında. Kalan masraf Phaser'ın dörtgenleri GPU'ya gönderme yolunda.

## 5. Sonuçlar (Blitter, üretim derlemesi)

**Ölçüm ortamı:**
- Makine: AMD Ryzen 7 4800H, NVIDIA GTX 1650 Ti (ANGLE/D3D11), 60 Hz ekran.
- Tarayıcı: Chrome DevTools MCP üzerinden Chrome; tuval 1280x720.
- Her ayar: 3 sn ısınma (serinin ilki 8 sn) + 10 sn ölçüm.

| Ayar | 1× fps | 4× fps | 4× JS işi | 6× fps | 6× JS işi |
|---|---|---|---|---|---|
| **2000 asker, 720p** | 60,0 | **57,9** | 10,7 ms | **59,5** | 8,3 ms |
| 2000 asker, 1080p | 60,0 | 59,2 | 8,4 ms | 56,4 | 11,8 ms |
| 3000 asker, 720p | 60,0 | 59,9 | 10,1 ms | 49,7 | 15,6 ms |
| 1000 asker, 720p | 60,0 | 60,0 | 4,4 ms | 59,7 | 6,9 ms |
| 2000 asker, sıralama kapalı | 59,8 | 60,0 | 5,8 ms | 58,8 | 9,0 ms |
| 2000 asker, `Image` (eski yol) | 59,8 | 45,0 | 19,8 ms | 31,3 | 28,4 ms |

- 1× sütununun 2000 asker satırı Blitter öncesi ölçümden. O ölçümde de `Image` yolu bile 60 fps aldı.
- Blitter, aynı yükte JS işini 4×'te ~2 kat, 6×'te ~3,4 kat azalttı.

**Ölçümün sınırları:**
- Chrome'un işlemci yavaşlatması yalnızca ana iş parçacığını (JS) yavaşlatır. GPU'yu, Android WebView'u ve telefonun ısınıp yavaşlamasını taklit etmez. Bu yüzden 4×/6× sonuçları yalnızca gösterge.
- Yavaşlatılmış ölçümler gürültülü. Aynı ayar iki koşuda 8–11 ms arasında oynayabiliyor; 6×'te 2000 asker 4×'ten iyi çıkması bundan.
- Serinin ilk testi JS motoru ısınmadan başlayınca haksız düşük çıkıyordu. Bu yüzden ilk testin ısınması 8 sn yapıldı.

## 6. Android

- APK derleniyor: `app-debug.apk`, ~5 MB.
- Uygulama yatay kilitli (`sensorLandscape`).
- Derleme için Android SDK Platform 37 kuruldu; Capacitor 9 şablonu `compileSdk 37` istiyor.
- Emülatör yalnızca APK'nın açıldığını doğrulamak için kullanılır. Emülatör hızı telefon hızını göstermez.
- **Emülatör denemesi (Medium Phone API 36.1, pencere açmadan, WebView 134):**
  - Uygulama açıldı, WebGL çalıştı, seri baştan sona koştu, sonuçlar `logcat`'e düştü.
  - Her ayarda 12–21 fps ölçüldü; 1000 askerde bile 20 fps.
  - JS işi düşük kaldı (1000 askerde 6,5 ms, 2000 askerde 10 ms). Darboğaz emülatörün sanal GPU'su, JS değil.
  - Bu sayılar karar için kullanılmaz.
- **Sonraki iş:** sistem çubukları (üst durum çubuğu, alt gezinme) hâlâ görünüyor; oyunda tam ekran (immersive) yapılacak.

### 6.1 Gerçek telefon (9 Ara 2026)

**Cihaz:**
- Samsung (seri no. öneki R58), GPU Mali-G72, `devicePixelRatio` 2.625, WebGL.
- Model adı henüz doğrulanmadı: telefon USB hata ayıklamaya izin vermemişti.
- Mali-G72, Samsung'un 2019-2020 orta sınıf A serisinde kullanılan GPU. Bu çıkarım modelden doğrulanmadı.

Uygulama APK'dan kuruldu, 6 ayarlık seri parametresiz çalıştı. Sonuçlar ekran görüntüsünden:

| Ayar | fps | p95 | JS işi | takılma (>33 ms) |
|---|---|---|---|---|
| **2000 asker, 720p** | **59,3** | 20,5 ms | **4,5 ms** | %0,3 |
| 2000 asker, 1080p | 59,6 | 20,1 ms | 5,5 ms | %0,0 |
| 3000 asker, 720p | 59,9 | 19,3 ms | 7,2 ms | %0,0 |
| 1000 asker, 720p | 59,7 | 20,5 ms | 3,9 ms | %0,0 |
| 2000 asker, sıralama kapalı | 59,9 | 19,5 ms | 5,6 ms | %0,0 |
| 2000 asker, `Image` (eski yol) | 59,7 | 19,0 ms | 10,2 ms | %0,0 |

**Yorum:**
- Ana ayar (2000 asker, 720p) kare bütçesinin (16,7 ms) yalnızca ~%27'sini JS'e harcıyor. 3000 askerde bile %43.
- Kalan pay; oyun kuralları, yapay zekâ, efektler ve daha yavaş telefonlar için yedek.
- Eski `Image` yolu bile bu telefonda 60 fps aldı, ama JS işi 2,3 kat. Blitter kararı yine geçerli: ucuz telefonlarda fark belirleyici olur.
- p95 ~20 ms: karelerin bir kısmı ekran yenilemesine (vsync) bir tık geç kalıyor. Takılma yok denecek kadar az.

**Karar:** Performans kapısı geçildi; Phaser 4 + Capacitor ile devam. Godot'a geçmeye gerek yok.
Daha ucuz bir telefonda tekrar ölçmek hâlâ faydalı (Faz 6 kapalı betada zaten yapılacak).
Bu ölçümdeki pay bunu büyük olasılıkla karşılar.

## 7. Karar ve mimariye etkisi

- **Phaser 4 + Capacitor ile devam** (§6.1).
- Askerler Blitter içinde Bob olarak çizilir. Derinlik sırası kendi eklemeli sıralamamızla kurulur. Bu, Faz 1-2 mimarisinin parçası olur.
- **İleride bir telefonda yavaşlık görülürse sırasıyla:**
  1. 720p'de kal, sıralamayı kapat.
  2. Phaser 4'ün `SpriteGPULayer`'ını dene: konum animasyonu GPU'da hesaplanır.
  3. O da yetmezse Godot 4.7.
