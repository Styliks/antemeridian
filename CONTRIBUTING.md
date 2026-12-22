# Contributing

Thanks for helping! Antemeridian is a small Electron app written in plain JavaScript (no build step).

- Run it: `npm install`, then `npm start`.
- Code layout: `main.js` (desktop shell), `server/` (feeds, AI, settings), `src/globe/` (3D globe and animations), `src/audio/` (voice), `src/ui/` (interface).
- Keep changes small and explain *why* in the pull request. Screenshots help for visual changes.
- Please do not add paid or tracking services. The app is meant to stay free to run, local, and without telemetry.
- Never commit API keys. `.env` and `settings.json` are ignored on purpose.
- News content: the app shows headlines, short AI summaries and links back to the original articles. Do not add features that copy full article text.
