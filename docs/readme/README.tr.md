<div align="center">

<img src="../images/hero.svg" alt="Vomic" width="100%">

<h3>Windows için gerçek zamanlı AI ses değiştirici (RVC)</h3>

<a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/github/v/release/eYushaa/Vomic-RVC-Voice-Changer?style=for-the-badge&labelColor=23231f&color=f0513f" alt="Release"></a> <a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/badge/Windows-10%20%2F%2011-d99a6c?style=for-the-badge&labelColor=23231f" alt="Windows 10 / 11"></a> <a href="../RVC_INTEGRATION.md"><img src="https://img.shields.io/badge/RVC-v1%20%2F%20v2-d99a6c?style=for-the-badge&labelColor=23231f" alt="RVC v1 / v2"></a> <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-76746b?style=for-the-badge&labelColor=23231f" alt="License MIT"></a>

<a href="../../README.md">English</a> · <b>Türkçe</b> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh.md">中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.he.md">עברית</a> · <a href="README.ar.md">العربية</a> · <a href="README.fa.md">فارسی</a>

</div>

https://github.com/user-attachments/assets/c8377b94-05bf-4023-ad8f-357d6fd1cb49

**İstediğin RVC sesiyle canlı konuş: modeli yükle, konuşmaya başla, sesin yaklaşık 40 ms sonra yeni ses olarak çıksın (RTX 3060).**

Discord’da, oyunlarda ve yayında kullanabilirsin. 35 efekt, gürültü filtresi ve kayıt da içinde. Her şey kendi bilgisayarında çalışır, internete hiçbir şey yüklenmez.

<p align="center"><img src="../images/screenshot.png" alt="Vomic" width="92%"><br><img src="../images/effect-deep.png" alt="Deep Voice" width="46%"><img src="../images/effect-warm.png" alt="Warm Voice" width="46%"></p>

## ✨ Özellikler

<table>
<tr>
<td width="50%" valign="top"><h3>🎭 AI sesleri</h3>İstediğin RVC v1 veya v2 modelini yükle ve canlı konuş. RTX 3060’ta ses seni yalnızca yaklaşık 40 ms geriden takip eder.</td>
<td width="50%" valign="top"><h3>🎛️ 35 efekt ve araç</h3>Radyo, robot, katedral, helyum, ekolayzer, kompresör ve fazlası. AI sesinin üzerinde de çalışırlar.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🔇 Gürültü filtresi</h3>Bir sinir ağı, sesin değiştirilmeden önce fan, klavye ve cızırtı seslerini temizler.</td>
<td width="50%" valign="top"><h3>🎧 Sanal mikrofon</h3>Yeni sesini VB-CABLE ile Discord’a, OBS’e veya oyunlara gönder.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>⏺️ Kayıt</h3>Değişen sesi, orijinal sesini ya da ikisini birden WAV, FLAC veya MP3 olarak kaydet.</td>
<td width="50%" valign="top"><h3>🔌 <a href="../API.md">Yerel API</a></h3>Botlar, oyunlar ve yayın panelleri HTTP ve WebSocket ile ses değiştirebilir, canlı dinleyebilir ve dosya çevirebilir.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🪟 Tepside çalışır</h3>Pencereyi kapat, sesin çalışmaya devam etsin.</td>
<td width="50%" valign="top"><h3>🔒 Gizli</h3>Hesap yok, bulut yok. Kayıtların ve modellerin bilgisayarında kalır.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🌍 On dil</h3>Türkçe, İngilizce, Almanca, Fransızca, Rusça, Japonca, Çince, Arapça, Farsça ve İbranice.</td>
<td width="50%" valign="top"><h3>🧭 İki düzen</h3>Klasik pencere ya da sesleri, gürültü filtresini, efektleri ve kayıtları toplayan yan çubuk.</td>
</tr>
</table>

## 🆕 2.0.2’de yeni

- Daha doğal AI sesi: Kısa parçalarda sesin altında hafif, robotik bir vızıltı vardı. Artık yok.
- Kayıtlar stereo; WAV, FLAC veya MP3 olarak saklanabilir.
- Uygulama on dil biliyor ve bilgisayarının dilini kullanıyor.
- İki düzen: **Klasik** ya da her şeyi sol kenardaki simgelerin arkasına toplayan **Kenar çubuğu**.
- Dalga formuna tıkla ya da üzerinde sürükle, kayıt oradan çalsın. Biten kayıt istersen mikrofonun arkasında dinlenmeye hazır bekler.
- AI sesleri silinebiliyor ve onları ayırt etmek için 21 yeni simge var.
- Saatin yanındaki simgeden **AI Ses** açılıp kapatılabiliyor, ayarlara gidilebiliyor.
- Daha çok animasyon var, istersen kapatabilirsin. Sayfa ve paneller açılırken donma da giderildi.

<p align="center"><img src="../images/sidebar.png" alt="Vomic" width="80%"></p>

<details open>
<summary><h2>📊 Gerçek benchmark</h2></summary>

Daha rahat bir deneyim için [sayfamızı](https://vomic-rvc.github.io/#benchmark) ziyaret edin.

Vomic ve [w-okada v3](https://github.com/w-okada/voice-changer), aynı RTX 3060’ta aynı 22 kaydı çevirdi: on bir dil, her birinde bir erkek ve bir kadın sesi, 15’er saniye, konuşma hızında verildi.

**En hızlı dönüştürme: 5,8 ms** ile Vomic. w-okada v3’te 13,1 ms (ikisi de 10 ms’lik parçalarla).

<p align="center"><b>Bir parçayı çevirme süresi (kısa olan daha iyi)</b><br><img src="../images/convert.svg" alt="Bir parçayı çevirme süresi (kısa olan daha iyi)" width="92%"></p>

| Parça | Vomic | w-okada v3 | Vomic<br>ses (0–10) | w-okada v3<br>ses (0–10) |
| :-- | :-: | :-: | :-: | :-: |
| 10 ms | **5,8 ms**<br>🟢 **daha kaliteli ses** | 13,1 ms<br>🔴 **yetişemiyor** | **8,5** | 2,0 |
| 20 ms | **8,5 ms**<br>🟢 **daha kaliteli ses** | 13,8 ms | **8,6** | 3,1 |
| 40 ms | **8,2 ms**<br>🟢 **daha kaliteli ses** | 16,5 ms | **8,3** | 3,6 |
| 80 ms | **8,5 ms**<br>🟢 **daha kaliteli ses** | 27,9 ms | **8,2** | 3,9 |

**Hangi programı dinlediği söylenmeyen bir yapay zekâ (Gemini), 88 karşılaştırmanın hepsinde Vomic’i seçti.** Vomic bütün parça uzunluklarında daha hızlı. Bir parça, kendi süresinden daha kısa zamanda çevrilmeli; yoksa ses kesilir.

<details>
<summary><h3>🔊 Dinle</h3></summary>

Her sayı ms olarak parça uzunluğudur ve sesi açar.

<details open>
<summary><b>English</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/en_m.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/en_f.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_o80.mp3) |

</details>

<details open>
<summary><b>Türkçe</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/tr_m.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/tr_f.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_o80.mp3) |

</details>

<details open>
<summary><b>Deutsch</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/de_m.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/de_f.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_o80.mp3) |

</details>

<details>
<summary><b>Français</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/fr_m.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/fr_f.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_o80.mp3) |

</details>

<details>
<summary><b>Русский</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/ru_m.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/ru_f.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_o80.mp3) |

</details>

<details>
<summary><b>中文</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/zh_m.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/zh_f.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_o80.mp3) |

</details>

<details>
<summary><b>日本語</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/ja_m.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/ja_f.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_o80.mp3) |

</details>

<details>
<summary><b>Español</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/es_m.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/es_f.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_o80.mp3) |

</details>

<details>
<summary><b>עברית</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/he_m.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/he_f.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_o80.mp3) |

</details>

<details>
<summary><b>فارسی</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/fa_m.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/fa_f.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_o80.mp3) |

</details>

<details>
<summary><b>العربية</b></summary>

| Yön | Orijinal | Vomic | w-okada v3<br><sub>🔴 10 ms: yetişemiyor</sub> |
| :-- | :-: | :-: | :-: |
| erkek → kadın | [▶](https://vomic-rvc.github.io/bench/ar_m.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_o80.mp3) |
| kadın → erkek | [▶](https://vomic-rvc.github.io/bench/ar_f.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_o80.mp3) |

</details>

</details>

Vomic FP16 ile çalıştı. w-okada bu kartta yalnızca FP32 çalışır. Metinleri Fish Audio S3 okudu.

[Bütün sayılar, yöntem ve ses dosyaları (İngilizce)](https://vomic-rvc.github.io/#benchmark)

**Gemini ne duydu:** Vomic’in sesi doğal, temiz ve pürüzsüz (10 üzerinden ortalama 8,4). w-okada v3’ün sesi çoğu zaman metalik, nefesler yüksek ve hırıltılı (10 üzerinden 3,1).

**Test kartı:** NVIDIA GeForce RTX 3060, 12 GB VRAM’li sürüm.

**Test edilen sürüm:** w-okada v3.0.3 (en son sürüm)

**Dinleyen yapay zekâ:** Gemini 4 Neon, düşünme gücü: yüksek (high)

**Test tarihi:** 26–27 Aralık 2026

</details>

## ⚡ Vomic ve w-okada

[w-okada/voice-changer](https://github.com/w-okada/voice-changer), açık kaynaklı, tanınmış bir gerçek zamanlı ses değiştiricidir. İki programı RTX 3060’lı aynı bilgisayarda, aynı ses modelleriyle çalıştırdık.

**Kısaca:** Bu kartta Vomic daha az gecikiyor ve canlıda daha temiz ses veriyor. w-okada ise çok daha fazla donanımda çalışıyor ve indirmesi çok daha küçük.

<p align="center"><b>Mikrofondan sanal kabloya gecikme (kısa olan daha iyi)</b><br><img src="../images/latency.svg" alt="Mikrofondan sanal kabloya gecikme (kısa olan daha iyi)" width="92%"></p>

| RTX 3060 | Vomic<br>10 ms’lik parçalar | w-okada v3<br>20 ms’lik parçalar | w-okada v3<br>80 ms’lik parçalar (varsayılan) |
| :-- | :-: | :-: | :-: |
| Toplam gecikme (ms) | **39–42** | ≈ 71 | ≈ 175 |
| Ses puanı (0–10) | **8,5** | 5,9 | 6,3 |
| Yanlış anlaşılan kelime (85’te) | **2** | 5 | 2 |
| Uzun kayıt: ses puanı (0–10) | **9,0** | 5,4 | 7,0 |
| Uzun kayıt: yanlış anlaşılan kelime (341’de) | **1** | 14 | 7 |
| Uzun kayıt: geç kalan parça | **0 / 10954** | 6 / 5547 | 0 / 1386 |

### Neler sunuyorlar

| | Vomic | w-okada v3 |
| :-- | :-- | :-- |
| **Canlı AI sesi neyle çalışır** | NVIDIA ekran kartları | DirectX 12 destekli her ekran kartı, Apple silicon veya yalnızca işlemci |
| **Sistemler** | Windows 10 / 11 | Windows, macOS, Linux |
| **RVC modelleri** | v1 ve v2 | v2 |
| **Perde algılama** | RMVPE, FCPE, CREPE, Harvest | RMVPE |
| **RTX 3060’ın yetişebildiği en kısa parça** | 10 ms | 20 ms |
| **Gürültüye karşı** | Sinir ağlı gürültü filtresi | Gürültü kapısı, yüksek ve alçak geçiren filtre |
| **Ses efektleri** | 35, AI sesinde de çalışır | — |
| **Kayıt** | ✅ | — |
| **Diğer programlar için API** | ✅ | ✅ |
| **Başka cihazdaki tarayıcıdan kullanım** | — | ✅ |
| **Arayüz dilleri** | 10 dil | 14 dil |
| **İndirme** | 40 MB, AI sesleri için ayrıca 3,3 GB | 11 MB, ayrıca 360 MB |
| **Lisans** | MIT | MIT |

<sub>“—”, programın belgelerinde bu özellikten söz edilmediği anlamına gelir.</sub>

<details>
<summary><b>Nasıl ölçtük</b></summary>

- Bilgisayar: RTX 3060 ve Ryzen 5 5600X, Aralık 2026. w-okada 3.0.3 DirectML ile çalıştı. İkisinde de RMVPE vardı, index kapalıydı.
- Sanal kablonun kendi gecikmesi dahil değil. w-okada değerleri daha hızlı olan özel (exclusive) modu içindir. Gürültü filtresi açıkken Vomic’in gecikmesi yaklaşık 52 ms.
- Sesleri, hangi programı dinlediği söylenmeyen bir yapay zekâ (Gemini) puanladı: üç kısa kayıt ve 109 saniyelik bir kayıt, toplam iki ses modeli. Yani küçük bir test.
- w-okada 1 saniyelik parçalarla 8,3 aldı, yani motoru iyi. Fark kısa parçalarda ortaya çıkıyor; Vomic bunlar için özel eğitilmiş ağlar kullanıyor.
- Ekran kartı olmadan w-okada 80 ms’lik sesi 62 ms’de çeviriyor. Vomic 287 ms istiyor, bu da canlı kullanım için fazla yavaş.
- Bu ölçümleri Vomic projesinin kendisi yaptı. İkisini de dene ve kendi kulağına güven.

</details>

## 🚀 Kurulum

1. [Releases](https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases) sayfasından `Vomic_2.0.2_x64-setup.exe` dosyasını indirip çalıştır. Yönetici izni istemez. Dosya imzalı olmadığı için Windows uyarı gösterebilir.
2. Vomic’i aç. Kısa bir tur sana uygulamayı gösterir.

## 📖 Nasıl kullanılır

### 🎙️ İlk adımlar

1. Sol alttan mikrofonunu seç ve konuş. Seviye çubuğu hareket etmeli.
2. Listeden bir efekte tıkla, hemen çalışır. **Yoğunluk** efektin gücünü ayarlar, **Gelişmiş** ayrıntılarını açar.
3. Kendini duymak için kulaklığını tak ve sağ alttaki kulaklık simgesine tıkla.
4. Fan, klavye veya oda gürültüsü duyuluyorsa **Gürültü filtresi**’ni aç. Düşük güç, sesini en doğal hâliyle korur.

### 🎭 AI sesiyle konuşma

<p align="center"><img src="../images/ai-voice.png" alt="AI sesiyle konuşma" width="80%"></p>

1. AI sesleri için **AI Ses** kartını aç ve bir kez **AI Ses'i kur** düğmesine bas. NVIDIA kartla yaklaşık 3,3 GB indirir.
2. **Ses ekle** düğmesine basıp bir RVC modeli seç. Yanında `.index` dosyası varsa Vomic onu kendisi bulur.
3. Karttaki anahtarı aç ve konuş. Kart, sesin seni kaç milisaniye geriden takip ettiğini gösterir.
4. Ses doğal gelene kadar **Perde** ayarını değiştir. Üzerine listeden istediğin efekti ekleyebilirsin.

| Ayar | Ne yapar |
| :-- | :-- |
| **Perde** | Yarım ton cinsindendir. Kalın sesten ince sese geçerken +12, tersinde −12 civarını dene. |
| **Benzerlik** | Sesi, modelin eğitildiği sese yaklaştırır. `.index` dosyası gerekir. |
| **Parça** | En az gecikme 10’dadır. Ses takılırsa 20 veya 40 seç. |
| **Perde algılama (F0)** | RMVPE en doğru sonucu verir, FCPE ekran kartını en az yorar. Harvest ve CREPE yalnızca uzun parçalar içindir. |
| **Hassasiyet** | FP16 daha hızlıdır ve ses aynıdır. |
| **Ünsüzleri koru** | Nefesleri ve “s”, “t” gibi sesleri doğal tutar. `.index` dosyasıyla birlikte çalışır. |
| **Önden bakış** | Artırınca ses daha pürüzsüz olur ama gecikme de artar. |

### 🎧 Discord, OBS ve oyunlar

1. [VB-CABLE](https://vb-audio.com/Cable/) kur ve bilgisayarı yeniden başlat.
2. Vomic’te sağ alttan çıkış olarak **CABLE Input** seç.
3. Discord: *Kullanıcı Ayarları → Ses ve Görüntü → Giriş Aygıtı →* **CABLE Output**. Oradaki gürültü engellemeyi kapat, değiştirilmiş sesi bozabilir.
4. OBS: *Ses Girişi Yakalama* kaynağı ekle ve **CABLE Output** seç.
5. Oyunlar: Mikrofon olarak **CABLE Output** seç. Oyunda böyle bir ayar yoksa Windows ses ayarlarından onu varsayılan mikrofon yap.

### ⏺️ Kayıt

<p align="center"><img src="../images/ai-recording.png" alt="Kayıt" width="80%"></p>


<p align="center"><img src="../images/recordings.png" alt="Kayıt" width="80%"></p>

- Başlatmak için kırmızı düğmeye bas, durdurmak için bir daha bas.
- **Kayıtlar** sayfasında kayıtlarını dinleyebilir, yeniden adlandırabilir, yıldızlayabilir, kırpabilir, dışa aktarabilir ve silebilirsin.
- Dalga formuna tıklayarak ya da üzerinde sürükleyerek kaydı istediğin yerden çal.
- Kaydı durdurunca ne olacağını sen seçersin: *Ayarlar → Kayıt* → **Kayıttan sonra**.
- Değiştirilmemiş sesini de saklamak için *Ayarlar → Kayıt* altında **Özgün sesi de sakla** seçeneğini aç.

### 🎛️ Kendi efektini yapma

<p align="center"><img src="../images/voice-lab.png" alt="Kendi efektini yapma" width="80%"></p>

1. **Ses Laboratuvarı**’nı aç ve **Yeni ön ayar** düğmesine bas.
2. **Modül ekle** ile yankı, perde veya ekolayzer gibi parçalar ekle. Oklar sıralarını değiştirir.
3. **Özgün** ve **İşlenmiş** ile konuşurken ikisini karşılaştır.

### ⌨️ Kısayollar

| | |
| :-- | :-- |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> | Mikrofonu sustur |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> | Kaydı başlat veya durdur |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> | Kaydı duraklat veya sürdür |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> | Kendini duymayı aç / kapat |
| <kbd>Ctrl</kbd>+<kbd>]</kbd> | Sonraki efekt |
| <kbd>Ctrl</kbd>+<kbd>Space</kbd> | Bas konuş |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | Ayarları aç |

*Ayarlar → Kısayollar* altından değiştirebilirsin.

### 🩹 Bir şey çalışmazsa

- **Kimse beni duymuyor.** Vomic’in çıkışı **CABLE Input**, diğer programın mikrofonu **CABLE Output** olmalı.
- **Seviye çubuğu hareket etmiyor.** Windows’ta *Ayarlar → Gizlilik ve güvenlik → Mikrofon* altından masaüstü uygulamalarına mikrofon izni ver.
- **AI sesi takılıyor.** Daha uzun bir chunk seç, hassasiyeti FP16 yap ve ekran kartını kullanan diğer programları kapat.
- **Yankı duyuyorum.** Kulaklık kullan veya kendini duymayı kapat.
- **Kapattığım hâlde Vomic çalışıyor.** Bu bilerek böyle. Saatin yanındaki simgesine sağ tıklayıp **Çıkış** seç.

## 🤝 Sorumlu kullan

Gerçek kişileri izinleri olmadan taklit etme ve değiştirilmiş sesi kimseyi kandırmak için kullanma. Her ses modelinin kendi kullanım koşulları vardır.

## 📄 Lisans

[MIT](../../LICENSE). Gürültü filtresi [DPDFNet](https://github.com/ceva-ip/DPDFNet) tabanlıdır (Apache 2.0).
