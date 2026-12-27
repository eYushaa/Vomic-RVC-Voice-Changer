# Benchmark: Vomic 2.0.0 and w-okada v3.0.3

Measured by the Vomic project on one computer: RTX 3060 with 12 GB of VRAM, Ryzen 5 5600X, Windows 11. w-okada v3.0.3 is the newest version. You can play all sounds [on the website](https://vomic-rvc.github.io/#benchmark).

## In short

- **Sound:** an AI listener (Gemini) that was not told which program it was hearing preferred Vomic in 88 of 88 comparisons. Average rating, Vomic and w-okada: 10 ms: 8.5 and 2.0; 20 ms: 8.6 and 3.1; 40 ms: 8.3 and 3.6; 80 ms: 8.2 and 3.9.
- **Speed:** Vomic is faster at every chunk length: 5.8 against 13.1 ms at 10 ms, 8.5 against 13.8 ms at 20 ms, 8.2 against 16.5 ms at 40 ms, 8.5 against 27.9 ms at 80 ms.
- **10 ms chunks:** w-okada can’t keep up on this card. With FP32, Vomic can’t either. With FP16 it can.
- **What Gemini heard:** Vomic: natural, clean and smooth. w-okada: often metallic, with loud, raspy breaths. Its reason for every comparison is in [results.json](results.json).

## Every setting

Times are ms for converting one chunk. p50 is the usual time, p99 is what 99 % of the chunks stay under. Both are middle values over 22 recordings, over 20 for Vomic FP32, and over 15 for Vomic FP16 at 80 ms.

| Chunk | Program | p50 | p99 | Longest | Too late | Input dropped | Misheard | Pitch error | Lag | Card memory |
| --: | :-- | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| 10 ms | Vomic FP16 | 5.8 | 6.1 | 9.1 | 0 / 33000 | 0.0 s | 1.2 % | 0.20 | 11 | 1128 MB |
| 10 ms | Vomic FP32<br>🔴 **can’t keep up** | 12.0 | 12.7 | 17.7 | 30000 / 30000 | 0.0 s | 1.3 % | 0.20 | 10 | 1746 MB |
| 10 ms | w-okada v3 FP32<br>🔴 **can’t keep up** | 13.1 | 13.4 | 17.7 | 25462 / 25462 | 80.8 s | 45.3 % | 3.10 | – | 876 MB |
| 20 ms | Vomic FP16 | 8.5 | 8.9 | 10.3 | 0 / 16500 | 0.0 s | 0.4 % | 0.17 | 20 | 1184 MB |
| 20 ms | Vomic FP32 | 16.1 | 16.7 | 19.5 | 0 / 15000 | 0.0 s | 0.7 % | 0.18 | 21 | 1691 MB |
| 20 ms | w-okada v3 FP32 | 13.8 | 14.1 | 16.7 | 0 / 16512 | 0.0 s | 6.6 % | 0.27 | 30 | 879 MB |
| 40 ms | Vomic FP16 | 8.2 | 8.9 | 11.2 | 0 / 8250 | 0.0 s | 0.7 % | 0.14 | 21 | 1226 MB |
| 40 ms | Vomic FP32 | 17.8 | 18.6 | 19.7 | 0 / 7500 | 0.0 s | 0.8 % | 0.14 | 62 | 1648 MB |
| 40 ms | w-okada v3 FP32 | 16.5 | 17.3 | 26.7 | 0 / 8270 | 0.0 s | 4.5 % | 0.22 | 48 | 881 MB |
| 80 ms | Vomic FP16 | 8.5 | 9.0 | 11.5 | 0 / 2805 | 0.0 s | 0.7 % | 0.14 | 23 | 1211 MB |
| 80 ms | Vomic FP32 | 28.6 | 30.5 | 33.6 | 0 / 3740 | 0.0 s | 0.7 % | 0.14 | 63 | 1746 MB |
| 80 ms | w-okada v3 FP32 | 27.9 | 31.4 | 44.3 | 0 / 4136 | 0.0 s | 2.8 % | 0.20 | 58 | 887 MB |

- **Too late:** chunks that took longer than they last. “Can’t keep up” means at least 5 % of them, with the same rule for both programs.
- **Misheard:** how many characters Whisper large-v3 understood differently from the text, on average.
- **Pitch error:** in semitones, measured with FCPE.
- **Lag:** how far the new voice is behind the original inside the program, in ms. Sound card and cable are not included. Where a program can’t keep up, w-okada’s lag could not be measured.
- **Card memory:** growth of the graphics card’s used memory while the program ran.
- **Update:** the times and the lag of Vomic FP16 at 40 and 80 ms are from its newest build, which keeps the graphics card awake and looks ahead for 18 ms instead of 60 ms. The sounds, ratings, misheard and pitch figures at these two lengths, and the FP32 lines of this table, are from the build before, except those in Japanese. In a blind comparison, the AI listener heard no difference between the sound of the two builds.

## Every language

Blind rating from 0 to 10, and how much was misheard, each as Vomic / w-okada. Vomic FP16, w-okada FP32.

| Language | Direction | 10 ms | 20 ms | 40 ms | 80 ms | Misheard at 20 ms | Sounds |
| :-- | :-- | :-: | :-: | :-: | :-: | :-: | :-- |
| English | man to woman | **9** / 2 | **9** / 4 | **8** / 5 | **8** / 5 | 0.0 % / 0.0 % | [original](sounds/en_m.mp3), Vomic [20](sounds/en_m_v20.mp3) [80](sounds/en_m_v80.mp3), w-okada [20](sounds/en_m_o20.mp3) [80](sounds/en_m_o80.mp3) |
| English | woman to man | **9** / 2 | **9** / 3 | **9** / 3 | **9** / 4 | 0.0 % / 0.0 % | [original](sounds/en_f.mp3), Vomic [20](sounds/en_f_v20.mp3) [80](sounds/en_f_v80.mp3), w-okada [20](sounds/en_f_o20.mp3) [80](sounds/en_f_o80.mp3) |
| Turkish | man to woman | **8** / 2 | **8** / 3 | **8** / 3 | **8** / 3 | 0.0 % / 11.0 % | [original](sounds/tr_m.mp3), Vomic [20](sounds/tr_m_v20.mp3) [80](sounds/tr_m_v80.mp3), w-okada [20](sounds/tr_m_o20.mp3) [80](sounds/tr_m_o80.mp3) |
| Turkish | woman to man | **9** / 2 | **9** / 3 | **8** / 3 | **9** / 4 | 0.7 % / 13.3 % | [original](sounds/tr_f.mp3), Vomic [20](sounds/tr_f_v20.mp3) [80](sounds/tr_f_v80.mp3), w-okada [20](sounds/tr_f_o20.mp3) [80](sounds/tr_f_o80.mp3) |
| German | man to woman | **8** / 2 | **8** / 3 | **8** / 3 | **9** / 4 | 0.0 % / 3.2 % | [original](sounds/de_m.mp3), Vomic [20](sounds/de_m_v20.mp3) [80](sounds/de_m_v80.mp3), w-okada [20](sounds/de_m_o20.mp3) [80](sounds/de_m_o80.mp3) |
| German | woman to man | **9** / 2 | **9** / 3 | **8** / 3 | **9** / 4 | 0.0 % / 0.0 % | [original](sounds/de_f.mp3), Vomic [20](sounds/de_f_v20.mp3) [80](sounds/de_f_v80.mp3), w-okada [20](sounds/de_f_o20.mp3) [80](sounds/de_f_o80.mp3) |
| French | man to woman | **8** / 2 | **8** / 3 | **8** / 3 | **8** / 4 | 0.0 % / 6.6 % | [original](sounds/fr_m.mp3), Vomic [20](sounds/fr_m_v20.mp3) [80](sounds/fr_m_v80.mp3), w-okada [20](sounds/fr_m_o20.mp3) [80](sounds/fr_m_o80.mp3) |
| French | woman to man | **9** / 2 | **9** / 4 | **9** / 4 | **8** / 4 | 0.0 % / 6.2 % | [original](sounds/fr_f.mp3), Vomic [20](sounds/fr_f_v20.mp3) [80](sounds/fr_f_v80.mp3), w-okada [20](sounds/fr_f_o20.mp3) [80](sounds/fr_f_o80.mp3) |
| Russian | man to woman | **8** / 2 | **8** / 4 | **8** / 4 | **8** / 4 | 0.0 % / 2.8 % | [original](sounds/ru_m.mp3), Vomic [20](sounds/ru_m_v20.mp3) [80](sounds/ru_m_v80.mp3), w-okada [20](sounds/ru_m_o20.mp3) [80](sounds/ru_m_o80.mp3) |
| Russian | woman to man | **9** / 2 | **9** / 3 | **9** / 4 | **8** / 3 | 0.0 % / 4.7 % | [original](sounds/ru_f.mp3), Vomic [20](sounds/ru_f_v20.mp3) [80](sounds/ru_f_v80.mp3), w-okada [20](sounds/ru_f_o20.mp3) [80](sounds/ru_f_o80.mp3) |
| Chinese | man to woman | **8** / 2 | **8** / 3 | **8** / 3 | **8** / 3 | 0.0 % / 3.2 % | [original](sounds/zh_m.mp3), Vomic [20](sounds/zh_m_v20.mp3) [80](sounds/zh_m_v80.mp3), w-okada [20](sounds/zh_m_o20.mp3) [80](sounds/zh_m_o80.mp3) |
| Chinese | woman to man | **9** / 2 | **9** / 3 | **8** / 3 | **9** / 4 | 0.0 % / 15.1 % | [original](sounds/zh_f.mp3), Vomic [20](sounds/zh_f_v20.mp3) [80](sounds/zh_f_v80.mp3), w-okada [20](sounds/zh_f_o20.mp3) [80](sounds/zh_f_o80.mp3) |
| Japanese | man to woman | **8** / 2 | **8** / 3 | **9** / 5 | **8** / 4 | 0.0 % / 3.1 % | [original](sounds/ja_m.mp3), Vomic [20](sounds/ja_m_v20.mp3) [80](sounds/ja_m_v80.mp3), w-okada [20](sounds/ja_m_o20.mp3) [80](sounds/ja_m_o80.mp3) |
| Japanese | woman to man | **9** / 2 | **9** / 3 | **9** / 4 | **8** / 4 | 0.0 % / 6.2 % | [original](sounds/ja_f.mp3), Vomic [20](sounds/ja_f_v20.mp3) [80](sounds/ja_f_v80.mp3), w-okada [20](sounds/ja_f_o20.mp3) [80](sounds/ja_f_o80.mp3) |
| Spanish | man to woman | **8** / 2 | **8** / 3 | **8** / 4 | **8** / 4 | 0.0 % / 0.0 % | [original](sounds/es_m.mp3), Vomic [20](sounds/es_m_v20.mp3) [80](sounds/es_m_v80.mp3), w-okada [20](sounds/es_m_o20.mp3) [80](sounds/es_m_o80.mp3) |
| Spanish | woman to man | **9** / 2 | **9** / 3 | **8** / 4 | **8** / 4 | 0.0 % / 0.0 % | [original](sounds/es_f.mp3), Vomic [20](sounds/es_f_v20.mp3) [80](sounds/es_f_v80.mp3), w-okada [20](sounds/es_f_o20.mp3) [80](sounds/es_f_o80.mp3) |
| Hebrew | man to woman | **8** / 2 | **8** / 3 | **8** / 3 | **7** / 3 | 1.8 % / 14.0 % | [original](sounds/he_m.mp3), Vomic [20](sounds/he_m_v20.mp3) [80](sounds/he_m_v80.mp3), w-okada [20](sounds/he_m_o20.mp3) [80](sounds/he_m_o80.mp3) |
| Hebrew | woman to man | **9** / 2 | **9** / 3 | **9** / 4 | **8** / 4 | 0.9 % / 24.6 % | [original](sounds/he_f.mp3), Vomic [20](sounds/he_f_v20.mp3) [80](sounds/he_f_v80.mp3), w-okada [20](sounds/he_f_o20.mp3) [80](sounds/he_f_o80.mp3) |
| Persian | man to woman | **8** / 2 | **9** / 3 | **8** / 4 | **8** / 5 | 0.0 % / 4.0 % | [original](sounds/fa_m.mp3), Vomic [20](sounds/fa_m_v20.mp3) [80](sounds/fa_m_v80.mp3), w-okada [20](sounds/fa_m_o20.mp3) [80](sounds/fa_m_o80.mp3) |
| Persian | woman to man | **9** / 2 | **9** / 3 | **8** / 4 | **8** / 4 | 0.8 % / 7.2 % | [original](sounds/fa_f.mp3), Vomic [20](sounds/fa_f_v20.mp3) [80](sounds/fa_f_v80.mp3), w-okada [20](sounds/fa_f_o20.mp3) [80](sounds/fa_f_o80.mp3) |
| Arabic | man to woman | **8** / 2 | **8** / 3 | **8** / 3 | **8** / 3 | 3.8 % / 6.0 % | [original](sounds/ar_m.mp3), Vomic [20](sounds/ar_m_v20.mp3) [80](sounds/ar_m_v80.mp3), w-okada [20](sounds/ar_m_o20.mp3) [80](sounds/ar_m_o80.mp3) |
| Arabic | woman to man | **9** / 2 | **9** / 3 | **9** / 3 | **9** / 4 | 1.5 % / 14.3 % | [original](sounds/ar_f.mp3), Vomic [20](sounds/ar_f_v20.mp3) [80](sounds/ar_f_v80.mp3), w-okada [20](sounds/ar_f_o20.mp3) [80](sounds/ar_f_o80.mp3) |

Vomic was understood almost completely in every language. w-okada was understood completely in English and Spanish at 20 ms, and least well in Hebrew, Turkish, Arabic and Chinese.

## The whole delay in the Vomic app

Real app, real microphone, into a virtual cable. The lines for 40 and 80 ms are from the newest build. We did not measure this for w-okada in this round.

| Chunk | Precision | Delay shown by the app |
| --: | :-- | --: |
| 10 ms | FP16 | 35 ms |
| 10 ms | FP16, noise filter 30 % | 50 ms |
| 10 ms | FP32 | 80 ms |
| 20 ms | FP16 | 57 ms |
| 20 ms | FP32 | 66 ms |
| 40 ms | FP16 | 76 ms |
| 40 ms | FP32 | 87 ms |
| 80 ms | FP16 | 117 ms |
| 80 ms | FP32 | 136 ms |

## What each program does better

**Vomic:** cleaner sound with short chunks, chunks of 10 ms, shorter conversion times, less lag, less misheard speech, smaller pitch error.

**w-okada:** needs far less memory on the graphics card (879 MB against 1184 MB at 20 ms) and runs on many more graphics cards.

## Method

- Eleven languages, one man and one woman in each, 15 seconds, 48 kHz mono. The voices were read by Fish Audio S3. The same story in every language.
- Both programs used the same two voice models, RMVPE, no index and consonant protection of 0.33. No noise filter, gate or level matching. Pitch +8 semitones from man to woman, −12 from woman to man.
- Chunks were handed over at the speed of speech, one program at a time. This matters: the graphics card slows itself down while it waits. Vomic therefore gives it a little work for the last 10 ms before a 40 ms chunk and the last 30 ms before an 80 ms chunk, unless other programs keep the card busy or the computer runs on its battery. This brings an 80 ms chunk from about 29 ms down to about 8 ms, and with these chunks the card draws about 100 W instead of 30 W.
- Vomic ran at high priority on the processor and the graphics card, as the app always does. The option “AI voice first on the graphics card” was off, as it is by default. Windows was on the “High performance” power plan for both programs. The power mode of the NVIDIA driver was not changed.
- Vomic crossfade: 8, 18, 18 and 18 ms for chunks of 10, 20, 40 and 80 ms. It ran with CUDA.
- w-okada crossfade: 10, 20, 40 and 50 ms. Context 0.4 s, rolling pitch detection, “original” mode, DirectML. It was asked for FP16 as well, but reported that it ran FP32 (“fp16 requested: not offered by this form, running fp32”), so it is listed once.
- The AI listener was Gemini 4 Neon at the thinking level “high”, for all comparisons. For the blind test, both versions were made equally loud and called A and B in random order. Vomic was A in half of the comparisons.

## Limits

- One computer and one graphics card. The numbers will differ on others.
- The voices are computer-read, not live microphone recordings.
- The listener was an AI, and it heard five recordings per question, and two for Japanese. No people were asked.
- w-okada had settings for a short delay. With a longer context it may sound better.
- The Vomic project made this test. The sounds are here so that you can judge for yourself.

All raw numbers: [results.json](results.json)

**Test date:** 26–27 December 2026 (Japanese on the second day)
