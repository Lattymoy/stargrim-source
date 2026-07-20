# Freesound sources — the black-hole jump

All takes are **CC0 (Creative Commons Zero)**: public domain, no attribution
required. Credited anyway, because knowing where a sound came from is part of
being able to replace it. Fetched via the Freesound API, trimmed to each
layer's own length and levelled to its role by `tools/blackhole-synth.py`'s
sibling prep step; the originals are the site's preview-quality mp3s.

Take 0 of every layer is the SYNTH spine (`tools/blackhole-synth.py`), not a
recording. FS1..FS3 are these:

| layer | take | freesound id |
| --- | --- | --- |
| `approach` | FS1 | [255107](https://freesound.org/s/255107/) |
| `approach` | FS2 | [269592](https://freesound.org/s/269592/) |
| `approach` | FS3 | [261210](https://freesound.org/s/261210/) |
| `pulse` | FS1 | [512389](https://freesound.org/s/512389/) |
| `pulse` | FS2 | [222517](https://freesound.org/s/222517/) |
| `pulse` | FS3 | [648534](https://freesound.org/s/648534/) |
| `strain` | FS1 | [508274](https://freesound.org/s/508274/) |
| `strain` | FS2 | [508281](https://freesound.org/s/508281/) |
| `strain` | FS3 | [508277](https://freesound.org/s/508277/) |
| `horizon` | FS1 | [162321](https://freesound.org/s/162321/) |
| `horizon` | FS2 | [259300](https://freesound.org/s/259300/) |
| `horizon` | FS3 | [121941](https://freesound.org/s/121941/) |
| `vertical` | FS1 | [616850](https://freesound.org/s/616850/) |
| `vertical` | FS2 | [693859](https://freesound.org/s/693859/) |
| `void` | FS1 | [20752](https://freesound.org/s/20752/) |
| `void` | FS2 | [343738](https://freesound.org/s/343738/) |
| `void` | FS3 | [367480](https://freesound.org/s/367480/) |
| `powerup` | FS1 | [693859](https://freesound.org/s/693859/) |
| `powerup` | FS2 | [616850](https://freesound.org/s/616850/) |
| `release` | FS1 | [812629](https://freesound.org/s/812629/) |
| `release` | FS2 | [796986](https://freesound.org/s/796986/) |
| `release` | FS3 | [322589](https://freesound.org/s/322589/) |

Swap or extend a layer by dropping another prepped take into
`public/audio/signature/` as `bh-<layer>-fsN.mp3` and adding it to
`LAYER_TAKES` in `src/space/warp/collapseTransition.js` — the desk picks it up
automatically.

## Prepped further than trimmed

`bh-vertical-fs2` (the CRT on/off button) ships **low-passed at 1.1 kHz**. Raw it
carried **37.7 % of its power above 4 kHz** — the only stem in the mix with any
real high content, and audibly a CLICK, which is the one thing this sequence has
been told twice not to be. Filtered it keeps its thunk and a defined 29 ms
attack at a 509 Hz centroid. The unfiltered original is one command away
(`ffmpeg -i <freesound 693859 preview> ...`) if the bite is ever wanted back.

## Not from Freesound

`bh-approach-fs4` and `bh-release-fs4` are the GAME'S OWN locked warp cues
(`warp-charge.mp3` / `warp-arrival.mp3`, ElevenLabs, [[Sound]]), re-trimmed to
these layers. Reused deliberately so the black-hole jump and the warp share a
voice.

## The power cuts (2026-07-19)

| layer | take | freesound id | note |
| --- | --- | --- | --- |
| `vertical` | FS3 | [169994](https://freesound.org/s/169994/) | "Power Down" — the shipped cut-off |
| `vertical` | FS4 | [159399](https://freesound.org/s/159399/) | punchier alternative |
| `powerup` | FS3 | [169994](https://freesound.org/s/169994/) | the SAME sound reversed — the cut-on |
