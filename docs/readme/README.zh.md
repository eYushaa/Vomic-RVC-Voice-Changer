<div align="center">

<img src="../images/hero.svg" alt="Vomic" width="100%">

<h3>适用于 Windows 的实时 AI 变声器（RVC）</h3>

<a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/github/v/release/eYushaa/Vomic-RVC-Voice-Changer?style=for-the-badge&labelColor=23231f&color=f0513f" alt="Release"></a> <a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/badge/Windows-10%20%2F%2011-d99a6c?style=for-the-badge&labelColor=23231f" alt="Windows 10 / 11"></a> <a href="../RVC_INTEGRATION.md"><img src="https://img.shields.io/badge/RVC-v1%20%2F%20v2-d99a6c?style=for-the-badge&labelColor=23231f" alt="RVC v1 / v2"></a> <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-76746b?style=for-the-badge&labelColor=23231f" alt="License MIT"></a>

<a href="../../README.md">English</a> · <a href="README.tr.md">Türkçe</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <a href="README.ru.md">Русский</a> · <b>中文</b> · <a href="README.ja.md">日本語</a> · <a href="README.he.md">עברית</a> · <a href="README.ar.md">العربية</a> · <a href="README.fa.md">فارسی</a>

</div>

https://github.com/user-attachments/assets/c8377b94-05bf-4023-ad8f-357d6fd1cb49

**用任意 RVC 声音实时说话：加载模型，开口说话，约 40 毫秒后你的声音就会变成新的声音（RTX 3060）。**

可用于 Discord、游戏和直播。内置 35 种效果、降噪和录音。一切都在你自己的电脑上运行，不会上传任何内容。

<p align="center"><img src="../images/screenshot.png" alt="Vomic" width="92%"><br><img src="../images/effect-deep.png" alt="Deep Voice" width="46%"><img src="../images/effect-warm.png" alt="Warm Voice" width="46%"></p>

## ✨ 功能

<table>
<tr>
<td width="50%" valign="top"><h3>🎭 AI 音色</h3>加载任意 RVC v1 或 v2 模型并实时说话。在 RTX 3060 上，声音只比你晚约 40 毫秒。</td>
<td width="50%" valign="top"><h3>🎛️ 35 种效果与工具</h3>收音机、机器人、大教堂、氦气、均衡器、压缩器等，也可以叠加在 AI 音色上。</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🔇 降噪</h3>在变声之前，神经网络会先去除风扇声、键盘声和底噪。</td>
<td width="50%" valign="top"><h3>🎧 虚拟麦克风</h3>通过 VB-CABLE 把新的声音送到 Discord、OBS 或游戏。</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>⏺️ 录音</h3>可将变声后的声音、原声或两者同时录成 WAV、FLAC 或 MP3。</td>
<td width="50%" valign="top"><h3>🔌 <a href="../API.md">本地 API</a></h3>机器人、游戏和直播控制台可以通过 HTTP 和 WebSocket 切换音色、实时收听和转换文件。</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🪟 常驻系统托盘</h3>关闭窗口后，变声仍会继续运行。</td>
<td width="50%" valign="top"><h3>🔒 保护隐私</h3>无需账号，不用云端。录音和模型都留在你的电脑上。</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🌍 十种语言</h3>中文、英语、德语、法语、土耳其语、俄语、日语、阿拉伯语、波斯语和希伯来语。</td>
<td width="50%" valign="top"><h3>🧭 两种布局</h3>经典窗口，或集合声音、降噪、效果和录音的侧边栏。</td>
</tr>
</table>

## 🆕 2.0.2 新功能

- AI 声音更自然：以前使用短分块时，声音下面会有轻微的机械嗡嗡声，现在已经消除。
- 录音改为立体声，可保存为 WAV、FLAC 或 MP3。
- 应用支持十种语言，并自动使用电脑的语言。
- 两种布局：**经典**，或把所有内容收在左侧图标后的**侧边栏**。
- 点击波形或在上面拖动，就能从该处播放。录好的声音也可以停在麦克风后面，随时播放。
- AI 声音可以删除，并新增 21 个图标便于区分。
- 通过时钟旁的图标可以开关 **AI 变声** 并打开设置。
- 动画更丰富，也可以关闭；打开页面和面板时不再卡顿。

<p align="center"><img src="../images/sidebar.png" alt="Vomic" width="80%"></p>

<details open>
<summary><h2>📊 真实基准测试</h2></summary>

想要更舒适的体验，请访问[我们的页面](https://vomic-rvc.github.io/#benchmark)。

Vomic 和 [w-okada v3](https://github.com/w-okada/voice-changer) 在同一块 RTX 3060 上转换了相同的 22 段录音：十一种语言，每种各一段男声和女声，每段 15 秒，按说话速度送入。

**最快转换：5.8 毫秒**（Vomic），w-okada v3 为 13.1 毫秒（均为 10 毫秒音频块）。

<p align="center"><b>转换一个分块所需时间（越短越好）</b><br><img src="../images/convert.svg" alt="转换一个分块所需时间（越短越好）" width="92%"></p>

| 分块 | Vomic | w-okada v3 | Vomic<br>音质 (0–10) | w-okada v3<br>音质 (0–10) |
| :-- | :-: | :-: | :-: | :-: |
| 10 毫秒 | **5.8 毫秒**<br>🟢 **音质更好** | 13.1 毫秒<br>🔴 **跟不上** | **8.5** | 2.0 |
| 20 毫秒 | **8.5 毫秒**<br>🟢 **音质更好** | 13.8 毫秒 | **8.6** | 3.1 |
| 40 毫秒 | **8.2 毫秒**<br>🟢 **音质更好** | 16.5 毫秒 | **8.3** | 3.6 |
| 80 毫秒 | **8.5 毫秒**<br>🟢 **音质更好** | 27.9 毫秒 | **8.2** | 3.9 |

**一个不知道自己在听哪个程序的 AI（Gemini）在全部 88 次对比中都选择了 Vomic。** 无论哪种分块长度，Vomic 都更快。转换一个分块的时间必须短于分块本身的长度，否则声音会断断续续。

<details>
<summary><h3>🔊 试听</h3></summary>

每个数字是以毫秒为单位的分块长度，点击即可打开声音。

<details open>
<summary><b>English</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/en_m.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/en_f.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_o80.mp3) |

</details>

<details open>
<summary><b>Türkçe</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/tr_m.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/tr_f.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_o80.mp3) |

</details>

<details open>
<summary><b>Deutsch</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/de_m.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/de_f.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_o80.mp3) |

</details>

<details>
<summary><b>Français</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/fr_m.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/fr_f.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_o80.mp3) |

</details>

<details>
<summary><b>Русский</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/ru_m.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/ru_f.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_o80.mp3) |

</details>

<details>
<summary><b>中文</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/zh_m.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/zh_f.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_o80.mp3) |

</details>

<details>
<summary><b>日本語</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/ja_m.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/ja_f.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_o80.mp3) |

</details>

<details>
<summary><b>Español</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/es_m.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/es_f.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_o80.mp3) |

</details>

<details>
<summary><b>עברית</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/he_m.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/he_f.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_o80.mp3) |

</details>

<details>
<summary><b>فارسی</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/fa_m.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/fa_f.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_o80.mp3) |

</details>

<details>
<summary><b>العربية</b></summary>

| 方向 | 原声 | Vomic | w-okada v3<br><sub>🔴 10 毫秒: 跟不上</sub> |
| :-- | :-: | :-: | :-: |
| 男 → 女 | [▶](https://vomic-rvc.github.io/bench/ar_m.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_o80.mp3) |
| 女 → 男 | [▶](https://vomic-rvc.github.io/bench/ar_f.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_o80.mp3) |

</details>

</details>

Vomic 使用 FP16。w-okada 在这块显卡上只能以 FP32 运行。文本由 Fish Audio S3 朗读。

[全部数据、方法和音频文件（英文）](https://vomic-rvc.github.io/#benchmark)

**Gemini 听到了什么：** Vomic 的声音自然、干净、流畅（平均 8.4 分，满分 10 分）。w-okada v3 的声音常带金属感，呼吸声大而沙哑（3.1 分）。

**测试显卡：** NVIDIA GeForce RTX 3060，12 GB 显存版本。

**测试版本：** w-okada v3.0.3（最新版本）

**试听的 AI：** Gemini 4 Neon，思考强度：高（high）

**测试日期：** 2026 年 12 月 26 日至 27 日

</details>

## ⚡ Vomic 与 w-okada

[w-okada/voice-changer](https://github.com/w-okada/voice-changer) 是一款知名的开源实时变声器。我们在同一台配备 RTX 3060 的电脑上，用相同的音色模型运行了这两个程序。

**简而言之：**在这块显卡上，Vomic 的延迟更低，实时声音也更干净；w-okada 支持的硬件多得多，下载体积也小得多。

<p align="center"><b>从麦克风到虚拟声卡的延迟（越短越好）</b><br><img src="../images/latency.svg" alt="从麦克风到虚拟声卡的延迟（越短越好）" width="92%"></p>

| RTX 3060 | Vomic<br>10 毫秒分块 | w-okada v3<br>20 毫秒分块 | w-okada v3<br>80 毫秒分块 (默认) |
| :-- | :-: | :-: | :-: |
| 总延迟（毫秒） | **39–42** | ≈ 71 | ≈ 175 |
| 音质评分（0–10） | **8.5** | 5.9 | 6.3 |
| 听错的词（共 85 个） | **2** | 5 | 2 |
| 长录音：音质评分（0–10） | **9.0** | 5.4 | 7.0 |
| 长录音：听错的词（共 341 个） | **1** | 14 | 7 |
| 长录音：未能及时完成的分块 | **0 / 10954** | 6 / 5547 | 0 / 1386 |

### 功能对比

| | Vomic | w-okada v3 |
| :-- | :-- | :-- |
| **实时 AI 音色所需硬件** | NVIDIA 显卡 | 任意支持 DirectX 12 的显卡、Apple 芯片，或仅用处理器 |
| **系统** | Windows 10 / 11 | Windows、macOS、Linux |
| **RVC 模型** | v1 和 v2 | v2 |
| **音高检测** | RMVPE、FCPE、CREPE、Harvest | RMVPE |
| **RTX 3060 能跟上的最短分块** | 10 毫秒 | 20 毫秒 |
| **噪声处理** | 神经网络降噪 | 噪声门、高通和低通滤波 |
| **人声效果** | 35 种，也可用于 AI 音色 | — |
| **录音** | ✅ | — |
| **供其他程序使用的 API** | ✅ | ✅ |
| **在其他设备的浏览器中使用** | — | ✅ |
| **界面语言** | 10 种语言 | 14 种语言 |
| **下载大小** | 40 MB，AI 音色另需 3.3 GB | 11 MB，另需 360 MB |
| **许可证** | MIT | MIT |

<sub>“—”表示该程序的文档中没有提到这一项。</sub>

<details>
<summary><b>测量方法</b></summary>

- 电脑：RTX 3060 和 Ryzen 5 5600X，2026 年 12 月。w-okada 3.0.3 使用 DirectML 运行。两者都使用 RMVPE，且未使用索引。
- 延迟不包括虚拟声卡自身的延迟。w-okada 的数值是在更快的独占模式下测得的。开启降噪后，Vomic 的延迟约为 52 毫秒。
- 音质由 AI（Gemini）评分，它不知道自己听的是哪个程序：三段短录音和一段 109 秒的录音，共两种音色。这只是一次小规模测试。
- 使用 1 秒分块时 w-okada 得到 8.3 分，说明它的引擎很好。差距出现在短分块上，Vomic 为此使用了专门训练的网络。
- 没有显卡时，w-okada 转换 80 毫秒的声音需要 62 毫秒。Vomic 需要 287 毫秒，无法实时使用。
- 这些数据由 Vomic 项目自己测得。请两个都试试，相信自己的耳朵。

</details>

## 🚀 安装

1. 从 [Releases](https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases) 下载 `Vomic_2.0.2_x64-setup.exe` 并运行，不需要管理员权限。该文件没有数字签名，Windows 可能会显示警告。
2. 启动 Vomic，简短的引导会带你熟悉界面。

## 📖 使用方法

### 🎙️ 第一步

1. 在左下角选择麦克风并说话，音量条应该会动。
2. 在列表中点击一个效果，立即生效。**强度** 调节强度，**高级** 打开详细设置。
3. 想听到自己的声音，请戴上耳机，然后点击右下角的耳机图标。
4. 如果能听到风扇、键盘或房间的噪声，请打开 **降噪**。强度较低时，声音最自然。

### 🎭 用 AI 音色说话

<p align="center"><img src="../images/ai-voice.png" alt="用 AI 音色说话" width="80%"></p>

1. 要使用 AI 音色，请打开 **AI 变声** 卡片，点击一次 **安装 AI 变声**。使用 NVIDIA 显卡时会下载约 3.3 GB。
2. 点击 **添加声音**，选择一个 RVC 模型。如果旁边有 `.index` 文件，Vomic 会自动找到它。
3. 打开卡片上的开关并说话。卡片会显示声音比你晚多少毫秒。
4. 调整 **音高**，直到声音自然为止。你还可以叠加列表中的任意效果。

| 设置 | 作用 |
| :-- | :-- |
| **音高** | 单位为半音。低沉的声音变高时可试 +12 左右，反之 −12 左右。 |
| **相似度** | 让声音更接近模型训练时的音色，需要 `.index` 文件。 |
| **分块** | 10 的延迟最低。如果声音卡顿，请选 20 或 40。 |
| **音高检测（F0）** | RMVPE 最准确，FCPE 对显卡负担最小。Harvest 和 CREPE 只适合较长的分块。 |
| **精度** | FP16 更快，听起来一样。 |
| **保护辅音** | 让呼吸声和“s”“t”等辅音保持自然，与 `.index` 文件配合使用。 |
| **前瞻** | 数值越大越平滑，但延迟也会增加。 |

### 🎧 Discord、OBS 和游戏

1. 安装 [VB-CABLE](https://vb-audio.com/Cable/) 并重启电脑。
2. 在 Vomic 右下角把输出设为 **CABLE Input**。
3. Discord：*用户设置 → 语音和视频 → 输入设备 →* **CABLE Output**。请关闭那里的噪声抑制，它可能会破坏变声后的声音。
4. OBS：添加*音频输入采集*来源，选择 **CABLE Output**。
5. 游戏：把麦克风设为 **CABLE Output**。如果游戏没有这个设置，请在 Windows 声音设置中把它设为默认麦克风。

### ⏺️ 录音

<p align="center"><img src="../images/ai-recording.png" alt="录音" width="80%"></p>


<p align="center"><img src="../images/recordings.png" alt="录音" width="80%"></p>

- 点击红色按钮开始，再点一次停止。
- 在 **录音** 页面可以播放、重命名、加星标、裁剪、导出和删除录音。
- 点击波形或在上面拖动，就能从该处播放。
- 停止录音后做什么由你决定：*设置 → 录音* → **录音结束后**。
- 想同时保留原声，请在 *设置 → 录音* 中打开 **同时保留原声**。

### 🎛️ 制作自己的效果

<p align="center"><img src="../images/voice-lab.png" alt="制作自己的效果" width="80%"></p>

1. 打开 **声音实验室**，点击 **新预设**。
2. 用 **添加模块** 添加回声、音高、均衡器等模块，箭头可以调整顺序。
3. 说话时用 **原声** 和 **处理后** 对比前后效果。

### ⌨️ 快捷键

| | |
| :-- | :-- |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> | 麦克风静音 |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> | 开始或停止录音 |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> | 暂停或继续录音 |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> | 监听自己：开 / 关 |
| <kbd>Ctrl</kbd>+<kbd>]</kbd> | 下一个效果 |
| <kbd>Ctrl</kbd>+<kbd>Space</kbd> | 按键说话 |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | 打开设置 |

可以在 *设置 → 快捷键* 中修改。

### 🩹 遇到问题时

- **别人听不到我。** Vomic 的输出必须是 **CABLE Input**，另一个程序的麦克风必须是 **CABLE Output**。
- **音量条不动。** 在 Windows 的*设置 → 隐私和安全性 → 麦克风*中，允许桌面应用访问麦克风。
- **AI 音色卡顿。** 选择更长的分块（chunk），把精度设为 FP16，并关闭其他占用显卡的程序。
- **我听到回声。** 请使用耳机，或关闭监听自己。
- **关闭窗口后 Vomic 仍在运行。** 这是有意的设计。右键点击时钟旁的图标，选择 **退出**。

## 🤝 请负责任地使用

未经本人同意，请勿模仿真实人物，也不要用变声欺骗他人。每个音色模型都有各自的使用条款。

## 📄 许可证

[MIT](../../LICENSE)。降噪基于 [DPDFNet](https://github.com/ceva-ip/DPDFNet)（Apache 2.0）。
