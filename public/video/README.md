# Take-off footage

The flight phase opens with real footage of an airliner taking off, full screen on the projector and on
every phone, in step with the server clock. The game looks for these files:

| File | Required | Notes |
|---|---|---|
| `public/video/takeoff.mp4` | yes (to show footage) | the clip |
| `public/video/takeoff.jpg` | recommended | poster frame shown while the clip buffers |
| `public/video/takeoff.webm` | optional | VP9 copy for browsers without H.264 |

A clip is shipped (see **Credit** below — internal event use only). If `takeoff.mp4` is missing, cannot be
decoded or a browser refuses to autoplay it, the game plays its own 3D take-off (runway roll, rotation, gear up,
climb) instead — nothing breaks, nothing waits. `takeoff-portrait.mp4` is used on phones held upright.

## Specification

- Length **≤ 8 s** (anything after 9 s is never shown; the flight itself lasts `shuttle_seconds`, 40 s by default)
- **1280×720**, 16:9, 24–30 fps
- **H.264 Baseline, yuv420p**, `+faststart` (the moov atom at the front, so it starts instantly)
- **No audio track** (the page plays it muted; the engine sound is the game's own)
- **≤ 2.5 MB**
- Content: one continuous shot of a passenger aircraft accelerating down the runway and lifting off.
  No airline you do not have permission to show prominently, no people's faces, no on-screen text or watermark.

## Preparing a clip

`ffmpeg` does everything:

```sh
scripts/prep-takeoff-video.sh path/to/source.mp4            # first 8 s
scripts/prep-takeoff-video.sh path/to/source.mov 12.5       # 8 s starting at 12.5 s
scripts/prep-takeoff-video.sh path/to/source.mp4 3 7        # 7 s starting at 3 s
```

It writes `public/video/takeoff.mp4` and `public/video/takeoff.jpg` to the spec above, lowers the quality
step by step until the file is under 2.5 MB, and prints the result. Then commit the two files and deploy.

Test it locally: open the projector link of a demo match (`/demo`) and press Start — the clip plays as the
flight begins. Reload in the middle: it resumes at the right moment. Delete the file: the 3D take-off shows.

## Licence — read this before adding a file

Only footage we have the right to publish may be committed.

**Allowed**

- [Pexels](https://www.pexels.com/search/videos/airplane%20take%20off/) (Pexels Licence) and
  [Pixabay](https://pixabay.com/videos/search/airplane%20takeoff/) (Pixabay Content Licence): free for
  commercial use, no attribution required. Keep the source URL and author below anyway.
- [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Videos_of_aircraft_taking_off) files marked
  **CC0 / public domain** or **CC BY** (CC BY requires the credit below to be filled in and shown — add the same
  line to the event's credits slide; **CC BY-SA** additionally makes the edited clip CC BY-SA; avoid NC/ND).
- Footage shot by Hexaware staff, or licensed stock with a licence that covers web publication.

**Not allowed**

- Anything from films, TV, news broadcasts, airline advertising or YouTube/Instagram/TikTok uploads
  (unless the uploader's licence is one of the above and you can show it).
- Clips with a stock-site watermark, or generated/"AI" footage presented as real.

## Credit

```
Files:     takeoff.mp4 (16:9, projector), takeoff-portrait.mp4 (9:16, phones held upright), takeoff.jpg (poster)
Content:   Boeing 777 take-off (IndiGo livery), portrait phone footage
Source:    supplied by the event owner (a short-form social video); original author and licence not recorded
Use:       approved by the event owner for an INTERNAL event only (1 Dec 2026)
Changes:   8 s from 0.4 s, audio removed; 16:9 cut centred on a blurred copy of itself (scripts/prep-takeoff-video.sh)
```

**Before any public or external use** (a public deployment, a recording that is shared outside the company,
marketing), replace this clip with licence-clean footage as described above: its author and licence are unknown,
and it shows an airline's branding prominently.
