# Third-party software and data

Antemeridian itself is MIT licensed (see `LICENSE`). It includes or downloads the following. Each keeps its own license.

| Component | Used for | License |
|---|---|---|
| Electron | desktop shell | MIT |
| three.js (`vendor/three.min.js`) | 3D globe | MIT |
| topojson-client (`vendor/topojson-client.min.js`) | reading country shapes | ISC |
| world-atlas (`vendor/world.js`), derived from Natural Earth | country borders | ISC (package); Natural Earth data is public domain |
| NASA Blue Marble image (`assets/earth.jpg`) | satellite globe texture | NASA imagery, public domain (credit: NASA Earth Observatory) |
| fast-xml-parser | reading RSS/Atom feeds | MIT |
| Piper (downloaded on demand) | natural voice engine | MIT |
| Piper voice `en_US-ryan-medium` (downloaded on demand) | natural voice | see the model card on Hugging Face (rhasspy/piper-voices) |
| Kokoro-82M and kokoro-js (optional, installed on demand) | most natural voice | Apache-2.0 |

Fonts are not bundled; the app uses fonts already on your computer.

## Borders and names
Country borders come from Natural Earth's default ("de facto") view. Disputed areas are drawn as in that dataset, which does not reflect any opinion of this project.

## News
Headlines and short snippets come from public RSS/Atom feeds of the outlets listed in Settings. Each story links back to the original article and names its source. All names and logos of outlets belong to their owners; this project is not affiliated with or endorsed by any of them, nor by Anthropic, OpenAI, Groq, Google or any other AI provider.
