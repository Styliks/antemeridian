# Privacy

Antemeridian has no accounts, no analytics and no telemetry. It does not collect or send any information about you.

It connects to the internet only to do what you ask:

| When | Where it connects | What is sent |
|---|---|---|
| You press **Refresh** (or the automatic refresh you configured in Settings runs) | the news feeds enabled in Settings | an ordinary request for each feed, and one request per story page to find its preview photo |
| Refresh, if you chose a **cloud AI** (Claude, Groq or another provider) | that provider | the headlines and short snippets of the articles, plus your API key to authenticate |
| Refresh, if you chose **Ollama** | your own PC | the same text, but it never leaves your computer |
| You click **Install natural voice** (or run `npm run setup-voice` / `setup-kokoro`) | GitHub and Hugging Face | a normal download request for the voice files |
| You click **Read original** | your web browser | opens the article on the publisher's site |

Your settings, API keys and saved briefings are stored only on your PC, in the app's data folder (`%APPDATA%\antemeridian`). API keys are stored there in plain text. Delete that folder to remove everything.

Third-party services you choose (an AI provider, news publishers) have their own privacy policies.
