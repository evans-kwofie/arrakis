# Reading Radio

Radio offers YouTube stations and a Spotify account-connected player. Starting one service stops the other. The selector and players use the reader's neutral theme; dark mode uses a small black shadow instead of a light halo.

## Spotify setup

Copy `.env.example` to `.env.local` and set `VITE_SPOTIFY_CLIENT_ID` to the public Client ID of the Arrakis Spotify Developer app. Restart the dev server after changing it. Release builds must receive the same variable at build time. Never put a client secret in the frontend or environment example.

Register this exact redirect in Spotify's dashboard:

```
http://127.0.0.1:43821/spotify/callback
```

Select Web API and Web Playback SDK. Development-mode users must be listed under Users Management using the email of the Spotify account they actually authorize in the browser. Spotify also requires the development app owner to have active Premium; SDK music playback requires Premium for the listener. Creating a developer app does not verify playback eligibility. A profile API 403 is reported as an access rejection with troubleshooting suggestions, not proof that the user is missing from the list.

Sign-in uses authorization code with PKCE in the system browser. The loopback callback checks the host, state, and unambiguous code/error. Access tokens stay in native memory, and refresh tokens use the OS credential store. If secure storage is unavailable, the connection lasts for the session. Disconnect removes saved credentials. Remote Spotify and YouTube frames cannot invoke native commands.

Connected users can choose their playlists or paste a track, album, or playlist link. The SDK player provides pause/resume, previous/next, seeking, and volume. Minimizing to the circular control preserves the same player. Closing it disconnects the device. Spotify decides account eligibility when the deprecated profile product field is absent. Unsupported protected-media playback is reported explicitly.

Live Spotify Premium sign-in and full-song playback in the desktop webview remain unverified. Controller tests use a fake SDK and do not establish real streaming compatibility.

## YouTube

YouTube uses a visible official embed. Minimizing unloads the iframe and stops audio; expanding reloads it and does not preserve its position. Background visibility and offline changes suspend YouTube. Approved provider links open in the system browser.

## Audio in other apps

While Radio is active, Arrakis checks native playback activity every 500 ms. Two consecutive active observations interrupt Radio, normally within roughly one second. Brief sounds between samples may be ignored. Music remains paused until the user resumes; Arrakis never pauses or changes the volume of another application.

- YouTube's iframe is removed, and the selector offers Resume.
- Spotify is paused without resetting its position. If pause fails or times out, Arrakis disconnects its SDK device to stop the audio.
- Polling stops when playback stops or the reader unmounts. Late replies cannot interrupt a replacement reader.

On macOS, the check queries CoreAudio process output activity. It requires the process-list property (modern macOS) and dynamically resolves libSystem's optional responsibility lookup to recognize WebKit audio helpers. If either is unavailable, automatic interruption is disabled. Shell-launched development apps also recognize WebKit helpers sharing their host's responsibility; separate WebKit apps launched under that same host may be indistinguishable in that development setup.

On Windows, the check enumerates active WASAPI playback sessions on active output devices, excludes Arrakis and its WebView2 child processes, and ignores system sounds and muted sessions. Other platforms currently leave Radio unchanged. Activity indicates an open/running audio stream, not an analysis of sound samples: a silent stream or call can still count, particularly on macOS. No microphone access, system-audio recording, song titles, or browsing history is collected.

## Validation

- `npm run build`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`
- `node scripts/check-spotify.mjs`: account/player lifecycle, native failures, interruption preserving position, fallback disconnection.
- `node scripts/check-audio-focus.mjs`: debounce, no auto-resume, unsupported platforms, transient errors, stale results.
- `node scripts/check-radio-audio.mjs`: actual React Radio with a stub provider and native API; verifies iframe removal, notice, no auto-resume, and explicit Resume.

A native macOS probe distinguished a running external audio process from a silent WKWebView playback harness's own GPU process. The Windows detector was cross-compiled for `x86_64-pc-windows-msvc`; runtime behavior on a Windows PC still needs verification.
