# NavPlace

> Navigation at your fingertips

NavPlace turns a plain-text list of links into a launcher you can summon, a
page you can share, and a widget you can embed — all from the same source.

NavPlace is more of a **starting point** than a **final destination**. Each time
you need to reach some place, you begin with every option on screen and narrow
them down a few letters at a time, then hit Enter once you reach it.

## The idea

Pick a design, paste your links, you're done.

You spend the day jumping between the same few dozen places: docs, dashboards,
repos, side projects. NavPlace makes that jump take a couple of keystrokes.

- **Primary goal:** navigate to the right place in a couple of keystrokes,
  dozens of times a day.
- **Secondary goal:** render the same source as a web page or an embedded
  widget, with no extra work.

## One source, three surfaces

Every collection is a small plain-text document. The same file drives all three
surfaces:

- **Electron app** — a global hotkey opens a window that hosts your chosen design full-window. Type a few letters, hit Enter, the link opens in your default browser. Built for speed.
- **Playground** — on navplace.com: edit a collection, see it in any design, then copy the embed code or open it in CodePen.
- **Embed widget** — a one-line `<script>` tag (`embed.js`) renders the same collection inside any web page.

## Desktop app

The desktop app is intentionally thin: it loads your chosen design full-window and feeds it your links. The only UI of its own is a settings window, behind a gear beside the design's theme switch: the links file in an editor, the design, the hotkey, start at login, zoom, always on top, hide on blur, and a check for updates. The `% design:` line in `~/.navplace/README.md` picks which design to host; it is read at startup and again at every summon.

Any NavPlace design works in the desktop app, but it feels best with **list- or table-style designs** — a search box at the top and a dense list/table of links below give the snappiest type-and-go experience. Showcase- or grid-style designs render fine but are oriented toward presentation, not navigation.

### Instant launch

The app is designed to open instantly. It doesn't cold-start on every keypress; it stays resident and just *shows itself* when you ask.

How it works:

1. Running the AppImage once with `--configure-gnome` binds **Ctrl+Shift+Alt+N** to a copy of `src/desktop-electron/launcher.js` via `dconf`, installs `navplace.desktop` for the system, and writes a login entry that starts the app hidden.
2. `launcher.js` is a tiny Node script (no Electron boot) that tries to connect to a Unix socket at `~/.config/navplace/navplace.sock`.
3. If the socket is alive, the running Electron instance receives the ping and immediately shows, focuses, and clears its input.
4. If the socket isn't there, `gtk-launch navplace` starts Electron once; every summon after that is just a socket ping, not a process start.
5. When the window loses focus it hides itself (`win.on('blur', …)`, a setting, on by default) rather than closing — so the next summon is just as fast. Closing the window hides it too; Ctrl+Q quits the app.

Single-instance is enforced via `electron.app.requestSingleInstanceLock()`; a second start re-shows the existing window instead of spawning another.

Every summon reloads the links, and the reload never runs in front of the window: it opens on what it already has and redraws when the new links arrive. See [The window never waits](instant-launch.md).

## The source format

A small plain-text DSL — no JSON, no YAML, no UI required to author one:

```
% design: showcase
% title: Vladimir Barbarosh

# GitHub
node-helpers            https://vbarbarosh.github.io/node-helpers
vue-modal     #frontend  https://vbarbarosh.github.io/vue-modal

# LinkedIn
LinkedIn                https://www.linkedin.com/in/vbarbarosh/
```

Syntax:

- `label  url` — one link per line. Label is optional; if omitted the domain is used, plus the path when it is not `/`.
- `# Section` — group links under a heading. Multiple sections can be combined with `|` (`# Work | Side projects`).
- `% key: value` — directives, usually at the top of the file: `design`, `title`, `email`, `ns`, …
- `#tag` and `#key=value` — inline on a link line, attach tags or per-item metadata.
- `@image-name` — inline reference to a local image (`~/.navplace/<image-name>`), or to a picture the file names with `% picture <image-name>: <url>`, used by designs that show artwork next to links.

The same parser (`lib/parse.js`) is used by Electron, the Playground, and the embed widget — behavior stays identical across surfaces. It also transliterates Cyrillic to Latin so typing `git` finds an item labeled `Гитхаб`.

The Electron app reads its source from **`~/.navplace/README.md`**.

## Filtering

Type a few letters, hit Enter — the top match opens. The search is a case-insensitive substring match across each item's label, tags, and URL. That's the whole interaction for almost everything you'll do day to day.

### Open multiple links at once

Separate what you type with spaces. Each space-separated expression picks one link (its top match); Enter opens all of them. `gh mail cal` opens the top match for each of `gh`, `mail`, `cal` — three links from one line of typing. Useful for "open my whole morning" in a single keystroke.

### Advanced operators

For tighter filters inside one expression, the input language supports a few operators: `/` is AND between substrings, `^` anchors to the start, `$` to the end, `!` negates. Each part is tried on the label, on each tag and on the URL. So `^git/api` matches items that start with `git` *and* contain `api`. Most users never need these — typing a few characters and hitting Enter does the job.

## Designs

A **design** is a swappable visual theme applied to a collection. The same links can be rendered as a kid-friendly grid, a recipe wall, a developer showcase, a Chrome-new-tab clone, or a minimal launcher — by changing a single `% design:` line.

Designs that ship in this repo, grouped by intent:

- **Launchers** — `github`, `palette`, `classic`, `google-chrome`, `terminal`, `board`.
- **Showcases / portfolios** — `showcase`, `tiles`, `profile`, `cards`.
- **Themed pages** — `kids`, `recipes`, `games`, `newspaper`, `bookshelf`.

Each design is a folder under `designs/<name>/` with its own `index.html`; the parser hands it a list of items and the design decides how to draw them.

## In the wild

The author's personal site (`vbarbarosh.com`) is, in full, a single HTML page that embeds NavPlace:

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Vladimir Barbarosh</title>
    <style>.fix-f { position: fixed; inset: 0; }</style>
</head>
<body>
<div class="fix-f">
    <script src="https://navplace.com/lib/embed.js" data-links="
% design: showcase
% title: Vladimir Barbarosh
% email: hello@vbarbarosh.com

# GitHub
navplace                https://github.com/vbarbarosh/navplace/
node-helpers            https://vbarbarosh.github.io/node-helpers
vue-modal               https://vbarbarosh.github.io/vue-modal

# LinkedIn
LinkedIn                https://www.linkedin.com/in/vbarbarosh/
"></script>
</div>
</body>
</html>
```

No build step, no framework, no CMS — one `<script>` tag and a plain-text list of links is the whole site.

## FAQ

**What is NavPlace?**
A small tool that turns a plain-text list of links into a fast launcher, a web page, and an embeddable widget — all from one shared source. The DSL is intentionally minimal: `label  url` lines, `# Section` headings, and `% key: value` directives. Inline `#tag`, `#key=value`, and `@image` give you per-item metadata when you want it.

**How do designs work?**
A design is an HTML folder under `designs/<name>/` that consumes the parsed items and decides how to draw them. You switch designs by changing one line — `% design: <name>` — at the top of your source. A quick tour of what ships in the repo:

- `classic`, `github`, `google-chrome`, `palette` — minimal, search-first launchers with an input at the top and a list/grid of links below.
- `showcase` — a personal page: name header, email link, grid of items under the headings of the links file. (This is what `vbarbarosh.com` uses.)
- `tiles` — a personal page in calm tiles: letters and a colour for each link, its own icon when it has one, `#social` links beside the title.
- `profile` — a developer's profile: your picture and `#social` links at the side, `#pin` links as cards on top, the rest a list.
- `cards` — index cards with square corners, a colour for each section.
- `kids` — big bright stickers under a sky, for children's sites.
- `recipes` — a recipe box: a card with a picture for each link, tabs for the sections.
- `games` — a wall of games: a big picture for each, the first the biggest, a row of small ones for each section after it.
- `newspaper` — a front page: the title as the masthead, a column for each section.
- `bookshelf` — a book's spine for each link, a shelf for each section.
- `terminal` — a command line: a prompt, the links as a listing, a section as a folder.
- `board` — a departures board: a row for each link, its section as the gate.

**Can I embed NavPlace on my own site?**
Yes. One `<script src="…/embed.js" data-links="…">` tag in any HTML page. The script creates an iframe pointing at the chosen design and pipes the `data-links` text into it via `postMessage`. The iframe sizes itself to its container — the example above pins it to the viewport with `position: fixed; inset: 0`.

**Where is my data stored?**
It depends on the surface:

- **Desktop app** — a single file on your machine: `~/.navplace/README.md`. Edit it in any text editor, or in the app's settings window.
- **Embed widget** — fully self-contained; links live inline in `data-links` on the host page.
- **Playground** — the text you edit, kept in your browser.

There is no server and no account. To keep links in one place, put them in a file anywhere on the web and pull it into the desktop app with `% include: <url>`.

**Is there a global hotkey for the desktop app?**
On GNOME/Linux, **Ctrl+Shift+Alt+N** is wired up by running the AppImage once with `--configure-gnome`. It registers the keybinding via `dconf`, installs `navplace.desktop` and writes a login entry that starts the app hidden; the keys can be changed in the settings window. The hotkey runs a copy of `src/desktop-electron/launcher.js` — a tiny Node script that pings a Unix socket at `~/.config/navplace/navplace.sock`, so summoning the app is essentially instant after the first launch. Other desktop environments aren't wired up yet; the underlying mechanism (socket + hide-on-blur) is portable, the keybinding glue isn't.

**How do I open multiple links at once?**
Separate what you type with spaces. `gh mail cal` opens three links — the top match for each. (For tighter filters, NavPlace also supports `/`, `^`, `$`, and `!` inside a single expression, but most users never need them.)

**Is it open source?**
Yes — MIT licensed, on GitHub.

## How it's built

- **`lib/parse.js`** — the shared parser; the single source of truth for what a NavPlace document means.
- **`lib/filter1_from_spec.js`** — the filter compiler (`^`, `$`, `!`, `/`).
- **`lib/items_search.js`** — what the typed text finds among the links: each word an expression, each `/`-part tried on the label, the tags and the URL.
- **`lib/index_from_arrow.js`** — where an arrow key goes: the nearest link on its side, by the places of the links on the page.
- **`lib/navplace.js`** — runtime that wires the input box to the filter, manages selection, and dispatches `navigate`.
- **`lib/embed.js`** — third-party embed; loads the chosen design in an iframe and forwards `data-links` via `postMessage`.
- **`src/desktop-electron/`** — `main.js` (window, socket server, single-instance lock, favicon cache, `private://`, `app://` and `navplace://` protocol handlers), `launcher.js` (the fast Unix-socket ping), `renderer.js` (preload bridge), `settings/` (the settings window).
- **`src/cloudflare/`** — the Worker on navplace.com: the site's files and `/icon/`; anything else is a 404.
- **`designs/`** — each design is an HTML folder that consumes the parsed items.

## Status & contributing

NavPlace is open source. Issues and pull requests are welcome at https://github.com/vbarbarosh/navplace.
