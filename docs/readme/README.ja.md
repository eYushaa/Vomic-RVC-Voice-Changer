<div align="center">

<img src="../images/hero.svg" alt="Vomic" width="100%">

<h3>Windows 向けリアルタイム AI ボイスチェンジャー（RVC）</h3>

<a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/github/v/release/eYushaa/Vomic-RVC-Voice-Changer?style=for-the-badge&labelColor=23231f&color=f0513f" alt="Release"></a> <a href="https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases"><img src="https://img.shields.io/badge/Windows-10%20%2F%2011-d99a6c?style=for-the-badge&labelColor=23231f" alt="Windows 10 / 11"></a> <a href="../RVC_INTEGRATION.md"><img src="https://img.shields.io/badge/RVC-v1%20%2F%20v2-d99a6c?style=for-the-badge&labelColor=23231f" alt="RVC v1 / v2"></a> <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-76746b?style=for-the-badge&labelColor=23231f" alt="License MIT"></a>

<a href="../../README.md">English</a> · <a href="README.tr.md">Türkçe</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh.md">中文</a> · <b>日本語</b> · <a href="README.he.md">עברית</a> · <a href="README.ar.md">العربية</a> · <a href="README.fa.md">فارسی</a>

</div>

https://github.com/user-attachments/assets/c8377b94-05bf-4023-ad8f-357d6fd1cb49

**好きな RVC の声でリアルタイムに話せます。モデルを読み込んで話すだけで、約 40 ms 後に新しい声になって出力されます（RTX 3060）。**

Discord、ゲーム、配信で使えます。35 種類のエフェクト、ノイズフィルター、録音機能も内蔵。すべて自分のパソコン上で動作し、何もアップロードされません。

<p align="center"><img src="../images/screenshot.png" alt="Vomic" width="92%"><br><img src="../images/effect-deep.png" alt="Deep Voice" width="46%"><img src="../images/effect-warm.png" alt="Warm Voice" width="46%"></p>

## ✨ 特長

<table>
<tr>
<td width="50%" valign="top"><h3>🎭 AI ボイス</h3>RVC v1 / v2 のモデルを読み込んで、その声でリアルタイムに話せます。RTX 3060 なら遅れは約 40 ミリ秒です。</td>
<td width="50%" valign="top"><h3>🎛️ 35 種類のエフェクトとツール</h3>ラジオ、ロボット、大聖堂、ヘリウム、イコライザー、コンプレッサーなど。AI ボイスにも重ねられます。</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🔇 ノイズフィルター</h3>声を変える前に、ニューラルネットワークがファンやキーボードの音、ノイズを取り除きます。</td>
<td width="50%" valign="top"><h3>🎧 仮想マイク</h3>VB-CABLE を通して、新しい声を Discord や OBS、ゲームに送れます。</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>⏺️ 録音</h3>変換後の声、元の声、またはその両方を WAV、FLAC、MP3 で録音できます。</td>
<td width="50%" valign="top"><h3>🔌 <a href="../API.md">ローカル API</a></h3>ボット、ゲーム、配信用コントローラーから、HTTP と WebSocket で声の切り替え、リアルタイム再生、ファイル変換ができます。</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🪟 トレイに常駐</h3>ウィンドウを閉じても、声の変換は続きます。</td>
<td width="50%" valign="top"><h3>🔒 プライバシー</h3>アカウントもクラウドも不要。録音とモデルは自分のパソコンに残ります。</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🌍 10 言語</h3>日本語、英語、ドイツ語、フランス語、トルコ語、ロシア語、中国語、アラビア語、ペルシア語、ヘブライ語。</td>
<td width="50%" valign="top"><h3>🧭 2 つのレイアウト</h3>クラシックな画面、またはボイス、ノイズフィルター、エフェクト、録音をまとめたサイドバー。</td>
</tr>
</table>

## 🆕 2.0.2 の新機能

- AI ボイスがより自然に：短いチャンクで声の下に聞こえていた、かすかな機械的なうなりがなくなりました。
- 録音がステレオになり、WAV、FLAC、MP3 で保存できます。
- アプリが 10 言語に対応し、パソコンの言語に合わせて表示されます。
- 2 つのレイアウト：**クラシック**と、すべてを左端のアイコンにまとめた**サイドバー**。
- 波形をクリックまたはドラッグすると、その位置から再生します。録り終えた音声をマイクの後ろに表示して、すぐに聞くこともできます。
- AI ボイスを削除できるようになり、見分けやすい新しいアイコンが 21 個増えました。
- 時計の横のアイコンから **AIボイス** のオン・オフと設定の表示ができます。
- アニメーションが増え、オフにもできます。ページやパネルを開くときに固まる問題も直しました。

<p align="center"><img src="../images/sidebar.png" alt="Vomic" width="80%"></p>

<details open>
<summary><h2>📊 実測ベンチマーク</h2></summary>

より快適にお聴きいただくには、[私たちのページ](https://vomic-rvc.github.io/#benchmark)をご覧ください。

Vomic と [w-okada v3](https://github.com/w-okada/voice-changer) で、同じ RTX 3060 を使って同じ 22 本の録音を変換しました。11 言語、それぞれ男声と女声、各 15 秒を、話す速さで入力しています。

**最速の変換：5.8 ミリ秒**（Vomic）。w-okada v3 は 13.1 ミリ秒（どちらも 10 ミリ秒のチャンク）。

<p align="center"><b>1 チャンクの変換時間（短いほど良い）</b><br><img src="../images/convert.svg" alt="1 チャンクの変換時間（短いほど良い）" width="92%"></p>

| チャンク | Vomic | w-okada v3 | Vomic<br>音質 (0–10) | w-okada v3<br>音質 (0–10) |
| :-- | :-: | :-: | :-: | :-: |
| 10 ミリ秒 | **5.8 ミリ秒**<br>🟢 **より良い音質** | 13.1 ミリ秒<br>🔴 **間に合わない** | **8.5** | 2.0 |
| 20 ミリ秒 | **8.5 ミリ秒**<br>🟢 **より良い音質** | 13.8 ミリ秒 | **8.6** | 3.1 |
| 40 ミリ秒 | **8.2 ミリ秒**<br>🟢 **より良い音質** | 16.5 ミリ秒 | **8.3** | 3.6 |
| 80 ミリ秒 | **8.5 ミリ秒**<br>🟢 **より良い音質** | 27.9 ミリ秒 | **8.2** | 3.9 |

**どちらのプログラムかを知らされていない AI（Gemini）は、88 回の比較すべてで Vomic を選びました。** どのチャンクの長さでも Vomic のほうが速いです。チャンクはその長さより短い時間で変換する必要があり、間に合わないと声が途切れます。

<details>
<summary><h3>🔊 聴く</h3></summary>

数字はチャンクの長さ（ミリ秒）で、クリックすると音声が開きます。

<details open>
<summary><b>English</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/en_m.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/en_f.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/en_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/en_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/en_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/en_f_o80.mp3) |

</details>

<details open>
<summary><b>Türkçe</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/tr_m.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/tr_f.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/tr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/tr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/tr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/tr_f_o80.mp3) |

</details>

<details open>
<summary><b>Deutsch</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/de_m.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/de_f.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/de_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/de_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/de_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/de_f_o80.mp3) |

</details>

<details>
<summary><b>Français</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/fr_m.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/fr_f.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fr_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fr_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fr_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fr_f_o80.mp3) |

</details>

<details>
<summary><b>Русский</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/ru_m.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/ru_f.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ru_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ru_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ru_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ru_f_o80.mp3) |

</details>

<details>
<summary><b>中文</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/zh_m.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/zh_f.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/zh_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/zh_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/zh_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/zh_f_o80.mp3) |

</details>

<details>
<summary><b>日本語</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/ja_m.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/ja_f.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ja_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ja_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ja_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ja_f_o80.mp3) |

</details>

<details>
<summary><b>Español</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/es_m.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/es_f.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/es_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/es_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/es_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/es_f_o80.mp3) |

</details>

<details>
<summary><b>עברית</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/he_m.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/he_f.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/he_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/he_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/he_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/he_f_o80.mp3) |

</details>

<details>
<summary><b>فارسی</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/fa_m.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/fa_f.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/fa_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/fa_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/fa_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/fa_f_o80.mp3) |

</details>

<details>
<summary><b>العربية</b></summary>

| 方向 | 元の声 | Vomic | w-okada v3<br><sub>🔴 10 ミリ秒: 間に合わない</sub> |
| :-- | :-: | :-: | :-: |
| 男性 → 女性 | [▶](https://vomic-rvc.github.io/bench/ar_m.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_m_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_m_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_m_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_m_o80.mp3) |
| 女性 → 男性 | [▶](https://vomic-rvc.github.io/bench/ar_f.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_v10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_v20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_v40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_v80.mp3) | [10](https://vomic-rvc.github.io/bench/ar_f_o10.mp3) · [20](https://vomic-rvc.github.io/bench/ar_f_o20.mp3) · [40](https://vomic-rvc.github.io/bench/ar_f_o40.mp3) · [80](https://vomic-rvc.github.io/bench/ar_f_o80.mp3) |

</details>

</details>

Vomic は FP16 で動かしました。w-okada はこのカードでは FP32 でのみ動きます。文章は Fish Audio S3 が読み上げました。

[すべての数値、測定方法、音声ファイル（英語）](https://vomic-rvc.github.io/#benchmark)

**Gemini の感想：** Vomic は自然でクリア、なめらかな声です（平均 8.4 点、10 点満点）。w-okada v3 は金属的な音になりやすく、息の音が大きくかすれています（3.1 点）。

**テストに使ったカード：** NVIDIA GeForce RTX 3060、VRAM 12 GB 版。

**テストしたバージョン：** w-okada v3.0.3（最新版）

**聴き比べた AI：** Gemini 4 Neon、思考レベル：高（high）

**テスト日：** 2026 年 12 月 26 日・27 日

</details>

## ⚡ Vomic と w-okada

[w-okada/voice-changer](https://github.com/w-okada/voice-changer) は、よく知られたオープンソースのリアルタイムボイスチェンジャーです。RTX 3060 を載せた同じパソコンで、同じ音声モデルを使って両方を動かしました。

**まとめ：** このグラフィックボードでは、Vomic のほうが遅れが少なく、リアルタイムの音もきれいです。w-okada は対応ハードウェアがずっと多く、ダウンロードもはるかに小さく済みます。

<p align="center"><b>マイクから仮想ケーブルまでの遅延（短いほど良い）</b><br><img src="../images/latency.svg" alt="マイクから仮想ケーブルまでの遅延（短いほど良い）" width="92%"></p>

| RTX 3060 | Vomic<br>10 ミリ秒チャンク | w-okada v3<br>20 ミリ秒チャンク | w-okada v3<br>80 ミリ秒チャンク (既定) |
| :-- | :-: | :-: | :-: |
| 合計の遅延（ミリ秒） | **39–42** | ≈ 71 | ≈ 175 |
| 音質の評価（0–10） | **8.5** | 5.9 | 6.3 |
| 聞き間違えた単語（85 語中） | **2** | 5 | 2 |
| 長い録音：音質の評価（0–10） | **9.0** | 5.4 | 7.0 |
| 長い録音：聞き間違えた単語（341 語中） | **1** | 14 | 7 |
| 長い録音：間に合わなかったチャンク | **0 / 10954** | 6 / 5547 | 0 / 1386 |

### 機能の比較

| | Vomic | w-okada v3 |
| :-- | :-- | :-- |
| **リアルタイム AI ボイスの動作環境** | NVIDIA のグラフィックボード | DirectX 12 対応のグラフィックボード、Apple シリコン、または CPU のみ |
| **OS** | Windows 10 / 11 | Windows、macOS、Linux |
| **RVC モデル** | v1 と v2 | v2 |
| **ピッチ検出** | RMVPE、FCPE、CREPE、Harvest | RMVPE |
| **RTX 3060 で間に合う最短のチャンク** | 10 ミリ秒 | 20 ミリ秒 |
| **ノイズ対策** | ニューラルノイズフィルター | ノイズゲート、ハイパス、ローパス |
| **ボイスエフェクト** | 35 種類、AI ボイスにも使用可 | — |
| **録音** | ✅ | — |
| **他のプログラム向け API** | ✅ | ✅ |
| **別の端末のブラウザーから使用** | — | ✅ |
| **画面の言語** | 10 言語 | 14 言語 |
| **ダウンロード** | 40 MB、AI ボイス用に別途 3.3 GB | 11 MB、別途 360 MB |
| **ライセンス** | MIT | MIT |

<sub>「—」は、そのプログラムのドキュメントに記載がないことを表します。</sub>

<details>
<summary><b>測定方法</b></summary>

- パソコン：RTX 3060 と Ryzen 5 5600X、2026 年 12 月。w-okada 3.0.3 は DirectML で動かしました。どちらも RMVPE を使い、インデックスは使っていません。
- 仮想ケーブル自体の遅延は含みません。w-okada の値は、より速い排他モードのものです。ノイズフィルターを入れると、Vomic の遅延は約 52 ミリ秒になります。
- 音質は、どちらのプログラムかを知らされていない AI（Gemini）が評価しました。短い録音 3 本と 109 秒の録音 1 本、声は合計 2 種類です。小規模なテストです。
- 1 秒のチャンクでは w-okada は 8.3 点で、エンジン自体は優秀です。差が出るのは短いチャンクで、Vomic はそのために専用に学習したネットワークを使っています。
- グラフィックボードなしの場合、w-okada は 80 ミリ秒分の音を 62 ミリ秒で変換します。Vomic は 287 ミリ秒かかり、リアルタイムには間に合いません。
- この測定は Vomic プロジェクト自身によるものです。両方を試して、自分の耳で確かめてください。

</details>

## 🚀 インストール

1. [Releases](https://github.com/eYushaa/Vomic-RVC-Voice-Changer/releases) から `Vomic_2.0.2_x64-setup.exe` をダウンロードして実行します。管理者権限は不要です。署名のないファイルなので、Windows が警告を出すことがあります。
2. Vomic を起動します。短いツアーが使い方を案内します。

## 📖 使い方

### 🎙️ はじめに

1. 左下でマイクを選んで話してください。レベルバーが動けば準備完了です。
2. 一覧からエフェクトをクリックすると、すぐに効きます。**強さ** で強さを、**詳細設定** で細かい設定を変えられます。
3. 自分の声を聞くには、ヘッドホンをつけて右下のヘッドホンのアイコンをクリックします。
4. ファンやキーボード、部屋の音が入るときは **ノイズフィルター** をオンにします。強さを低めにすると、声が最も自然に残ります。

### 🎭 AI ボイスで話す

<p align="center"><img src="../images/ai-voice.png" alt="AI ボイスで話す" width="80%"></p>

1. AI ボイスを使うには、**AIボイス** カードを開き、**AIボイスをセットアップ** を一度クリックします。NVIDIA のグラフィックボードでは約 3.3 GB をダウンロードします。
2. **ボイスを追加** をクリックして RVC モデルを選びます。隣に `.index` ファイルがあれば、Vomic が自動で見つけます。
3. カードのスイッチをオンにして話します。声が何ミリ秒遅れているかがカードに表示されます。
4. 自然に聞こえるまで **ピッチ** を調整します。一覧のエフェクトを重ねることもできます。

| 設定 | はたらき |
| :-- | :-- |
| **ピッチ** | 半音単位です。低い声から高い声へは +12 前後、逆は −12 前後を試してください。 |
| **似せる度合い** | モデルが学習した声に音を近づけます。`.index` ファイルが必要です。 |
| **チャンク** | 10 が最も遅れの少ない設定です。声が途切れるときは 20 か 40 を選びます。 |
| **ピッチ検出 (F0)** | RMVPE が最も正確で、FCPE はグラフィックボードへの負担が最小です。Harvest と CREPE は長いチャンク専用です。 |
| **精度** | FP16 のほうが速く、音は同じです。 |
| **子音を保護** | 息や「s」「t」のような音を自然に保ちます。`.index` ファイルと一緒に使います。 |
| **先読み** | 大きくするとなめらかになりますが、遅れも増えます。 |

### 🎧 Discord・OBS・ゲーム

1. [VB-CABLE](https://vb-audio.com/Cable/) をインストールし、パソコンを再起動します。
2. Vomic の右下で、出力に **CABLE Input** を選びます。
3. Discord：*ユーザー設定 → 音声・ビデオ → 入力デバイス →* **CABLE Output**。変換した声が崩れることがあるため、ノイズ抑制はオフにします。
4. OBS：*音声入力キャプチャ*を追加し、**CABLE Output** を選びます。
5. ゲーム：マイクに **CABLE Output** を選びます。設定がない場合は、Windows のサウンド設定で既定のマイクにします。

### ⏺️ 録音

<p align="center"><img src="../images/ai-recording.png" alt="録音" width="80%"></p>


<p align="center"><img src="../images/recordings.png" alt="録音" width="80%"></p>

- 赤いボタンをクリックすると始まり、もう一度クリックすると止まります。
- **録音** では、録音の再生、名前の変更、お気に入り、トリミング、書き出し、削除ができます。
- 波形をクリックまたはドラッグすると、その位置から再生します。
- 録音を止めたあとの動作は *設定 → 録音* → **録音のあと** で選べます。
- 元の声も残すには、*設定 → 録音* で **元の音も残す** をオンにします。

### 🎛️ 自分だけのエフェクトを作る

<p align="center"><img src="../images/voice-lab.png" alt="自分だけのエフェクトを作る" width="80%"></p>

1. **ボイスラボ** を開き、**新しいプリセット** をクリックします。
2. **モジュールを追加** でエコー、ピッチ、イコライザーなどの部品を追加します。矢印で順番を変えられます。
3. **元の音** と **処理後** を切り替えて、話しながら聞き比べられます。

### ⌨️ ショートカット

| | |
| :-- | :-- |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> | マイクをミュート |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> | 録音の開始・停止 |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> | 録音の一時停止・再開 |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> | 自分の声を聞く：オン / オフ |
| <kbd>Ctrl</kbd>+<kbd>]</kbd> | 次のエフェクト |
| <kbd>Ctrl</kbd>+<kbd>Space</kbd> | プッシュトゥトーク |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | 設定を開く |

*設定 → ショートカット* で変更できます。

### 🩹 うまく動かないとき

- **相手に声が届かない。** Vomic の出力は **CABLE Input**、相手のプログラムのマイクは **CABLE Output** にします。
- **レベルバーが動かない。** Windows の*設定 → プライバシーとセキュリティ → マイク*で、デスクトップアプリのアクセスを許可します。
- **AI ボイスが途切れる。** チャンクを長くし、精度を FP16 にして、グラフィックボードを使う他のプログラムを閉じます。
- **エコーが聞こえる。** ヘッドホンを使うか、自分の声を聞く機能をオフにします。
- **閉じても Vomic が動いている。** 仕様です。時計の横のアイコンを右クリックし、**終了** を選びます。

## 🤝 責任ある利用を

本人の同意なしに実在の人物の声をまねたり、変えた声で人をだましたりしないでください。音声モデルにはそれぞれ利用規約があります。

## 📄 ライセンス

[MIT](../../LICENSE)。ノイズフィルターは [DPDFNet](https://github.com/ceva-ip/DPDFNet)（Apache 2.0）をもとにしています。
