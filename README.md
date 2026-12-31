# SignApp - web editor and uploader for Huidu C10 LED signs

A local web app that runs on a Windows PC and opens from a phone on the same
network. It replaces the editing and sending flow of HDPlayer for a Huidu C10
LED sign controller (192x96 by default, configurable in settings): scenes,
Hebrew and English text, pictures, and date/weekday/hour schedules.

> Hebrew version: `הוראות.md`

## What it does

SignApp edits a sign project in the browser and uploads it directly over the
cable to the controller, without opening HDPlayer. It can also read the
controller's screen size, firmware version and clock, and sync the clock to
the PC's local time.

The wire protocol in `server/sign/` is based on Wireshark captures of HDPlayer
talking to a C10 controller (firmware 5.3.31.0) and is documented in
`PROTOCOL.md`. Direct upload has been tested against the built-in simulator
(`server/sign/simulator.js`) and the captured traffic, and has not yet been
run against a physical sign. Hardware setting writes
(`SetSetting` / `BoxHwConfig`) and firmware updates are blocked in code and
checked by tests.

Exporting a `.boo` file for HDPlayer stays available as a fallback, for
example when updating a sign through a USB stick.

Text scenes are drawn in the browser at the sign's exact pixel resolution
using bundled Hebrew and Latin fonts, so Hebrew runs right-to-left without
typing lines backwards. Unedited scenes imported from HDPlayer keep their
original XML until their content changes.

## Running it

Needs Node.js (LTS, from <https://nodejs.org/>). No Python, no database, no
API keys.

Put `SignApp` next to your `HDPlayer` folder (or point to HDPlayer later in
settings) and run `START.bat`. The first run installs dependencies and builds
the interface, then prints:

```
  On this computer :  http://localhost:47046
  On your phone    :  http://192.168.x.x:47046
```

Open the second address on a phone connected to the same local network.

### On an offline PC cabled to the sign

If the computer connected to the sign has no internet access:

1. Run `START.bat` once on a computer with internet so `node_modules` and
   `dist` are created. Fonts ship inside the bundle, so nothing is loaded from
   the web at runtime.
2. Copy the whole folder (`node_modules`, `dist` and `data` included) to the
   offline PC.
3. Install Node.js there from the offline `.msi` installer.
4. Run `START.bat`. With `node_modules` and `dist` already present, it starts
   the server immediately.

To start SignApp automatically at Windows logon, run
`autostart\install-autostart-signapp.bat` (and `uninstall-autostart-signapp.bat`
to remove it).

## Importing an existing HDPlayer project

Open Import and pick a `.boo` file from HDPlayer's `work` folder (or upload
one from disk). Every scene comes in with its name, duration, date range,
weekdays and hours.

- Text scenes - words, colours, sizes and alignment are read out of HDPlayer's
  RVF text blob. When HDPlayer already saved a rendered picture for the scene,
  it goes out in HDPlayer's design until you edit it. Scenes saved without a
  picture yet go out as drawn here on a direct send, and in HDPlayer's design
  through HDPlayer. A yellow note on each scene tells you which case applies.
- Pictures - keep pointing at their file path.
- Other items (such as clocks) - kept whole as an "HDPlayer item". You can
  rename them, adjust their timing, or turn them off.

Before an import replaces the active project, a copy is saved in
`data\backups`. HDPlayer's own `.boo` file is never modified.

## Editing

The side list shows the scene loop in order, with each scene's current state
(showing now, off, or past its date).

Text scenes hold one or more lines, each with its own colour, size, weight and
alignment. A line can take an optional second value, usually a time, drawn on
the opposite edge. "Shrink to fit" scales all lines together when text would
otherwise clip.

Picture scenes accept PNG, JPG, GIF and BMP uploads (including from a phone).
An imported picture that has not been edited goes to the sign using HDPlayer's
converted copy from `outputpath\Image`, so an imported animated GIF stays
animated. A newly uploaded GIF goes out as its first frame when sent directly,
or stays animated when published through HDPlayer.

Timing controls set seconds per round plus optional date range, weekdays and
hours. These write HDPlayer's own scene attributes so the controller applies
them on its own. "On the sign" previews the active loop at real speed.

Every edit autosaves to `data\project.json`. Nothing reaches the sign until
you send. With the app open on a computer and a phone, each one picks up what
the other saved within about five seconds. If both changed the project before
that, the page asks which copy to keep.

## Sending

### Direct upload to the controller

Close HDPlayer first so it does not hold the UDP discovery port or a live TCP
session with the controller.

The footer shows whether a controller answered. The first time on a new
computer, the three buttons unlock in order:

1. Check the sign - read-only: fetches screen dimensions, firmware version and
   current clock.
2. Set the clock - sets the controller's clock to this computer's local time,
   keeping the controller's time zone and summer-time flag.
3. Send to sign - renders any browser-drawn scenes, uploads only the files the
   controller does not already hold, and switches to the new program.

Before uploading, the dialog warns about unreadable images (which block the
send), GIFs that will go out as a single frame, unedited imported scenes that
will use the browser rendering, expired scenes, and scenes with date, weekday
or hour limits.

### Through HDPlayer (fallback)

Send to HDPlayer writes a `.boo` file (default name `SignApp.boo`) into
HDPlayer's `work` folder, backing up any existing file with that name first.
Rendered text PNGs are kept in `data\renders`; keep that folder while HDPlayer
uses the exported `.boo`.

## Files

| Path | Contents |
|---|---|
| `data\project.json` | active project |
| `data\settings.json` | HDPlayer path, last export name, and cached controller state |
| `data\media` | uploaded pictures |
| `data\renders` | rendered text PNGs for HDPlayer exports |
| `data\backups` | project and `.boo` backups, and damaged files found at startup |
| `data\out` | fallback export folder when HDPlayer is not found |

## Endpoints

In production Express serves both the built UI and `/api` from one origin; in
development Vite proxies `/api` to it. Non-LAN hosts and cross-origin requests
are rejected with 403 (`server/own-pages.js`).

| Route | Purpose |
|---|---|
| `GET /api/project` | the project and its revision (`rev`) |
| `GET /api/project/rev` | the revision alone |
| `PUT /api/project` | save `{project, rev}`; 409 if the saved project is newer than `rev` |
| `GET`/`POST /api/settings` | HDPlayer folder and default file name |
| `GET /api/hdplayer` | detected HDPlayer folder and its `.boo` files |
| `POST /api/import` | parse a `.boo` from `{file}` or `{xml}` without saving |
| `POST /api/media` | store an uploaded image (`{name, data}`) |
| `GET /api/media/:name` | serve an uploaded image |
| `GET /api/file?path=` | serve an imported image path referenced by the active project |
| `POST /api/publish` | save `{project, rev}` and write it as a `.boo` for HDPlayer |
| `GET /api/sign/status` | check controller reachability and cached state |
| `POST /api/sign/check` | read controller info (read-only) |
| `POST /api/sign/clock` | set controller clock to local PC time |
| `POST /api/sign/plan` | inspect which scenes need browser rendering vs HDPlayer XML |
| `POST /api/sign/send` | save `{project, rev}` and start a program upload job |
| `GET /api/sign/job/:id` | poll upload progress and result |

## Tests and fake controller

`npm test` tests UDP framing, `.boo` round-tripping, RVF Hebrew decoding,
program generation, input validation, saving from two devices, damaged data
files, an end-to-end session against the fake controller, and the guard that
blocks hardware settings and firmware writes.

To try the UI without a physical sign, start the fake controller in one
terminal:

```
npm run fake-sign
```

and the app in another:

```
set SIGN_HOST=127.0.0.1
set SIGN_PORT=9600
npm start
```

`RECORD.bat` runs the fake controller on port 9527 and logs every TCP/UDP
message and uploaded file to `recordings\` so HDPlayer traffic can be
inspected without touching real hardware.

## Troubleshooting

"HDPlayer was not found"
SignApp checks beside its own folder, then `D:\Program Files\HDPlayer`,
`C:\Program Files\HDPlayer`, `C:\Program Files (x86)\HDPlayer`, and
`%LOCALAPPDATA%\HDPlayer\HDPlayer`. For another path, set it in Settings or
via `HDPLAYER_DIR`.

A text scene imported oddly
Run `npm run check -- "C:\Program Files\HDPlayer\work\project.boo"` to inspect
what the RVF reader extracted from every scene.

"The sign was not found"
Check power and cable, and close HDPlayer. On a direct Ethernet cable with no
DHCP server, set the PC adapter to automatic IP so Windows assigns a
`169.254.x.x` address. SignApp searches by UDP broadcast and then tries
`169.254.255.254` directly over TCP.

Port in use
`set PORT=51050 && node server/index.js`

UI changes do not appear
Run `BUILD.bat`. `START.bat` only builds when `dist\` is missing.
