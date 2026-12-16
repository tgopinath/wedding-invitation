# Invito

An animated invitation maker that runs entirely in the browser. Three steps: **details → one of 12 animated designs → a share link**. There is no server and no account: everything the guest needs travels inside the link (`#i=…`), so the link *is* the invitation.

Live: <https://invito-wedding-pearl.vercel.app/> (Vercel project `invito-wedding`, deployed with the Vercel CLI; it is not connected to this Git repository, so pushing does not deploy).

The iOS app is a separate project (Invito-iOS). This repository is the web app only: `index.html` holds the whole app (HTML, CSS and one script). `v1.html` is the first version, kept for reference.

## Features

- **Occasions** — wedding, engagement, birthday, housewarming (Gruhapravesam / புதுமனை புகுவிழா), naming ceremony (Namakaranam), puberty function (Manjal Neerattu Vizha), baby shower (Valaikaapu & Seemantham) and anniversary. All 12 designs work for every occasion: headings, blessing lines (for example শুভ সাধ on Shubho Alpona for a baby shower) and the typical programme change with it, in English and Tamil. One-name occasions (a birthday, a family's housewarming) show one name and drop the "&".
- **12 designs** with their own openings — temple doors, a blooming mandala, a jharokha window, Kanjivaram silk, Gatsby gates, a galaxy warp and more — each with three colourways. 3D designs add WebGL particles (three.js, loaded only when used).
- **Live countdown, story and schedule** on every design.
- **Tamil & English** — an optional தமிழ் / English switch for guests, with the maker's own Tamil wording.
- **Personal guest links** — `&g=<name>[.<events>]` greets the guest by name and shows only their events.
- **Editing** — drag the handle (or use the arrow keys on it) to reorder schedule rows and story paragraphs; in Step 2, sliders set the name size, invitation-line size and how high the text sits on the opening card. These are adjustments, not free-form placement.
- **Photo** — cropped to 4:5 and shrunk on the device to a JPEG of about 40 KB. See "Why the photo can go in the link" below.
- **Image and PDF export** — a 1080-pixel-wide PNG of the opening card (for WhatsApp status), and the whole invitation on DL pages (99 × 210 mm) through the browser's print dialog, where "Save as PDF" makes the file. Uses html-to-image (loaded from jsDelivr with SRI on first use).
- **Video invite** — a 720 × 1280 video: the opening card, a slow scroll through the whole invitation and a closing card, with falling petals. Music is either a generated melody (WebAudio: a bell melody in the Mohanam scale over a Sa–Pa drone) or a song picked from the device. Recorded in the browser with `canvas.captureStream()` + `MediaRecorder`; nothing is uploaded.
  - Chrome/Edge 126+ and Safari 14.5+ record **MP4** (which WhatsApp accepts). Firefox records **WebM**, which WhatsApp does not take. Recording runs in real time (about 20–35 s) and needs the tab to stay open.
- **RSVP** — guests reply through WhatsApp or email with a structured message: name, who the link was for, yes/no, how many, which events, and a note. The host pastes replies (one or many, timestamps and all) into the **Guest list** (Step 3 → "Open guest list", or `#rsvps`) to see people coming, declines, a headcount per event, and who with a personal link has not replied. It also exports CSV. The list is stored only in this browser (`localStorage`), so it is per device.
- **Download** — the invitation as a single HTML file that works offline and keeps the full photo.

No ads.

## Why the photo can go in the link

A URL can be long — browsers accept far more than 50,000 characters, and WhatsApp passes such links — but SMS, some email apps and social sites cut long links. So:

- The photo is shrunk to about 40 KB and stored as raw JPEG bytes in the link (base64 once), adding roughly 50,000 characters.
- The Share step says so when the link gets long, and offers a short link without the photo (a few hundred characters) or the downloaded HTML file, which keeps the photo.
- The image, PDF and video exports always include the photo, because they are made on the device.

## Link format

`#i=y.<base64url( flags | [3-byte JSON length] | JSON (deflate-raw if flags&1) | JPEG if flags&2 )>`. The JSON uses short keys (`pack()` in `index.html`). Newer fields are only written when they differ from the default — `O` (occasion) and `L` (`[name %, line %, offset px]`) — so wedding links are byte-for-byte what they were. Old `z.` / `j.` links still decode exactly as before (see `tests/fixtures`). A guest link appends `&g=<base64url(name)>[.<base36 event mask>]`.

## Development

Open `index.html` in a browser, or serve the folder (`npx serve .`). There is no build step.

```sh
node --test tests/*.test.mjs   # link codec, guest links, Tamil, occasions, RSVP parsing — offline, no browser
node tests/browser.e2e.mjs     # headless Chrome: builder, drag-reorder, layout, share link, guest RSVP,
                               # tracker, PNG, print/PDF and video export (needs Chrome and the network)
SHOTS=/some/folder node tests/browser.e2e.mjs   # also keep screenshots and the PDF
node tools/shots.mjs           # portfolio screenshots from the live site
```

To add an occasion, add an entry to `OCCASIONS` (wording overrides, Tamil, blessing lines, schedule preset) and its form labels to `OCC_UI` in the builder.
