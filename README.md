# Machine Deck · La Beauté (concept)

First experimental site on the Machine Deck idea: a business presented as a deck of living scenes that stack as you scroll, built phone-first. The subject is La Beauté, the nail, lash and brow salon on Chancery Lane, Dublin 8. It is a design concept by MCHINE, not the salon's site: booking, gift cards and courses link to labeaute.ie, and the photographs (Unsplash) and video loops (Pexels) are placeholders for the salon's own work.

No build step and no dependencies: plain HTML, CSS and JavaScript.

## Run it

```bash
python -m http.server 5310
```

Then open http://localhost:5310 (on a phone, or the browser's device mode).

## Where things live

- `engine/deck.css`, `engine/deck.js`: the engine, the same for every site. Sticky cards that cover one another, spines, the peek of the next scene, card states (`data-state`, `data-in`, `--depth`), entrances and ambient motion tied to the active card, the motion switch, cards that grow and stick by their bottom when their content can't fit, focus that brings a covered card back, the URL following the active card, the index, the dock and the sheets (real history entries, with the photo carried across by a View Transition).
- `engine/kit.css`, `engine/kit.js`: the component kit, the same for every site, in the colours of the card each piece sits on. Masked headings (`data-mask`), roll buttons (`data-roll`, magnetic with `data-magnet`), rotating word (`data-rotate`), marquees that speed up with the scroll (`data-marquee`), the flowing menu (`data-flow`: an index whose active row becomes a moving band; each row opens a sheet at its part with `data-sheet-target`), pill-nav tabs (`data-seg`), a curved loop along an arch (`data-curve`), count-up (`data-count`), decrypted text (`data-scramble`), an odometer and a split-flap board (`MachineKit.odometer`, `MachineKit.flap`), copy-to-clipboard (`data-copy`). Ideas from React Bits, our own code. Anything that moves on its own runs only on the active card and stops with motion off.
- `site/labeaute.css`, `site/labeaute.js`: the brand and its scenes. Palette, type, the eight compositions (container queries on the card's own shape and height), the swatch fan, the gift card, the live opening status.
- `index.html`: the content, all of it in the HTML (works without JavaScript; nothing is indexed: `noindex`).

## Video

Five scenes (cover, nails, lashes, studio, academy) have a muted loop over their photograph, which is the poster and the fallback.

- **Mark-up:** `<video data-src-sm="media/x-sm.av1.webm media/x-sm.mp4" data-src-lg="…">` inside the scene's figure. The engine takes the phone (`sm`) or wide-screen (`lg`) list and plays the first file the browser can decode: AV1 where supported, H.264 otherwise. It plays only the active card, lets the next one fetch its first frames, keeps the one just covered and releases every other file. Nothing loads with motion off, on Save-Data or 2G; playback pauses while a panel is open or the tab is hidden.
- **The files** (`media/`) are made by `tools/loops.py` from the stock originals in `media/_source/`: one segment per clip whose end dissolves into its start (a seamless loop, checked frame by frame), 24 fps, no audio, one warm grade for the whole site (a stronger slate grade on the blue-lit studio clip), cropped to the frame each scene fills (720×720 for phones, 1080×1080 for wide screens; the lashes scene has its own 720×1200 portrait loop and a 1600×800 wide one), each as AV1/WebM and H.264/MP4, plus the loop's first frame as the WebP poster. Phones download 114–233 KB per scene in AV1 (246–403 KB in MP4) instead of 0.5–3 MB.
- **Re-make them:** `python tools/loops.py` (or `python tools/loops.py cover nails`). Needs ffmpeg with libx264, libaom-av1 and libwebp; set `FFMPEG` if it is not on the PATH.
- **The footage is Pexels stock** (free licence) standing in for the salon's own. The studio clip is the first one to replace: even graded, its blue light is cooler than the scene's palette.
- **Serving:** Python's `http.server` does not answer range requests, which Safari needs for video. Any real host (Vercel, Netlify, nginx) does.

## Facts used

From labeaute.ie on 29 Nov 2026: the treatment menu, the address, phone and WhatsApp, the opening hours, the 4.8 rating from 415 reviews, the gift card amounts and terms, the Academy. The salon publishes no prices, so none are shown.
