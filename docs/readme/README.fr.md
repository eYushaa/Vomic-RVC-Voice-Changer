<div align="center">

<img src="../images/hero.svg" alt="Vomic" width="100%">

<h3>Modificateur de voix IA en temps réel (RVC) pour Windows</h3>

<a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/github/v/release/eYushaa/Vomic-RVC-Voice-Changer?style=for-the-badge&labelColor=23231f&color=f0513f" alt="Release"></a> <a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/badge/Windows-10%20%2F%2011-d99a6c?style=for-the-badge&labelColor=23231f" alt="Windows 10 / 11"></a> <a href="../RVC_INTEGRATION.md"><img src="https://img.shields.io/badge/RVC-v1%20%2F%20v2-d99a6c?style=for-the-badge&labelColor=23231f" alt="RVC v1 / v2"></a> <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-76746b?style=for-the-badge&labelColor=23231f" alt="License MIT"></a>

<a href="../../README.md">English</a> · <a href="README.tr.md">Türkçe</a> · <a href="README.de.md">Deutsch</a> · <b>Français</b> · <a href="README.ru.md">Русский</a> · <a href="README.zh.md">中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.he.md">עברית</a> · <a href="README.ar.md">العربية</a> · <a href="README.fa.md">فارسی</a>

</div>

https://github.com/user-attachments/assets/c8377b94-05bf-4023-ad8f-357d6fd1cb49

**Parlez en direct avec n’importe quelle voix RVC : chargez un modèle, parlez, et votre voix ressort transformée environ 40 ms plus tard (RTX 3060).**

Utilisez-le sur Discord, en jeu et en stream. 35 effets, un filtre antibruit et l’enregistrement sont inclus. Tout fonctionne sur votre ordinateur, rien n’est envoyé en ligne.

<p align="center"><img src="../images/screenshot.png" alt="Vomic" width="92%"><br><img src="../images/effect-deep.png" alt="Deep Voice" width="46%"><img src="../images/effect-warm.png" alt="Warm Voice" width="46%"></p>

## ✨ Fonctionnalités

<table>
<tr>
<td width="50%" valign="top"><h3>🎭 Voix IA</h3>Chargez n’importe quel modèle RVC v1 ou v2 et parlez avec en direct. Sur une RTX 3060, le son n’a qu’environ 40 ms de retard.</td>
<td width="50%" valign="top"><h3>🎛️ 35 effets et outils</h3>Radio, robot, cathédrale, hélium, égaliseur, compresseur et plus encore. Ils s’appliquent aussi à la voix IA.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🔇 Filtre antibruit</h3>Un réseau de neurones supprime ventilateur, clavier et souffle avant la transformation de la voix.</td>
<td width="50%" valign="top"><h3>🎧 Micro virtuel</h3>Envoyez la nouvelle voix vers Discord, OBS ou vos jeux avec VB-CABLE.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>⏺️ Enregistrement</h3>Enregistrez la voix transformée, l’originale ou les deux, en WAV, FLAC ou MP3.</td>
<td width="50%" valign="top"><h3>🔌 <a href="../API.md">API locale</a></h3>Bots, jeux et Stream Decks peuvent changer de voix, écouter en direct et convertir des fichiers via HTTP et WebSocket.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🪟 Reste dans la zone de notification</h3>Fermez la fenêtre, votre voix continue de fonctionner.</td>
<td width="50%" valign="top"><h3>🔒 Privé</h3>Ni compte ni cloud. Vos enregistrements et modèles restent sur votre ordinateur.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🌍 Dix langues</h3>Français, anglais, allemand, turc, russe, japonais, chinois, arabe, persan et hébreu.</td>
<td width="50%" valign="top"><h3>🧭 Deux dispositions</h3>La fenêtre classique, ou une barre latérale avec les voix, le filtre antibruit, les effets et les enregistrements.</td>
</tr>
</table>

## 🆕 Nouveautés de la 2.0.2

- Une voix IA plus naturelle : avec des segments courts, un léger bourdonnement robotique s’entendait sous la voix. Il a disparu.
- Les enregistrements sont en stéréo et peuvent être en WAV, FLAC ou MP3.
- L’application parle dix langues et suit celle de votre ordinateur.
- Deux dispositions : **Classique**, ou **Barre latérale** avec tout derrière des icônes sur le bord gauche.
- Cliquez sur une forme d’onde ou faites glisser le curseur dessus pour écouter à partir de cet endroit. Un enregistrement terminé peut aussi attendre derrière le micro, prêt à être écouté.
- Les voix IA peuvent être supprimées, et 21 nouvelles icônes aident à les distinguer.
- L’icône près de l’horloge active ou coupe la **Voix IA** et ouvre les réglages.
- Plus d’animations, que vous pouvez désactiver, et plus de blocage à l’ouverture des pages et des panneaux.

<p align="center"><img src="../images/sidebar.png" alt="Vomic" width="80%"></p>

<details open>
<summary><h2>📊 Benchmark réel</h2></summary>

Pour une écoute plus confortable, visitez [notre page](https://vomic-rvc.github.io/#benchmark).

Vomic et [w-okada v3](https://github.com/w-okada/voice-changer) ont converti les mêmes 22 enregistrements sur la même RTX 3060 : onze langues, une voix d’homme et une voix de femme pour chacune, 15 secondes, au rythme de la parole.

**Conversion la plus rapide : 5,8 ms** avec Vomic, 13,1 ms avec w-okada v3 (blocs de 10 ms pour les deux).

<p align="center"><b>Temps de conversion d’un bloc (plus court = mieux)</b><br><img src="../images/convert.svg" alt="Temps de conversion d’un bloc (plus court = mieux)" width="92%"></p>

| Bloc | Vomic | w-okada v3 | Vomic<br>son (0–10) | w-okada v3<br>son (0–10) |
| :-- | :-: | :-: | :-: | :-: |
| 10 ms | **5,8 ms**<br>🟢 **meilleur son** | 13,1 ms<br>🔴 **ne suit pas** | **8,5** | 2,0 |
| 20 ms | **8,5 ms**<br>🟢 **meilleur son** | 13,8 ms | **8,6** | 3,1 |
| 40 ms | **8,2 ms**<br>🟢 **meilleur son** | 16,5 ms | **8,3** | 3,6 |
| 80 ms | **8,5 ms**<br>🟢 **meilleur son** | 27,9 ms | **8,2** | 3,9 |

**Une IA (Gemini), qui ne savait pas quel programme elle écoutait, a préféré Vomic dans les 88 comparaisons.** Vomic est plus rapide avec toutes les durées de bloc. Un bloc doit être converti plus vite qu’il ne dure, sinon la voix se coupe.

<details>
<summary><h3>🔊 Écouter</h3></summary>

Chaque nombre est une durée de bloc en ms et ouvre le son.

<details open>
<summary><b>English</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/en_m.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/en_f.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_o80.mp3) |

</details>

<details open>
<summary><b>Türkçe</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/tr_m.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/tr_f.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_o80.mp3) |

</details>

<details open>
<summary><b>Deutsch</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/de_m.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/de_f.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_o80.mp3) |

</details>

<details>
<summary><b>Français</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/fr_m.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/fr_f.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_o80.mp3) |

</details>

<details>
<summary><b>Русский</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/ru_m.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/ru_f.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_o80.mp3) |

</details>

<details>
<summary><b>中文</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/zh_m.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/zh_f.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_o80.mp3) |

</details>

<details>
<summary><b>日本語</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/ja_m.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/ja_f.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_o80.mp3) |

</details>

<details>
<summary><b>Español</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/es_m.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/es_f.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_o80.mp3) |

</details>

<details>
<summary><b>עברית</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/he_m.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/he_f.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_o80.mp3) |

</details>

<details>
<summary><b>فارسی</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/fa_m.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/fa_f.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_o80.mp3) |

</details>

<details>
<summary><b>العربية</b></summary>

| Sens | Original | Vomic | w-okada v3<br><sub>🔴 10 ms: ne suit pas</sub> |
| :-- | :-: | :-: | :-: |
| homme → femme | [▶](https://vomic-rvc.github.io/bench/ar_m.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_o80.mp3) |
| femme → homme | [▶](https://vomic-rvc.github.io/bench/ar_f.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_o80.mp3) |

</details>

</details>

Vomic tournait en FP16. w-okada ne tourne qu’en FP32 sur cette carte. Les textes ont été lus par Fish Audio S3.

[Tous les chiffres, la méthode et les fichiers audio (en anglais)](https://vomic-rvc.github.io/#benchmark)

**Ce que Gemini a entendu :** Vomic a un son naturel, propre et fluide (8,4 sur 10 en moyenne). w-okada v3 a souvent un son métallique, avec des respirations fortes et râpeuses (3,1 sur 10).

**Carte de test :** NVIDIA GeForce RTX 3060, version avec 12 Go de VRAM.

**Version testée :** w-okada v3.0.3 (version la plus récente)

**IA à l’écoute :** Gemini 4 Neon, niveau de réflexion : élevé (high)

**Date du test :** 26 et 27 décembre 2026

</details>

## ⚡ Vomic et w-okada

[w-okada/voice-changer](https://github.com/w-okada/voice-changer) est un modificateur de voix en temps réel open source bien connu. Nous avons testé les deux programmes sur le même ordinateur équipé d’une RTX 3060, avec les mêmes modèles de voix.

**En bref :** sur cette carte, Vomic répond plus vite et sonne plus propre en direct. w-okada fonctionne sur bien plus de matériel et son téléchargement est beaucoup plus léger.

<p align="center"><b>Délai entre le micro et le câble virtuel (plus court = mieux)</b><br><img src="../images/latency.svg" alt="Délai entre le micro et le câble virtuel (plus court = mieux)" width="92%"></p>

| RTX 3060 | Vomic<br>blocs de 10 ms | w-okada v3<br>blocs de 20 ms | w-okada v3<br>blocs de 80 ms (par défaut) |
| :-- | :-: | :-: | :-: |
| Délai total (ms) | **39–42** | ≈ 71 | ≈ 175 |
| Note sonore (0–10) | **8,5** | 5,9 | 6,3 |
| Mots mal compris (sur 85) | **2** | 5 | 2 |
| Long enregistrement : note sonore (0–10) | **9,0** | 5,4 | 7,0 |
| Long enregistrement : mots mal compris (sur 341) | **1** | 14 | 7 |
| Long enregistrement : blocs arrivés trop tard | **0 / 10954** | 6 / 5547 | 0 / 1386 |

### Ce qu’ils proposent

| | Vomic | w-okada v3 |
| :-- | :-- | :-- |
| **Matériel pour la voix IA en direct** | Cartes graphiques NVIDIA | Toute carte graphique DirectX 12, Apple silicon ou processeur seul |
| **Systèmes** | Windows 10 / 11 | Windows, macOS, Linux |
| **Modèles RVC** | v1 et v2 | v2 |
| **Détection de la hauteur** | RMVPE, FCPE, CREPE, Harvest | RMVPE |
| **Bloc le plus court tenu par une RTX 3060** | 10 ms | 20 ms |
| **Contre le bruit** | Filtre antibruit neuronal | Noise gate, filtres passe-haut et passe-bas |
| **Effets vocaux** | 35, aussi sur la voix IA | — |
| **Enregistrement** | ✅ | — |
| **API pour d’autres programmes** | ✅ | ✅ |
| **Utilisation depuis le navigateur d’un autre appareil** | — | ✅ |
| **Langues de l’interface** | 10 langues | 14 langues |
| **Téléchargement** | 40 Mo, plus 3,3 Go pour les voix IA | 11 Mo, plus 360 Mo |
| **Licence** | MIT | MIT |

<sub>« — » signifie que la documentation du programme n’en parle pas.</sub>

<details>
<summary><b>Méthode de mesure</b></summary>

- Ordinateur : RTX 3060 et Ryzen 5 5600X, décembre 2026. w-okada 3.0.3 fonctionnait avec DirectML. Les deux utilisaient RMVPE, sans index.
- Le délai propre au câble virtuel n’est pas compté. Les valeurs de w-okada correspondent à son mode exclusif, plus rapide. Avec le filtre antibruit, Vomic a besoin d’environ 52 ms.
- Le son a été noté par une IA (Gemini) qui ne savait pas quel programme elle écoutait : trois enregistrements courts et un de 109 secondes, avec deux voix au total. C’est donc un petit test.
- Avec des blocs d’une seconde, w-okada obtient 8,3 : son moteur est bon. La différence vient des blocs courts, pour lesquels Vomic utilise des réseaux entraînés exprès.
- Sans carte graphique, w-okada convertit 80 ms de son en 62 ms. Vomic a besoin de 287 ms, ce qui est trop lent pour le direct.
- Ces mesures viennent du projet Vomic lui-même. Essayez les deux et fiez-vous à vos oreilles.

</details>

## 🚀 Installation

1. Téléchargez `Vomic_2.0.2_x64-setup.exe` depuis [Releases](https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases) et lancez-le. Aucun droit d’administrateur n’est nécessaire. Le fichier n’est pas signé, Windows peut donc afficher un avertissement.
2. Démarrez Vomic. Une courte visite vous guide.

## 📖 Mode d’emploi

### 🎙️ Premiers pas

1. Choisissez votre micro en bas à gauche et parlez. L’indicateur de niveau doit bouger.
2. Cliquez sur un effet dans la liste, il s’applique aussitôt. **Intensité** règle sa force, **Avancé** ouvre les détails.
3. Pour vous entendre, mettez un casque et cliquez sur l’icône de casque en bas à droite.
4. Activez le **Filtre antibruit** si l’on entend un ventilateur, un clavier ou la pièce. Une force faible garde la voix la plus naturelle.

### 🎭 Parler avec une voix IA

<p align="center"><img src="../images/ai-voice.png" alt="Parler avec une voix IA" width="80%"></p>

1. Pour les voix IA, ouvrez la carte **Voix IA** et cliquez une fois sur **Installer la voix IA**. Environ 3,3 Go sont téléchargés avec une carte NVIDIA.
2. Cliquez sur **Ajouter une voix** et choisissez un modèle RVC. Si un fichier `.index` se trouve à côté, Vomic le détecte tout seul.
3. Activez l’interrupteur de la carte et parlez. La carte indique le retard de la voix en millisecondes.
4. Réglez la **Hauteur** jusqu’à ce que la voix paraisse naturelle. Vous pouvez y ajouter n’importe quel effet de la liste.

| Réglage | Effet |
| :-- | :-- |
| **Hauteur** | En demi-tons. D’une voix grave vers une voix aiguë, essayez environ +12 ; dans l’autre sens, environ −12. |
| **Ressemblance** | Rapproche le son de la voix d’entraînement du modèle. Nécessite un fichier `.index`. |
| **Bloc** | 10 donne le délai le plus court. Si la voix saccade, choisissez 20 ou 40. |
| **Détection de hauteur (F0)** | RMVPE est le plus précis, FCPE le plus léger pour la carte graphique. Harvest et CREPE ne conviennent qu’aux blocs longs. |
| **Précision** | FP16 est plus rapide et sonne pareil. |
| **Protéger les consonnes** | Garde naturels le souffle et les sons comme « s » et « t ». Fonctionne avec un fichier `.index`. |
| **Anticipation** | Une valeur plus élevée lisse le son mais augmente le délai. |

### 🎧 Discord, OBS et jeux

1. Installez [VB-CABLE](https://vb-audio.com/Cable/) et redémarrez l’ordinateur.
2. Dans Vomic, choisissez **CABLE Input** comme sortie en bas à droite.
3. Discord : *Paramètres utilisateur → Voix et vidéo → Périphérique d’entrée →* **CABLE Output**. Désactivez-y la suppression du bruit, qui peut abîmer les voix modifiées.
4. OBS : ajoutez une source *Capture audio (entrée)* et choisissez **CABLE Output**.
5. Jeux : choisissez **CABLE Output** comme micro. Si le jeu n’a pas ce réglage, définissez-le comme micro par défaut dans les paramètres son de Windows.

### ⏺️ Enregistrer

<p align="center"><img src="../images/ai-recording.png" alt="Enregistrer" width="80%"></p>


<p align="center"><img src="../images/recordings.png" alt="Enregistrer" width="80%"></p>

- Cliquez sur le bouton rouge pour commencer et une nouvelle fois pour arrêter.
- Dans **Enregistrements**, vous pouvez écouter, renommer, marquer, couper, exporter et supprimer vos enregistrements.
- Cliquez sur une forme d’onde ou faites glisser le curseur dessus pour écouter à partir de cet endroit.
- Vous choisissez ce qui se passe à l’arrêt : *Réglages → Enregistrement* → **Après l'enregistrement**.
- Pour garder aussi votre voix d’origine, activez **Garder aussi l'original** dans *Réglages → Enregistrement*.

### 🎛️ Créer son propre effet

<p align="center"><img src="../images/voice-lab.png" alt="Créer son propre effet" width="80%"></p>

1. Ouvrez le **Labo vocal** et cliquez sur **Nouveau préréglage**.
2. **Ajouter un module** ajoute des éléments comme écho, hauteur ou égaliseur. Les flèches changent leur ordre.
3. **Original** et **Traité** permettent de comparer pendant que vous parlez.

### ⌨️ Raccourcis

| | |
| :-- | :-- |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> | Couper le micro |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> | Démarrer ou arrêter l’enregistrement |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> | Mettre en pause ou reprendre l’enregistrement |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> | S’entendre : oui / non |
| <kbd>Ctrl</kbd>+<kbd>]</kbd> | Effet suivant |
| <kbd>Ctrl</kbd>+<kbd>Space</kbd> | Appuyer pour parler |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | Ouvrir les réglages |

Vous pouvez les modifier dans *Réglages → Raccourcis*.

### 🩹 En cas de problème

- **Personne ne m’entend.** La sortie de Vomic doit être **CABLE Input** et le micro de l’autre programme **CABLE Output**.
- **L’indicateur de niveau ne bouge pas.** Autorisez l’accès au micro pour les applications de bureau dans Windows : *Paramètres → Confidentialité et sécurité → Microphone*.
- **La voix IA saccade.** Choisissez un bloc (chunk) plus long, passez la précision en FP16 et fermez les autres programmes qui utilisent la carte graphique.
- **J’entends un écho.** Utilisez un casque ou désactivez l’écoute de votre voix.
- **Vomic tourne encore après la fermeture.** C’est voulu. Faites un clic droit sur son icône près de l’horloge et choisissez **Quitter**.

## 🤝 Usage responsable

N’imitez pas de vraies personnes sans leur accord et n’utilisez pas une voix modifiée pour tromper qui que ce soit. Chaque modèle de voix a ses propres conditions d’utilisation.

## 📄 Licence

[MIT](../../LICENSE). Le filtre antibruit est basé sur [DPDFNet](https://github.com/ceva-ip/DPDFNet) (Apache 2.0).
