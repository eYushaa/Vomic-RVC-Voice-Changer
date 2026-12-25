# Vomic for other programs

Vomic has a local server, so your own program, game, bot or stream deck can
change the voice, hear it, and convert audio files.

Switch it on under **Settings → Server** and copy the key. The address is
`http://127.0.0.1:7755`. The server can be reached from this computer only, and
every request needs the key:

    Authorization: Bearer <key>

`X-Api-Key: <key>` works too. Web pages may use the server as well (CORS is open),
as long as they have the key. An error is always `{"error": "what went wrong"}`.

| Request | |
| --- | --- |
| `GET /v1/state` | how everything is set |
| `PATCH /v1/state` | change something |
| `GET /v1/effects` | all effects |
| `GET /v1/voices` | the AI voices (RVC) you have added |
| `GET /v1/recordings` | the recordings |
| `GET /v1/recordings/{id}/audio` | one recording, as WAV |
| `POST /v1/convert` | an audio file in another voice |
| `GET /v1/stream` | WebSocket: state, levels and the live voice |

## State

    {
      "running": true,
      "effect": "robot",
      "intensity": 0.8,
      "muted": false,
      "monitoring": false,
      "monitoringVolume": 0.8,
      "noiseFilter": true,
      "noiseFilterAmount": 0.3,
      "aiVoice": true,
      "voice": "4f0c…",
      "pitch": 8,
      "recording": false,
      "paused": false,
      "latencyMs": 48
    }

Send only what should change to `PATCH /v1/state`. The answer is the new state,
and Vomic's window shows it at once. All of it can be changed except `running`
and `latencyMs`.

- `effect` and `voice` are the `id`s from `/v1/effects` and `/v1/voices`.
- `intensity`, `monitoringVolume` and `noiseFilterAmount` go from 0 to 1, `pitch`
  from -24 to 24 semitones.
- `recording: true` starts a recording, `false` ends and saves it.
- Choosing a `voice` loads it, which takes a few seconds the first time.

Example:

    curl -X PATCH http://127.0.0.1:7755/v1/state \
         -H "Authorization: Bearer $KEY" \
         -d '{"effect": "robot", "intensity": 0.8}'

## Convert a file

Send a WAV file of up to 10 minutes and get a WAV file back, in best quality:

    curl http://127.0.0.1:7755/v1/convert?pitch=8 \
         -H "Authorization: Bearer $KEY" \
         --data-binary @speech.wav -o converted.wav

`voice` (an id) and `pitch` are optional; without them Vomic's own settings hold.
While AI Voice is speaking live the answer is 409: switch it off first with
`{"aiVoice": false}`.

In Python:

    import requests
    vomic = requests.Session()
    vomic.headers["Authorization"] = "Bearer " + KEY
    voices = vomic.get("http://127.0.0.1:7755/v1/voices").json()
    out = vomic.post("http://127.0.0.1:7755/v1/convert",
                     params={"voice": voices[0]["id"], "pitch": 8},
                     data=open("speech.wav", "rb"))
    out.raise_for_status()
    open("converted.wav", "wb").write(out.content)

## Live

`ws://127.0.0.1:7755/v1/stream` sends the state at the start and whenever it
changes. Add `?levels=1` for the loudness 20 times a second, and `?audio=1` for
the finished voice. A browser cannot send headers with a WebSocket; it may put
the key into the address as `key=…`, here only.

- `{"type": "state", "state": {…}}`
- `{"type": "levels", "rms": 0.1, "peak": 0.3, "bands": […]}`
- `{"type": "audio", "sampleRate": 48000, "channels": 1, "format": "s16le"}`, then
  binary messages with that sound, about 10 ms each

Changes can be sent the same way, which is quicker than a request each:

    {"id": 1, "set": {"muted": true}}

answered by `{"type": "done", "id": 1}` or `{"type": "error", "id": 1, "error": "…"}`.

In JavaScript:

    const vomic = new WebSocket(`ws://127.0.0.1:7755/v1/stream?levels=1&key=${KEY}`);
    vomic.onmessage = (m) => {
        const event = JSON.parse(m.data);
        if (event.type === "levels") mouth.style.scale = 1 + event.rms * 4;
    };
