# Making a release

Only the desktop app has releases. The site, the library in `lib/`, the designs
and the Cloudflare Worker need none: a push to `master` that changes one of them
tests and deploys them all by itself, in about a minute
([its runs](https://github.com/vbarbarosh/navplace/actions/workflows/deploy-www.yml)).

![A push to master puts the site, the library, the designs and the Cloudflare Worker online by itself, tested and deployed in about a minute, with nothing else to do; bin/release minor, run by you, makes a release of the desktop app, the only one with versions, on GitHub with its AppImage](../img/what-needs-a-release.svg)

One command on `master` makes a release, and GitHub builds the AppImage. First
take the newest `master`, at the root of the checkout:

```sh
git checkout master
git pull
```

Then, when everything under [Before](#before) holds for it:

```sh
src/desktop-electron/bin/release minor    # or patch, or major
```

![Left to right: every push to master puts the site online, and a change that users notice brings a line to the changelog; before a release the build is green and tried; bin/release minor makes a commit with the tag electron-v1.5.0 and puts 1.5.0 over the lines; GitHub tests, builds the AppImage and makes the release; then Download gives v1.5.0 and the app says that it is out](../img/release.svg)

On this page 1.5.0 is the new version, 1.4.5 the one before.

## Before

1. **Nothing on `master` is half done.** A release takes all of it:
   `git log --oneline electron-v1.4.5..` lists what it brings. What is not ready
   waits in a branch.
2. **Its build is green.** The newest run of
   [Electron AppImage](https://github.com/vbarbarosh/navplace/actions/workflows/appimage-electron.yml?query=branch%3Amaster)
   is of the last commit, and it passed. The same tests and the same build make
   the release.
3. **You tried that build.** The run's page keeps its AppImage for 30 days, for
   whoever is signed in to GitHub. [Started](desktop-app.md#the-appimage), it
   takes the place of the NavPlace that runs, and its title says `+master`.
4. **The changelog is true and complete.** Each line under `## Unreleased` in
   [CHANGELOG.md](../CHANGELOG.md) is so in that build, and every change that the
   app's users notice has one, in their words. A line comes with its change, in
   the same commit; the version's heading is never written by hand.

## The number

Of all the lines under `## Unreleased`, the one highest in this table decides:

| The line says that | Run with | 1.4.5 becomes |
|---|---|---|
| something people use is gone, or they have to change their links file | `major` | 2.0.0 |
| something is new or works another way: a design, a setting, a key | `minor` | 1.5.0 |
| something is fixed | `patch` | 1.4.6 |

## What the command does

It checks first, and stops with nothing changed when you are not on `master`, a
file is changed or new, or no line stands under `## Unreleased`. Whether GitHub
has newer commits it does not ask: that is what `git pull` is for. Then it:

1. puts the new version in the app's `package.json` and `package-lock.json`;
2. puts `## 1.5.0 · 2026/12/30` over the lines in the changelog;
3. commits that as `release: electron-v1.5.0` and tags it `electron-v1.5.0`;
4. pushes `master`, then the tag.

The tag starts
[Electron AppImage](https://github.com/vbarbarosh/navplace/actions/workflows/appimage-electron.yml)
once more. A minute or two after the push it ends in a release on GitHub with
`NavPlace-1.5.0.AppImage`.

## After

1. [releases/latest](https://github.com/vbarbarosh/navplace/releases/latest)
   shows the new version with its AppImage. From then on the home page's
   **Download for Linux** gives it, and **Check for updates** in the app's
   settings names it.
2. Download it and start it: its title says the version, your links are there,
   and the hotkey opens it.

## When something goes wrong

Whatever it is, a tag that is on GitHub is never moved or deleted: a version is
one commit for good.

### `! [rejected] master -> master`

Somebody pushed after your `git pull`, and the release is on your machine only.
A pull on top of it would leave their work out of the release: take it back,
then start again from the top.

```sh
git reset --hard electron-v1.5.0~1
git tag -d electron-v1.5.0
git pull
```

### The connection was lost during the push

The release is made, and not all of it was sent. Send the rest:

```sh
git push origin master electron-v1.5.0
```

### `error: tag electron-v1.5.0 already exists`

`git ls-remote origin electron-v1.5.0` asks GitHub for it. If it prints a line,
that version is out, and `git pull` brings it. If it prints nothing, a release
taken back left the tag on your machine: `git tag -d electron-v1.5.0`.

### `error: releasing was locked`

The file `MERGE_LOCK` at the root of your checkout holds the reason, printed
under the error. Git ignores the file; delete it when the reason is gone.

### The tag's run is red

Nobody got the new version: releases/latest is still the one before, though the
home page, put online by the same push, names the new number already.

- If a step failed by chance, a download for one, **Re-run failed jobs** on the
  run's page finishes the release.
- If the code is at fault, fix it on `master` and release again: with `patch`,
  unless something new has come in since. The number that failed is not used
  again; a line under `## Unreleased` says so: "1.5.0 was never built. Its
  changes come with this version."

### A version that is out is broken

Edit its release on GitHub and mark it as a pre-release: Download and the check
for updates go back to the version before. Then fix it on `master` and release
again.
