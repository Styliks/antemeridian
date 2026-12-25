# Antemeridian

**A morning geopolitics briefing on an interactive 3D globe.** Open it with your coffee: the most important events of the last 24 hours, summarised by an AI of your choice, shown on a satellite globe, and read aloud in a natural voice.

*Antemeridian means "before noon" (the "a.m." in a.m./p.m.).* Free, open source (MIT), no accounts, no telemetry.

**[Try the web demo](https://styliks.github.io/antemeridian/)** (sample data, runs in your browser) · **[Download for Windows](https://github.com/Styliks/antemeridian/releases/latest)**

<!-- Add screenshots to docs/screenshots/ and uncomment:
![Globe view](docs/screenshots/globe.png)
![Résumé page](docs/screenshots/resume.png)
-->

## What it does

- **Live briefing** from 22+ news and analysis feeds (UN News, BBC, Al Jazeera, DW, Guardian, Foreign Affairs, Chatham House, Crisis Group, ...). Reuters and AP are optional (via Google News). Add your own RSS feeds in Settings.
- **Satellite globe** that flies to each story, fills the countries involved with their flag colours, tints the aggressor, and shows place pins and country tags.
- **Animation per event type**: military attacks, cyber attacks, reinforcements, fortifications, diplomacy, economic pressure.
- **Two ways to read**: story cards, or a full "executive résumé" page. Export it as PDF or Markdown.
- **Read-aloud briefing** in short, direct sentences, with continuous speech, speed and volume controls, optional live captions.
- **Fact check label** on each story: how many different outlets reported it. **Earlier coverage** links a story to previous days.
- **Yesterday's briefing** and a day picker; every day is saved on your PC.
- **Settings screen** for the AI model, voice, news sources and display.

## Download (Windows)

1. Go to the **Releases** page and download `Antemeridian-Setup-x.y.z.exe`.
2. Run it. Windows may show "Windows protected your PC" because the app is not code-signed yet: click **More info → Run anyway**.
3. Open **Settings** and choose an AI model (below), then press **Refresh**.
4. Optional: in Settings → Voice, click **Install natural voice** (about 85 MB, one time).

### Choosing the AI that writes the summaries

| Option | Cost | Notes |
|---|---|---|
| **Ollama** (on your PC) | free | Install from ollama.com, run `ollama pull llama3.1:8b`, choose "Ollama" in Settings. Slower, and small models make more mistakes. |
| **Claude** (Anthropic API) | pay per use | Create an API key at console.anthropic.com. Best quality. A Claude.ai subscription does not include API access. |
| **OpenAI-compatible** (e.g. Groq free tier) | free tier | Enter the key and base URL in Settings. |

## Run from source

Requires Node.js 20 or newer.

```bash
npm install
npm start
```

Optional extras (Windows):

```bash
npm run setup-voice     # Piper natural voice
npm run setup-kokoro    # Kokoro, the most natural voice (about 400 MB of files)
npm run test-pipeline   # check the feeds and the AI without opening the app
npm run dist            # build the Windows installer into dist/
```

Settings can also come from a `.env` file (copy `.env.example`); the Settings screen takes priority.

## Privacy

- Nothing is collected. There is no telemetry and no account.
- Article **titles and short snippets** are sent to the AI provider you choose (or stay on your PC with Ollama).
- Your API key is stored in plain text in the app's data folder (`%APPDATA%\antemeridian\settings.json`), on your PC only.
- Voices run locally.

## Important limits

- **AI summaries can be wrong.** The fact-check label counts how many outlets reported a story; it does not prove it is true. Always check the original article (every story links to it).
- This is a reading aid, not an intelligence product. Do not base decisions on it.
- Borders follow Natural Earth's default view; disputed areas are drawn as in that dataset.
- Only headlines, short AI summaries and links are shown; full articles are never copied. Respect each publisher's terms.

## Code signing policy
Windows installers are currently unsigned (the project is applying to the SignPath Foundation's free open-source program). Details, team roles and the planned attribution are in [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md). Privacy details are in [PRIVACY.md](PRIVACY.md).

## Project layout

```
main.js            desktop shell, voice engines, settings, exports
server/            feeds, AI providers, pipeline, settings storage
src/globe/         globe, flags, event animations
src/audio/         continuous voice player, text clean-up for speech
src/ui/            interface
assets/            logo and Earth texture
vendor/            three.js, topojson, country shapes
```

## Contributing and licenses

See `CONTRIBUTING.md`. Antemeridian is MIT licensed (`LICENSE`); third-party components and data are listed in `NOTICE.md`.
