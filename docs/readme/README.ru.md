<div align="center">

<img src="../images/hero.svg" alt="Vomic" width="100%">

<h3>ИИ-изменение голоса в реальном времени (RVC) для Windows</h3>

<a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/github/v/release/eYushaa/Vomic-RVC-Voice-Changer?style=for-the-badge&labelColor=23231f&color=f0513f" alt="Release"></a> <a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/badge/Windows-10%20%2F%2011-d99a6c?style=for-the-badge&labelColor=23231f" alt="Windows 10 / 11"></a> <a href="../RVC_INTEGRATION.md"><img src="https://img.shields.io/badge/RVC-v1%20%2F%20v2-d99a6c?style=for-the-badge&labelColor=23231f" alt="RVC v1 / v2"></a> <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-76746b?style=for-the-badge&labelColor=23231f" alt="License MIT"></a>

<a href="../../README.md">English</a> · <a href="README.tr.md">Türkçe</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <b>Русский</b> · <a href="README.zh.md">中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.he.md">עברית</a> · <a href="README.ar.md">العربية</a> · <a href="README.fa.md">فارسی</a>

</div>

https://github.com/user-attachments/assets/c8377b94-05bf-4023-ad8f-357d6fd1cb49

**Говорите вживую любым голосом RVC: загрузите модель, начните говорить, и примерно через 40 мс ваш голос прозвучит как новый (RTX 3060).**

Подходит для Discord, игр и стримов. Есть 35 эффектов, шумовой фильтр и запись. Всё работает на вашем компьютере, ничего не загружается в интернет.

<p align="center"><img src="../images/screenshot.png" alt="Vomic" width="92%"><br><img src="../images/effect-deep.png" alt="Deep Voice" width="46%"><img src="../images/effect-warm.png" alt="Warm Voice" width="46%"></p>

## ✨ Возможности

<table>
<tr>
<td width="50%" valign="top"><h3>🎭 ИИ-голоса</h3>Загрузите любую модель RVC v1 или v2 и говорите её голосом вживую. На RTX 3060 звук отстаёт всего примерно на 40 мс.</td>
<td width="50%" valign="top"><h3>🎛️ 35 эффектов и инструментов</h3>Радио, робот, собор, гелий, эквалайзер, компрессор и другие. Они работают и поверх ИИ-голоса.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🔇 Шумовой фильтр</h3>Нейросеть убирает шум вентилятора, клавиатуры и шипение до изменения голоса.</td>
<td width="50%" valign="top"><h3>🎧 Виртуальный микрофон</h3>Передавайте новый голос в Discord, OBS или игры через VB-CABLE.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>⏺️ Запись</h3>Записывайте изменённый голос, исходный или оба сразу в WAV, FLAC или MP3.</td>
<td width="50%" valign="top"><h3>🔌 <a href="../API.md">Локальный API</a></h3>Боты, игры и стрим-пульты могут менять голос, слушать его вживую и преобразовывать файлы по HTTP и WebSocket.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🪟 Работает в трее</h3>Закройте окно, и голос продолжит работать.</td>
<td width="50%" valign="top"><h3>🔒 Приватность</h3>Без аккаунта и облака. Записи и модели остаются на вашем компьютере.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🌍 Десять языков</h3>Русский, английский, немецкий, французский, турецкий, японский, китайский, арабский, персидский и иврит.</td>
<td width="50%" valign="top"><h3>🧭 Два вида окна</h3>Классическое окно или боковая панель с голосами, шумоподавлением, эффектами и записями.</td>
</tr>
</table>

## 🆕 Новое в 2.0.2

- ИИ-голос звучит естественнее: при коротких фрагментах под голосом слышалось слабое «роботизированное» жужжание. Его больше нет.
- Записи теперь в стерео, их можно сохранять в WAV, FLAC или MP3.
- Приложение говорит на десяти языках и берёт язык компьютера.
- Два вида окна: **Классическое** или **Боковая панель**, где всё спрятано за значками у левого края.
- Щёлкните по волне или проведите по ней, чтобы слушать с этого места. Готовая запись может ждать и за микрофоном, её можно сразу прослушать.
- ИИ-голоса можно удалять, а 21 новый значок помогает их различать.
- Значок рядом с часами включает и выключает **ИИ-голос** и открывает настройки.
- Больше анимации, которую можно отключить, и никаких зависаний при открытии страниц и панелей.

<p align="center"><img src="../images/sidebar.png" alt="Vomic" width="80%"></p>

<details open>
<summary><h2>📊 Настоящий бенчмарк</h2></summary>

Удобнее слушать на [нашей странице](https://vomic-rvc.github.io/#benchmark).

Vomic и [w-okada v3](https://github.com/w-okada/voice-changer) преобразовали одни и те же 22 записи на одной и той же RTX 3060: одиннадцать языков, мужской и женский голос на каждом, по 15 секунд, в темпе речи.

**Самое быстрое преобразование: 5,8 мс** у Vomic, 13,1 мс у w-okada v3 (в обоих случаях фрагменты по 10 мс).

<p align="center"><b>Время преобразования одного блока (чем короче, тем лучше)</b><br><img src="../images/convert.svg" alt="Время преобразования одного блока (чем короче, тем лучше)" width="92%"></p>

| Блок | Vomic | w-okada v3 | Vomic<br>звук (0–10) | w-okada v3<br>звук (0–10) |
| :-- | :-: | :-: | :-: | :-: |
| 10 мс | **5,8 мс**<br>🟢 **звук лучше** | 13,1 мс<br>🔴 **не успевает** | **8,5** | 2,0 |
| 20 мс | **8,5 мс**<br>🟢 **звук лучше** | 13,8 мс | **8,6** | 3,1 |
| 40 мс | **8,2 мс**<br>🟢 **звук лучше** | 16,5 мс | **8,3** | 3,6 |
| 80 мс | **8,5 мс**<br>🟢 **звук лучше** | 27,9 мс | **8,2** | 3,9 |

**ИИ (Gemini), не знавший, какую программу он слушает, предпочёл Vomic во всех 88 сравнениях.** Vomic быстрее при любой длине блока. Блок нужно преобразовать быстрее, чем он длится, иначе голос прерывается.

<details>
<summary><h3>🔊 Послушать</h3></summary>

Каждое число — длина блока в мс, по нему открывается звук.

<details open>
<summary><b>English</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/en_m.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/en_f.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_o80.mp3) |

</details>

<details open>
<summary><b>Türkçe</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/tr_m.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/tr_f.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_o80.mp3) |

</details>

<details open>
<summary><b>Deutsch</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/de_m.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/de_f.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_o80.mp3) |

</details>

<details>
<summary><b>Français</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/fr_m.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/fr_f.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_o80.mp3) |

</details>

<details>
<summary><b>Русский</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/ru_m.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/ru_f.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_o80.mp3) |

</details>

<details>
<summary><b>中文</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/zh_m.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/zh_f.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_o80.mp3) |

</details>

<details>
<summary><b>日本語</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/ja_m.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/ja_f.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_o80.mp3) |

</details>

<details>
<summary><b>Español</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/es_m.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/es_f.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_o80.mp3) |

</details>

<details>
<summary><b>עברית</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/he_m.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/he_f.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_o80.mp3) |

</details>

<details>
<summary><b>فارسی</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/fa_m.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/fa_f.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_o80.mp3) |

</details>

<details>
<summary><b>العربية</b></summary>

| Направление | Оригинал | Vomic | w-okada v3<br><sub>🔴 10 мс: не успевает</sub> |
| :-- | :-: | :-: | :-: |
| мужской → женский | [▶](https://vomic-rvc.github.io/bench/ar_m.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_o80.mp3) |
| женский → мужской | [▶](https://vomic-rvc.github.io/bench/ar_f.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_o80.mp3) |

</details>

</details>

Vomic работал в FP16. w-okada на этой карте работает только в FP32. Тексты прочитал Fish Audio S3.

[Все числа, метод и звуковые файлы (на английском)](https://vomic-rvc.github.io/#benchmark)

**Что услышал Gemini:** Vomic звучит естественно, чисто и плавно (в среднем 8,4 из 10). w-okada v3 часто звучит металлически, с громкими хриплыми вдохами (3,1 из 10).

**Видеокарта в тесте:** NVIDIA GeForce RTX 3060, версия с 12 ГБ видеопамяти.

**Проверенная версия:** w-okada v3.0.3 (новейшая версия)

**ИИ-слушатель:** Gemini 4 Neon, уровень размышления: высокий (high)

**Дата теста:** 26–27 декабря 2026 года

</details>

## ⚡ Vomic и w-okada

[w-okada/voice-changer](https://github.com/w-okada/voice-changer) — известная программа с открытым кодом для изменения голоса в реальном времени. Мы запустили обе программы на одном компьютере с RTX 3060 и с одними и теми же моделями голоса.

**Коротко:** на этой видеокарте у Vomic меньше задержка и чище звук вживую. w-okada работает на гораздо большем числе устройств и занимает намного меньше при загрузке.

<p align="center"><b>Задержка от микрофона до виртуального кабеля (чем короче, тем лучше)</b><br><img src="../images/latency.svg" alt="Задержка от микрофона до виртуального кабеля (чем короче, тем лучше)" width="92%"></p>

| RTX 3060 | Vomic<br>блоки по 10 мс | w-okada v3<br>блоки по 20 мс | w-okada v3<br>блоки по 80 мс (по умолчанию) |
| :-- | :-: | :-: | :-: |
| Общая задержка (мс) | **39–42** | ≈ 71 | ≈ 175 |
| Оценка звука (0–10) | **8,5** | 5,9 | 6,3 |
| Неверно понятые слова (из 85) | **2** | 5 | 2 |
| Длинная запись: оценка звука (0–10) | **9,0** | 5,4 | 7,0 |
| Длинная запись: неверно понятые слова (из 341) | **1** | 14 | 7 |
| Длинная запись: опоздавшие блоки | **0 / 10954** | 6 / 5547 | 0 / 1386 |

### Что они умеют

| | Vomic | w-okada v3 |
| :-- | :-- | :-- |
| **На чём работает ИИ-голос вживую** | Видеокарты NVIDIA | Любая видеокарта с DirectX 12, Apple silicon или только процессор |
| **Системы** | Windows 10 / 11 | Windows, macOS, Linux |
| **Модели RVC** | v1 и v2 | v2 |
| **Определение высоты тона** | RMVPE, FCPE, CREPE, Harvest | RMVPE |
| **Самый короткий блок, с которым справляется RTX 3060** | 10 мс | 20 мс |
| **Защита от шума** | Нейросетевой шумовой фильтр | Шумовой гейт, фильтры верхних и нижних частот |
| **Голосовые эффекты** | 35, в том числе для ИИ-голоса | — |
| **Запись** | ✅ | — |
| **API для других программ** | ✅ | ✅ |
| **Работа из браузера на другом устройстве** | — | ✅ |
| **Языки интерфейса** | 10 языков | 14 языков |
| **Загрузка** | 40 МБ и ещё 3,3 ГБ для ИИ-голосов | 11 МБ и ещё 360 МБ |
| **Лицензия** | MIT | MIT |

<sub>«—» означает, что в документации программы об этом не сказано.</sub>

<details>
<summary><b>Как мы измеряли</b></summary>

- Компьютер: RTX 3060 и Ryzen 5 5600X, декабрь 2026 года. w-okada 3.0.3 работала через DirectML. Обе программы использовали RMVPE без индекса.
- Собственная задержка виртуального кабеля не учтена. Значения w-okada даны для более быстрого монопольного режима. С шумовым фильтром задержка Vomic составляет около 52 мс.
- Звук оценивал ИИ (Gemini), который не знал, какую программу слушает: три короткие записи и одна на 109 секунд, всего два голоса. Это небольшой тест.
- С блоками по 1 секунде w-okada получила 8,3, то есть её движок хорош. Разница возникает на коротких блоках: для них Vomic использует специально обученные сети.
- Без видеокарты w-okada преобразует 80 мс звука за 62 мс. Vomic требуется 287 мс, что слишком медленно для работы вживую.
- Эти измерения сделал сам проект Vomic. Попробуйте обе программы и доверьтесь своему слуху.

</details>

## 🚀 Установка

1. Скачайте `Vomic_2.0.2_x64-setup.exe` на странице [Releases](https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases) и запустите. Права администратора не нужны. Файл не подписан, поэтому Windows может показать предупреждение.
2. Запустите Vomic. Короткий тур покажет, что где находится.

## 📖 Как пользоваться

### 🎙️ Первые шаги

1. Выберите микрофон внизу слева и говорите. Индикатор уровня должен двигаться.
2. Нажмите на эффект в списке, он сработает сразу. **Сила** задаёт его выраженность, **Расширенные** открывают подробности.
3. Чтобы слышать себя, наденьте наушники и нажмите значок наушников внизу справа.
4. Включите **Шумоподавление**, если слышны вентилятор, клавиатура или шум комнаты. При малой силе голос остаётся наиболее естественным.

### 🎭 Разговор ИИ-голосом

<p align="center"><img src="../images/ai-voice.png" alt="Разговор ИИ-голосом" width="80%"></p>

1. Для ИИ-голосов откройте карточку **ИИ-голос** и один раз нажмите **Установить ИИ-голос**. С видеокартой NVIDIA загрузится около 3,3 ГБ.
2. Нажмите **Добавить голос** и выберите модель RVC. Если рядом лежит файл `.index`, Vomic найдёт его сам.
3. Включите переключатель на карточке и говорите. Карточка показывает, на сколько миллисекунд голос отстаёт от вас.
4. Меняйте параметр **Высота**, пока голос не зазвучит естественно. Поверх можно наложить любой эффект из списка.

| Настройка | Что делает |
| :-- | :-- |
| **Высота** | В полутонах. Для перехода от низкого голоса к высокому попробуйте около +12, наоборот — около −12. |
| **Сходство** | Приближает звук к голосу, на котором обучена модель. Нужен файл `.index`. |
| **Блок** | При 10 задержка наименьшая. Если голос прерывается, выберите 20 или 40. |
| **Определение высоты (F0)** | RMVPE точнее всех, FCPE меньше всего нагружает видеокарту. Harvest и CREPE подходят только для длинных блоков. |
| **Точность** | FP16 быстрее, а звучит так же. |
| **Защита согласных** | Сохраняет естественными дыхание и звуки вроде «с» и «т». Работает вместе с файлом `.index`. |
| **Упреждение** | Чем больше, тем ровнее звук, но и задержка выше. |

### 🎧 Discord, OBS и игры

1. Установите [VB-CABLE](https://vb-audio.com/Cable/) и перезагрузите компьютер.
2. В Vomic выберите выход **CABLE Input** внизу справа.
3. Discord: *Настройки пользователя → Голос и видео → Устройство ввода →* **CABLE Output**. Отключите там шумоподавление: оно может испортить изменённый голос.
4. OBS: добавьте источник *Захват входного аудиопотока* и выберите **CABLE Output**.
5. Игры: выберите микрофон **CABLE Output**. Если такой настройки нет, сделайте его микрофоном по умолчанию в настройках звука Windows.

### ⏺️ Запись

<p align="center"><img src="../images/ai-recording.png" alt="Запись" width="80%"></p>


<p align="center"><img src="../images/recordings.png" alt="Запись" width="80%"></p>

- Нажмите красную кнопку, чтобы начать, и ещё раз, чтобы остановить.
- На странице **Записи** записи можно слушать, переименовывать, отмечать, обрезать, экспортировать и удалять.
- Щёлкните по волне или проведите по ней, чтобы слушать с этого места.
- Что будет после остановки записи, решаете вы: *Настройки → Запись* → **После записи**.
- Чтобы сохранять и исходный голос, включите **Сохранять и оригинал** в *Настройки → Запись*.

### 🎛️ Свой эффект

<p align="center"><img src="../images/voice-lab.png" alt="Свой эффект" width="80%"></p>

1. Откройте страницу **Лаборатория** и нажмите **Новый пресет**.
2. Кнопка **Добавить модуль** добавляет блоки: эхо, высоту тона, эквалайзер и другие. Стрелки меняют их порядок.
3. Кнопками **Оригинал** и **Обработано** сравнивайте звук прямо во время речи.

### ⌨️ Горячие клавиши

| | |
| :-- | :-- |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> | Выключить микрофон |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> | Начать или остановить запись |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> | Приостановить или продолжить запись |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> | Слышать себя: вкл / выкл |
| <kbd>Ctrl</kbd>+<kbd>]</kbd> | Следующий эффект |
| <kbd>Ctrl</kbd>+<kbd>Space</kbd> | Говорить при нажатии |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | Открыть настройки |

Их можно изменить в *Настройки → Сочетания клавиш*.

### 🩹 Если что-то не работает

- **Меня никто не слышит.** Выход в Vomic должен быть **CABLE Input**, а микрофон в другой программе — **CABLE Output**.
- **Индикатор уровня не двигается.** Разрешите классическим приложениям доступ к микрофону в Windows: *Параметры → Конфиденциальность и защита → Микрофон*.
- **ИИ-голос прерывается.** Выберите более длинный блок (chunk), установите точность FP16 и закройте другие программы, использующие видеокарту.
- **Я слышу эхо.** Используйте наушники или отключите прослушивание себя.
- **Vomic работает после закрытия окна.** Так и задумано. Щёлкните правой кнопкой по значку рядом с часами и выберите **Выход**.

## 🤝 Используйте ответственно

Не подражайте реальным людям без их согласия и не обманывайте никого с помощью изменённого голоса. У каждой модели голоса свои условия использования.

## 📄 Лицензия

[MIT](../../LICENSE). Шумовой фильтр основан на [DPDFNet](https://github.com/ceva-ip/DPDFNet) (Apache 2.0).
