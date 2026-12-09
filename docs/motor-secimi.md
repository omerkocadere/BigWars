# OmerWars — Motor Seçimi Araştırması

Tarih: 9 Aralık 2026 · Ana kriter: **yapay zekânın (Claude Code) en rahat çalışabileceği motor**
· İkinci kriter: mobilde binlerce küçük askeri akıcı çizmek, önce Android.

Yöntem: iki paralel araştırma kolu (Unity/Godot ve diğer adaylar), ardından kritik iddiaların
kaynağından doğrulanması (GitHub API, npm kayıtları, resmi sayfalar). Rakamlar 9 Aralık 2026
itibarıyla geçerli.

---

## 1. Yapay zekâ ile çalışma açısından ne önemli?

1. **Görebilmek:** Yazdığım oyunu çalıştırıp ekran görüntüsü alabilmek, logları ve oyun
   durumunu okuyabilmek. Deneyim raporlarındaki en büyük şikayet: "Claude ne ürettiğini
   göremiyor."
2. **Komut satırı:** Editör açmadan derleme, test ve Android paketi.
3. **Düz metin dosyalar:** Sahne ve proje dosyalarını güvenle düzenleyebilmek.
4. **Model bilgisi:** Dil ve API'yi iyi bilmek; eski sürüm kodu yazma riskinin düşük olması.
5. **Hızlı döngü:** Değiştir → çalıştır → gör, saniyeler içinde.

---

## 2. Adaylar

### Phaser 4 + TypeScript + Capacitor
- **Sürümler:** Phaser 4.2.1 (npm, Temmuz 2026; 4.0 kararlı Nisan 2026). Capacitor 9.1.1 (npm).
- **Görme:**
  - Oyun tarayıcıda çalışır; Playwright MCP (40.8k★) ve Chrome DevTools MCP (62.7k★) ile
    ekran görüntüsü, tıklama, oyun durumunu JS ile okuma ve performans izi alınır.
  - Claude in Chrome bu oturumda zaten bağlı.
  - Android'de WebView hata ayıklaması geliştirme modunda otomatik açık.
- **Komut satırı ve test:**
  - Derleme: `npx cap build android` (AAB). Telefonda canlı yenileme: `npx cap run android`.
  - Testler Node'da (Vitest), tarayıcısız.
- **Dosyalar:** Her şey kod (TypeScript); editör dosyası yok.
- **Yapay zekâ araçları:** resmi Phaser dokümantasyon MCP'si
  (`https://phaser.io/oss/docs/mcp`), resmi ajan "skill"leri, `llms.txt`.
  - Not: Phaser'ın llms.txt dosyası ajanlara ücretli "Phaser AE" hizmetini öneren bir satır
    içeriyor. Reklam olarak değerlendirildi, kullanılmayacak.
- **Bizim oyun için artı:** Simülasyon çekirdeği TypeScript; aynı kod Node'da bot-bot
  denge testlerini ve ileride PvP sunucusunu çalıştırır.
- **Risk 1, performans:** WebView, Chrome'dan yavaş. Düşük uç Android'de Phaser ve PixiJS
  takılma raporları var; bizim senaryoda ölçülmüş bir benchmark yok. Phaser 4'ün
  SpriteGPULayer özelliği çok sayıda sprite için tasarlanmış ("1M+" iddiası üreticinin).
- **Risk 2, iOS:** Apple, WebView tabanlı uygulamaları zaman zaman 4.2 (minimum işlev)
  maddesinden reddediyor. Tam bir oyun için risk düşük-orta.
- **Gelir eklentileri:** `@capacitor-community/admob` v8, RevenueCat resmi eklentisi.

### Godot 4.7.2 (GDScript)
- **Görme:** Resmi MCP yok. Topluluk sunucusu **hi-godot/godot-ai** (4.0k★, bugün güncellendi):
  46 araç; editörün ve çalışan oyunun ekran görüntüsü, oyunu çalıştırma, loglar, test
  çalıştırma, sahne düzenleme. Godot 4.7+ gerekir.
  - Coding-Solo/godot-mcp (7.0k★) Nisan 2026'dan beri güncellenmiyor.
- **Komut satırı:**
  - Derleme: `godot --headless --export-release "Android" game.aab`.
  - Testler GUT veya gdUnit4 ile tarayıcısız. Editörü hiç açmadan geliştirme mümkün
    (deneyim raporu var).
- **Dosyalar:** `.tscn` sahne dosyaları düz ve okunaklı metin.
- **Model bilgisi:** Ajanlar sürüm sabitlenmezse eski Godot 3 sözdizimi yazabiliyor.
  4.7.2'de betik hatası olsa da çıkış kodu 0 dönüyor; logda hata aramak gerekiyor.
  C# mobilde hâlâ "deneysel".
- **Performans:** Yerel motor; MultiMesh ile binlerce nesne tek çizimde. Mobilde güçlü.
- **Maliyet:** MIT, ücretsiz. Araç zinciri yaklaşık 2.5 GB.

### Unity 6 LTS (6000.3.30f1, C#)
- **Görme:** Yeni, resmi ve ücretsiz Unity CLI (1.1.0, Kasım 2026): derleme, test, oyun
  modu, ekran görüntüsü, editörde C# çalıştırma. Topluluk MCP'leri: CoplayDev/unity-mcp
  (16.5k★), IvanMurzak/Unity-MCP (4.8k★).
- **Sorunlar:**
  - Editör kilidi: toplu mod (batch), editörde açık projeyi reddediyor.
  - Etki alanı yeniden yüklemede MCP kopmaları.
  - Sahne dosyaları kırılgan YAML; bir projede ajanların bunları elle düzenlemesi yasaklanmış.
  - Windows'ta bilinen hatalar (116 GB log dosyası, odak dışında takılma).
- **Performans ve gelir:** En olgun (IL2CPP, Burst, AdMob/IAP).
- **Maliyet:** 200 bin $ gelire kadar ücretsiz. Kurulum yaklaşık 19 GB, lisans aktivasyonu şart.

### Diğerleri (kısa)
- **Defold:**
  - Resmi "AI agents" kılavuzu, editör HTTP API'si; Automation Bridge ile ekran görüntüsü
    ve dokunma simülasyonu.
  - Yerel performans; resmi AdMob ve IAP eklentileri.
  - Zayıf yanı: modellerin Defold dosya formatlarını az bilmesi.
- **Flutter + Flame:** En güçlü resmi MCP (canlı yenileme, ekran görüntüsü, test). Binlerce
  sprite performansı kanıtsız.
- **Cocos Creator:** Komut satırı derlemesi bile arayüz istiyor; COCOS 4'e geçiş sürecinde.
- **Bevy (Rust):** İyi MCP'si var; Android ve gelir eklentileri olgun değil.

---

## 3. Puanlama (5 üzerinden)

| | Phaser 4 + Capacitor | Godot 4.7 | Unity 6 | Defold |
|---|---|---|---|---|
| Yapay zekânın görmesi (ekran, durum, log) | **5** | 4 | 4 | 4 |
| Komut satırı, test, editörsüz çalışma | **5** | **5** | 3 | 4 |
| Düz metin dosyalar | **5** | 4 | 2 | 3 |
| Model bilgisi ve doğru kod | **5** (TypeScript) | 3 (Godot 3/4 karışması) | 4 (eski API riski) | 2 |
| Döngü hızı | **5** (tarayıcıda anında) | 4 | 2 | 4 |
| Mobil performans | 3 (WebView riski) | **5** | **5** | **5** |
| Bot-bot testleri ve PvP sunucusunda aynı kod | **5** | 4 | 3 | 3 |
| Gelir eklentileri | 4 | 3 | **5** | 4 |

---

## 4. Karar

**Öneri: Phaser 4 + TypeScript + Capacitor.** Yapay zekânın en rahat çalışacağı yol bu:
her şey kod, oyun tarayıcıda anında çalışıyor ve en güçlü "görme" araçları (Playwright,
Chrome DevTools) web için var.

Tek ciddi risk mobil performans. Bu yüzden **Faz 0'ın ilk işi bir performans kapısı:**
- 2000 asker + 20 bina çizen bir stres testi Capacitor ile Android'e kurulur.
- Orta seviye telefonda 60 fps, ucuz telefonda en az 30 fps alınırsa Phaser ile devam.
- Alınamazsa, henüz oyun kodu yazılmadan **Godot 4.7**'ye geçilir. Godot ikinci tercih.

## 5. Kaynaklar
- Phaser: https://phaser.io/download/stable · https://phaser.io/llms.txt · https://docs.phaser.io/phaser-editor/ai/mcp-server
- Capacitor: https://capacitorjs.com/docs/cli/commands/build · https://capacitorjs.com/docs/config
- Playwright MCP: https://github.com/microsoft/playwright-mcp · Chrome DevTools MCP: https://github.com/ChromeDevTools/chrome-devtools-mcp
- WebView performansı: https://github.com/ionic-team/capacitor/discussions/3899 · https://phaser.discourse.group/t/performance-issues-in-low-end-mobile-devices/15002
- Apple 4.2: https://developer.apple.com/forums/thread/806726
- Godot: https://godotengine.org/download/windows/ · https://github.com/hi-godot/godot-ai · https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html · https://docs.godotengine.org/en/stable/tutorials/performance/using_multimesh.html
- Unity CLI: https://docs.unity.com/en-us/unity-cli/replace-mcp-server-unity-cli · https://github.com/CoplayDev/unity-mcp
- Defold: https://defold.com/manuals/ai-agents/ · Flutter MCP: https://docs.flutter.dev/ai/mcp-server
- Deneyim raporları: https://news.ycombinator.com/item?id=47400868 · https://www.dan-malone.com/blog/ai-agents-game-godot-to-unity · https://www.jonathancaruso.com/blog/getting-claude-code-to-build-games-in-godot · https://dev.classmethod.jp/en/articles/unity-mcp-claude-code-2d-game-verification/
