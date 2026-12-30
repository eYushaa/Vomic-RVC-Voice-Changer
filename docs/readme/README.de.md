<div align="center">

<img src="../images/hero.svg" alt="Vomic" width="100%">

<h3>KI-Stimmverzerrer in Echtzeit (RVC) für Windows</h3>

<a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/github/v/release/eYushaa/Vomic-RVC-Voice-Changer?style=for-the-badge&labelColor=23231f&color=f0513f" alt="Release"></a> <a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/badge/Windows-10%20%2F%2011-d99a6c?style=for-the-badge&labelColor=23231f" alt="Windows 10 / 11"></a> <a href="../RVC_INTEGRATION.md"><img src="https://img.shields.io/badge/RVC-v1%20%2F%20v2-d99a6c?style=for-the-badge&labelColor=23231f" alt="RVC v1 / v2"></a> <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-76746b?style=for-the-badge&labelColor=23231f" alt="License MIT"></a>

<a href="../../README.md">English</a> · <a href="README.tr.md">Türkçe</a> · <b>Deutsch</b> · <a href="README.fr.md">Français</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh.md">中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.he.md">עברית</a> · <a href="README.ar.md">العربية</a> · <a href="README.fa.md">فارسی</a>

</div>

https://github.com/user-attachments/assets/c8377b94-05bf-4023-ad8f-357d6fd1cb49

**Sprich live mit jeder RVC-Stimme: Modell laden, sprechen, und deine Stimme kommt rund 40 ms später als die neue heraus (RTX 3060).**

Für Discord, Spiele und Streams. 35 Effekte, ein Rauschfilter und eine Aufnahmefunktion sind eingebaut. Alles läuft auf deinem eigenen Computer, nichts wird hochgeladen.

<p align="center"><img src="../images/screenshot.png" alt="Vomic" width="92%"><br><img src="../images/effect-deep.png" alt="Deep Voice" width="46%"><img src="../images/effect-warm.png" alt="Warm Voice" width="46%"></p>

## ✨ Funktionen

<table>
<tr>
<td width="50%" valign="top"><h3>🎭 KI-Stimmen</h3>Lade ein beliebiges RVC-Modell (v1 oder v2) und sprich live damit. Auf einer RTX 3060 liegt der Ton nur etwa 40 ms hinter dir.</td>
<td width="50%" valign="top"><h3>🎛️ 35 Effekte und Werkzeuge</h3>Radio, Roboter, Kathedrale, Helium, Equalizer, Kompressor und mehr. Sie wirken auch auf die KI-Stimme.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🔇 Rauschfilter</h3>Ein neuronales Netz entfernt Lüfter, Tastatur und Rauschen, bevor deine Stimme verändert wird.</td>
<td width="50%" valign="top"><h3>🎧 Virtuelles Mikrofon</h3>Schicke die neue Stimme über VB-CABLE an Discord, OBS oder Spiele.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>⏺️ Aufnahme</h3>Nimm die veränderte Stimme, das Original oder beides als WAV, FLAC oder MP3 auf.</td>
<td width="50%" valign="top"><h3>🔌 <a href="../API.md">Lokale API</a></h3>Bots, Spiele und Stream Decks können über HTTP und WebSocket Stimmen wechseln, live mithören und Dateien umwandeln.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🪟 Bleibt im Infobereich</h3>Schließe das Fenster, deine Stimme läuft weiter.</td>
<td width="50%" valign="top"><h3>🔒 Privat</h3>Kein Konto, keine Cloud. Aufnahmen und Modelle bleiben auf deinem Computer.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🌍 Zehn Sprachen</h3>Deutsch, Englisch, Französisch, Türkisch, Russisch, Japanisch, Chinesisch, Arabisch, Persisch und Hebräisch.</td>
<td width="50%" valign="top"><h3>🧭 Zwei Layouts</h3>Das klassische Fenster oder eine Seitenleiste mit Stimmen, Rauschfilter, Effekten und Aufnahmen.</td>
</tr>
</table>

## 🆕 Neu in 2.0.2

- Natürlichere KI-Stimme: Bei kurzen Chunks lag ein leises, roboterhaftes Surren unter der Stimme. Es ist weg.
- Aufnahmen sind stereo und lassen sich als WAV, FLAC oder MP3 speichern.
- Die App spricht zehn Sprachen und richtet sich nach deinem Computer.
- Zwei Layouts: **Klassisch** oder **Seitenleiste** mit allem hinter Symbolen am linken Rand.
- Klicke auf eine Wellenform oder ziehe darüber, um ab dieser Stelle zu hören. Eine fertige Aufnahme kann auch hinter dem Mikrofon zum Abspielen bereitstehen.
- KI-Stimmen lassen sich löschen, und 21 neue Symbole helfen, sie zu unterscheiden.
- Über das Symbol neben der Uhr schaltest du die **KI-Stimme** ein und aus und öffnest die Einstellungen.
- Mehr Animationen, die sich abschalten lassen, und kein Stocken mehr beim Öffnen von Seiten und Bereichen.

<p align="center"><img src="../images/sidebar.png" alt="Vomic" width="80%"></p>

<details open>
<summary><h2>📊 Echter Benchmark</h2></summary>

Bequemer geht es auf [unserer Seite](https://vomic-rvc.github.io/#benchmark).

Vomic und [w-okada v3](https://github.com/w-okada/voice-changer) haben auf derselben RTX 3060 dieselben 22 Aufnahmen umgewandelt: elf Sprachen, je eine Männer- und eine Frauenstimme, 15 Sekunden lang, im Sprechtempo zugeführt.

**Schnellste Umwandlung: 5,8 ms** mit Vomic, 13,1 ms mit w-okada v3 (beide mit 10-ms-Blöcken).

<p align="center"><b>Zeit zum Umwandeln eines Blocks (kürzer ist besser)</b><br><img src="../images/convert.svg" alt="Zeit zum Umwandeln eines Blocks (kürzer ist besser)" width="92%"></p>

| Block | Vomic | w-okada v3 | Vomic<br>Klang (0–10) | w-okada v3<br>Klang (0–10) |
| :-- | :-: | :-: | :-: | :-: |
| 10 ms | **5,8 ms**<br>🟢 **besserer Klang** | 13,1 ms<br>🔴 **kommt nicht mit** | **8,5** | 2,0 |
| 20 ms | **8,5 ms**<br>🟢 **besserer Klang** | 13,8 ms | **8,6** | 3,1 |
| 40 ms | **8,2 ms**<br>🟢 **besserer Klang** | 16,5 ms | **8,3** | 3,6 |
| 80 ms | **8,5 ms**<br>🟢 **besserer Klang** | 27,9 ms | **8,2** | 3,9 |

**Eine KI (Gemini), die nicht wusste, welches Programm sie hörte, zog Vomic in allen 88 Vergleichen vor.** Vomic ist bei jeder Blocklänge schneller. Ein Block muss schneller umgewandelt werden, als er dauert, sonst reißt die Stimme ab.

<details>
<summary><h3>🔊 Anhören</h3></summary>

Jede Zahl ist eine Blocklänge in ms und öffnet die Aufnahme.

<details open>
<summary><b>English</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/en_m.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/en_f.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_o80.mp3) |

</details>

<details open>
<summary><b>Türkçe</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/tr_m.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/tr_f.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_o80.mp3) |

</details>

<details open>
<summary><b>Deutsch</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/de_m.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/de_f.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_o80.mp3) |

</details>

<details>
<summary><b>Français</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/fr_m.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/fr_f.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_o80.mp3) |

</details>

<details>
<summary><b>Русский</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/ru_m.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/ru_f.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_o80.mp3) |

</details>

<details>
<summary><b>中文</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/zh_m.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/zh_f.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_o80.mp3) |

</details>

<details>
<summary><b>日本語</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/ja_m.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/ja_f.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_o80.mp3) |

</details>

<details>
<summary><b>Español</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/es_m.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/es_f.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_o80.mp3) |

</details>

<details>
<summary><b>עברית</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/he_m.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/he_f.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_o80.mp3) |

</details>

<details>
<summary><b>فارسی</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/fa_m.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/fa_f.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_o80.mp3) |

</details>

<details>
<summary><b>العربية</b></summary>

| Richtung | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: kommt nicht mit</sub> |
| :-- | :-: | :-: | :-: |
| Mann → Frau | [▶](https://vomic-rvc.github.io/bench/ar_m.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_o80.mp3) |
| Frau → Mann | [▶](https://vomic-rvc.github.io/bench/ar_f.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_o80.mp3) |

</details>

</details>

Vomic lief mit FP16. w-okada läuft auf dieser Karte nur mit FP32. Die Texte hat Fish Audio S3 gesprochen.

[Alle Zahlen, die Methode und die Tondateien (Englisch)](https://vomic-rvc.github.io/#benchmark)

**Was Gemini hörte:** Vomic klingt natürlich, sauber und weich (im Schnitt 8,4 von 10). w-okada v3 klingt oft metallisch, mit lauten, rauen Atemgeräuschen (3,1 von 10).

**Testkarte:** NVIDIA GeForce RTX 3060 in der Version mit 12 GB VRAM.

**Getestete Version:** w-okada v3.0.3 (neueste Version)

**KI-Zuhörer:** Gemini 4 Neon, Denkstufe: hoch (high)

**Testdatum:** 26.–27. Dezember 2026

</details>

## ⚡ Vomic und w-okada

[w-okada/voice-changer](https://github.com/w-okada/voice-changer) ist ein bekannter quelloffener Echtzeit-Stimmverzerrer. Wir haben beide Programme auf demselben Computer mit einer RTX 3060 und mit denselben Stimmmodellen getestet.

**Kurz gesagt:** Auf dieser Karte antwortet Vomic schneller und klingt live sauberer. w-okada läuft auf deutlich mehr Hardware und ist ein viel kleinerer Download.

<p align="center"><b>Verzögerung vom Mikrofon bis zum virtuellen Kabel (kürzer ist besser)</b><br><img src="../images/latency.svg" alt="Verzögerung vom Mikrofon bis zum virtuellen Kabel (kürzer ist besser)" width="92%"></p>

| RTX 3060 | Vomic<br>10-ms-Blöcke | w-okada v3<br>20-ms-Blöcke | w-okada v3<br>80-ms-Blöcke (Standard) |
| :-- | :-: | :-: | :-: |
| Gesamte Verzögerung (ms) | **39–42** | ≈ 71 | ≈ 175 |
| Klangnote (0–10) | **8,5** | 5,9 | 6,3 |
| Falsch verstandene Wörter (von 85) | **2** | 5 | 2 |
| Lange Aufnahme: Klangnote (0–10) | **9,0** | 5,4 | 7,0 |
| Lange Aufnahme: falsch verstandene Wörter (von 341) | **1** | 14 | 7 |
| Lange Aufnahme: zu spät fertige Blöcke | **0 / 10954** | 6 / 5547 | 0 / 1386 |

### Was sie bieten

| | Vomic | w-okada v3 |
| :-- | :-- | :-- |
| **KI-Stimme live läuft auf** | NVIDIA-Grafikkarten | Jeder DirectX-12-Grafikkarte, Apple Silicon oder nur dem Prozessor |
| **Systeme** | Windows 10 / 11 | Windows, macOS, Linux |
| **RVC-Modelle** | v1 und v2 | v2 |
| **Tonhöhenerkennung** | RMVPE, FCPE, CREPE, Harvest | RMVPE |
| **Kürzester Block, bei dem eine RTX 3060 mithält** | 10 ms | 20 ms |
| **Gegen Störgeräusche** | Neuronaler Rauschfilter | Noise Gate, Hoch- und Tiefpassfilter |
| **Stimmeffekte** | 35, auch auf der KI-Stimme | — |
| **Aufnahme** | ✅ | — |
| **API für andere Programme** | ✅ | ✅ |
| **Nutzung im Browser eines anderen Geräts** | — | ✅ |
| **Sprachen der Oberfläche** | 10 Sprachen | 14 Sprachen |
| **Download** | 40 MB, dazu 3,3 GB für KI-Stimmen | 11 MB, dazu 360 MB |
| **Lizenz** | MIT | MIT |

<sub>„—“ bedeutet, dass die Dokumentation des Programms es nicht erwähnt.</sub>

<details>
<summary><b>So haben wir gemessen</b></summary>

- Computer: RTX 3060 und Ryzen 5 5600X, Dezember 2026. w-okada 3.0.3 lief mit DirectML. Beide nutzten RMVPE und keinen Index.
- Die eigene Verzögerung des virtuellen Kabels ist nicht enthalten. Die Werte von w-okada gelten für den schnelleren Exklusivmodus. Mit Rauschfilter braucht Vomic etwa 52 ms.
- Den Klang bewertete eine KI (Gemini), die nicht wusste, welches Programm sie hörte: drei kurze Aufnahmen und eine von 109 Sekunden, mit insgesamt zwei Stimmen. Das ist ein kleiner Test.
- Mit Blöcken von 1 Sekunde erreichte w-okada 8,3, seine Engine ist also gut. Der Unterschied entsteht bei kurzen Blöcken, für die Vomic eigens trainierte Netze nutzt.
- Ohne Grafikkarte wandelt w-okada 80 ms Ton in 62 ms um. Vomic braucht 287 ms, das ist für den Livebetrieb zu langsam.
- Diese Messungen stammen vom Vomic-Projekt selbst. Probiere beide aus und vertraue deinen eigenen Ohren.

</details>

## 🚀 Installation

1. Lade `Vomic_2.0.2_x64-setup.exe` unter [Releases](https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases) herunter und starte die Datei. Administratorrechte sind nicht nötig. Die Datei ist nicht signiert, daher kann Windows eine Warnung anzeigen.
2. Starte Vomic. Eine kurze Tour zeigt dir alles Wichtige.

## 📖 So benutzt du es

### 🎙️ Erste Schritte

1. Wähle unten links dein Mikrofon und sprich. Die Pegelanzeige sollte sich bewegen.
2. Klicke in der Liste auf einen Effekt, er wirkt sofort. **Intensität** bestimmt die Stärke, **Erweitert** öffnet die Details.
3. Um dich selbst zu hören, setze Kopfhörer auf und klicke unten rechts auf das Kopfhörersymbol.
4. Schalte den **Rauschfilter** ein, wenn Lüfter, Tastatur oder Raumgeräusche zu hören sind. Eine niedrige Stärke lässt deine Stimme am natürlichsten.

### 🎭 Mit einer KI-Stimme sprechen

<p align="center"><img src="../images/ai-voice.png" alt="Mit einer KI-Stimme sprechen" width="80%"></p>

1. Für KI-Stimmen öffnest du die Karte **KI-Stimme** und klickst einmal auf **KI-Stimme einrichten**. Mit einer NVIDIA-Karte werden etwa 3,3 GB geladen.
2. Klicke auf **Stimme hinzufügen** und wähle ein RVC-Modell. Liegt eine `.index`-Datei daneben, findet Vomic sie von selbst.
3. Schalte die Karte ein und sprich. Sie zeigt an, wie viele Millisekunden die Stimme hinter dir liegt.
4. Ändere die **Tonhöhe**, bis die Stimme natürlich klingt. Darüber kannst du jeden Effekt aus der Liste legen.

| Einstellung | Wirkung |
| :-- | :-- |
| **Tonhöhe** | In Halbtönen. Von tief zu hoch etwa +12, umgekehrt etwa −12 ausprobieren. |
| **Ähnlichkeit** | Bringt den Klang näher an die Stimme, mit der das Modell trainiert wurde. Braucht eine `.index`-Datei. |
| **Block** | 10 hat die geringste Verzögerung. Stockt die Stimme, nimm 20 oder 40. |
| **Tonhöhenerkennung (F0)** | RMVPE ist am genauesten, FCPE belastet die Grafikkarte am wenigsten. Harvest und CREPE eignen sich nur für lange Blöcke. |
| **Genauigkeit** | FP16 ist schneller und klingt gleich. |
| **Konsonanten schützen** | Hält Atem und Laute wie „s“ und „t“ natürlich. Wirkt zusammen mit einer `.index`-Datei. |
| **Vorausschau** | Mehr klingt glatter, erhöht aber die Verzögerung. |

### 🎧 Discord, OBS und Spiele

1. Installiere [VB-CABLE](https://vb-audio.com/Cable/) und starte den Computer neu.
2. Wähle in Vomic unten rechts **CABLE Input** als Ausgang.
3. Discord: *Benutzereinstellungen → Sprache & Video → Eingabegerät →* **CABLE Output**. Schalte dort die Rauschunterdrückung aus, sie kann veränderte Stimmen beschädigen.
4. OBS: Füge eine Quelle *Audioeingabeaufnahme* hinzu und wähle **CABLE Output**.
5. Spiele: Wähle **CABLE Output** als Mikrofon. Gibt es diese Einstellung nicht, lege es in den Windows-Soundeinstellungen als Standardmikrofon fest.

### ⏺️ Aufnehmen

<p align="center"><img src="../images/ai-recording.png" alt="Aufnehmen" width="80%"></p>


<p align="center"><img src="../images/recordings.png" alt="Aufnehmen" width="80%"></p>

- Klicke zum Starten auf den roten Knopf und zum Beenden noch einmal.
- Unter **Aufnahmen** kannst du Aufnahmen abspielen, umbenennen, markieren, kürzen, exportieren und löschen.
- Klicke auf eine Wellenform oder ziehe darüber, um ab dieser Stelle zu hören.
- Was nach dem Stoppen passiert, bestimmst du: *Einstellungen → Aufnahme* → **Nach der Aufnahme**.
- Soll auch deine unveränderte Stimme gespeichert werden, schalte unter *Einstellungen → Aufnahme* **Original behalten** ein.

### 🎛️ Eigene Effekte bauen

<p align="center"><img src="../images/voice-lab.png" alt="Eigene Effekte bauen" width="80%"></p>

1. Öffne das **Stimmlabor** und klicke auf **Neues Preset**.
2. Mit **Modul hinzufügen** fügst du Bausteine wie Echo, Tonhöhe oder Equalizer hinzu. Die Pfeile ändern die Reihenfolge.
3. Mit **Original** und **Bearbeitet** vergleichst du beides beim Sprechen.

### ⌨️ Tastenkürzel

| | |
| :-- | :-- |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> | Mikrofon stummschalten |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> | Aufnahme starten oder beenden |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> | Aufnahme pausieren oder fortsetzen |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> | Mithören ein / aus |
| <kbd>Ctrl</kbd>+<kbd>]</kbd> | Nächster Effekt |
| <kbd>Ctrl</kbd>+<kbd>Space</kbd> | Push-to-Talk |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | Einstellungen öffnen |

Ändern kannst du sie unter *Einstellungen → Tastenkürzel*.

### 🩹 Wenn etwas nicht klappt

- **Niemand hört mich.** Der Ausgang in Vomic muss **CABLE Input** sein und das Mikrofon im anderen Programm **CABLE Output**.
- **Die Pegelanzeige bewegt sich nicht.** Erlaube Desktop-Apps in Windows den Zugriff unter *Einstellungen → Datenschutz und Sicherheit → Mikrofon*.
- **Die KI-Stimme stockt.** Wähle einen längeren Block (Chunk), stelle die Genauigkeit auf FP16 und schließe andere Programme, die die Grafikkarte nutzen.
- **Ich höre ein Echo.** Benutze Kopfhörer oder schalte das Mithören aus.
- **Vomic läuft nach dem Schließen weiter.** Das ist Absicht. Klicke mit der rechten Maustaste auf das Symbol neben der Uhr und wähle **Beenden**.

## 🤝 Verantwortungsvoll nutzen

Ahme keine echten Personen ohne deren Einwilligung nach und täusche niemanden mit einer veränderten Stimme. Für jedes Stimmmodell gelten eigene Nutzungsbedingungen.

## 📄 Lizenz

[MIT](../../LICENSE). Der Rauschfilter basiert auf [DPDFNet](https://github.com/ceva-ip/DPDFNet) (Apache 2.0).
