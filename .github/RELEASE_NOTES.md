Bug fixes and an easier way to add AI voices.

### Fixed

- **Monitoring:** with a virtual cable such as CABLE Input as the output, you could not hear your changed voice in your headphones. It now plays on your Windows default output.
- **Volume for others:** the monitoring volume no longer changes how loud you are in Discord, OBS or a game when the output is a virtual cable.
- **Recordings:** a recording could play at the wrong speed and pitch when the microphone ran at a different sample rate than the settings.
- **Index files:** an empty or wrong `.index` file is now refused with a message. Before, it was accepted and did nothing.
- **Small windows:** the bottom bar no longer covers dialogs.

### New

- **Add voice** opens a window where you choose the model, index, name and icon. **Edit** changes the index, name and icon later.

### Removed

- The **Anonymous usage data** switch. It never did anything: Vomic does not send usage data.

### Coming soon

Options that had no effect yet are now locked: DirectML, FLAC, MP3 and OGG recording, lossy quality, sample rate and buffer size.

### Installation

Download `Vomic_2.0.1_x64-setup.exe` below and run it. Your voices, recordings and settings stay. The file is not signed, so Windows may show a warning: choose **More info → Run anyway**.
