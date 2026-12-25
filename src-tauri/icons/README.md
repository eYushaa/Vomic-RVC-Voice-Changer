# Vomic icons

Tauri's bundler (`tauri_build::build()` + `bundle.icon` in `tauri.conf.json`)
expects a concrete icon set to exist **before** `cargo check`/`build` on
Windows, because the build script embeds the `.ico` into the executable
resource section.

## Required filenames

Reference from `src-tauri/tauri.conf.json` → `bundle.icon`:

| File                   | Size        | Purpose                                  |
| ---------------------- | ----------- | ---------------------------------------- |
| `32x32.png`            | 32×32       | Small taskbar / list icon                |
| `128x128.png`          | 128×128     | Window / alt-tab icon                    |
| `128x128@2x.png`       | 256×256     | HiDPI variant                            |
| `icon.ico`             | multi-size  | **Required on Windows** (exe resource)   |
| `icon.icns`            | multi-size  | macOS bundle (harmless on Windows)       |

## Changing the icon

`icon.svg` is the drawing: the V of the logotype, its right arm a microphone
with the o as the head, and waves in the red of the record button. The small sizes are drawn on their
own, with fewer and thicker parts, so that they stay clear at 16 pixels.

`npx tauri icon <a 1024x1024 png>` makes a full set from another drawing.
