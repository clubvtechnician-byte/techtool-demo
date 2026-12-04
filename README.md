# techtool

techtool is a static internal web app for a gaming club's tech team. It shows a
shared task board with overdue escalation, daily and monthly shift rosters,
leave requests with approval, maintenance tracking, reports with photos, and a
set of tech tool shortcuts. It is plain HTML, CSS and JavaScript ES modules,
with no build step and no npm dependencies.

## Run it locally

```
python -m http.server 5173 --bind 127.0.0.1
```

Then open http://127.0.0.1:5173.

The preview is local-only on purpose: the working folder holds private files
(see "Private material" below), so never serve the working folder to the
network. To try the demo on a phone, serve an export instead (next section).

## View on a phone (same Wi-Fi)

1. Export the app to a separate folder, next to the working folder. The export
   holds the files committed in git, minus the private material that
   `.gitattributes` marks `export-ignore`. Uncommitted changes are not
   included, so commit first.

   Git Bash, macOS or Linux:

   ```
   mkdir -p ../techtool-export
   git archive HEAD | tar -x -C ../techtool-export
   ```

   PowerShell:

   ```
   git archive -o ..\techtool-export.zip HEAD
   Expand-Archive ..\techtool-export.zip -DestinationPath ..\techtool-export -Force
   ```

2. Serve the export on all network interfaces:

   ```
   python -m http.server 5173 --directory ../techtool-export
   ```

   If Windows asks whether Python may use the network, allow private networks
   only.

3. Find the PC's address on the Wi-Fi (`ipconfig` on Windows, the "IPv4
   Address" line), then open `http://<PC-LAN-IP>:5173` on the phone.

4. Stop the server with Ctrl+C when you are done, and delete the export folder
   (and the zip) if you no longer need them.

Never run this server from the working folder itself: it holds the private
material too, and anyone on the same Wi-Fi could download it.

## Public demo (GitHub Pages)

The demo is public at https://clubvtechnician-byte.github.io/techtool-demo/. It
is served from a separate public repo, `clubvtechnician-byte/techtool-demo`,
that holds only the export (the same files as `git archive`). This repo stays
private.

To update the demo, commit, then run:

```
node tools/publish-demo.mjs
```

The script refuses to run with uncommitted changes, runs the tests (the leak
guard among them), exports the last commit and pushes it to the demo repo.
GitHub Pages picks it up within a few minutes.

The demo shares its origin, `clubvtechnician-byte.github.io`, with rtp-web, so
both share the browser's storage there. techtool only touches its own
localStorage keys (`techtool.demo.v1`, `techtool.floor.seen`, `techtool.theme`)
and IndexedDB database (`techtool-demo`). It must never clear storage wholesale,
register a service worker, use CacheStorage or set cookies;
`test/shared-origin.test.js` checks this.

## Demo accounts

| User  | Role    | Password |
| ----- | ------- | -------- |
| an    | Admin   | demo     |
| binh  | Manager | demo     |
| cuong | Member  | demo     |

## Tests

```
npm test
```

Needs Node 25. There are no dependencies to install.

## Data

The demo keeps its data in the browser (localStorage and IndexedDB). "Reset
demo data" is on the Account page. The app and its test fixtures use fake
names only.

## Private material

GitHub is the main copy of everything in this project, including working
material with real data. The repository is private and must stay private.
The real data lives in:

- `docs/superpowers/`: the design spec and the implementation plan.
- `.superpowers/brainstorm/`: the design mockups.
- `test/fixtures/private/`: the real roster workbooks and the real-to-fake name
  map that `tools/make-roster-fixture.mjs` uses.

`.gitattributes` keeps all of it out of `git archive` exports, and
`test/leak-guard.test.js` fails if any of it, or any real roster name, would be
exported. Making this repo public would publish it all; the public demo goes to
its own repo instead (see "Public demo").

## Third-party

- SheetJS Community Edition 0.20.3 (Apache-2.0), in `vendor/`.
- Chakra Petch and Be Vietnam Pro (SIL OFL 1.1), in `fonts/`.

## Project layout

- `js/core/`: pure logic (dates, shifts, tasks, requests, roster parsing), no DOM.
- `js/data/`: the async Store; the demo version uses localStorage and IndexedDB.
- `js/ui/`: render functions and controllers for each view.
- `test/`: `node --test` suites and fake-name fixtures.
- `tools/`: scripts that build the roster test fixtures and publish the demo.
