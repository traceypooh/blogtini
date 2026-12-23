# blogtini

Anyone who posts to socials should be able to keep the highlights of their life as markdown, in a free git repo,
that lives forever.  Each post is a plain text file; one shared theme JS "paints" it in the browser.
No JS, no network, 1000 years from now?  It's still a readable text file.

**No build step is required.  An optional build step makes it better.**

- Live: https://blogtini.com (also https://traceypooh.github.io/blogtini/)
- Slides / talk: https://tracey.archive.org/dweb-2022 (at https://dwebcamp.org)
- Releases: https://github.com/traceypooh/blogtini/releases
- **Contributing** -- themes, ideas, & working w/ an AI agent: [CONTRIBUTING.md](CONTRIBUTING.md)
- License: code MIT, blogtini's own theme designs CC BY 4.0 -- [LICENSE](LICENSE); everyone else's: [CREDITS.md](CREDITS.md).
  Using blogtini?  A link back is appreciated -- the themes' "Powered by blogtini.com" footer does it.


## Setup
A post is a directory w/ an `index.html` that's really front matter + markdown, eg: `2022-01-i-baked-a-pie/index.html`:
```markdown
---
title: I baked a pie
date: 2022-01-15
tags:
  - baking
featured: pie.jpg
comment: <script src="../theme.js" type="module" charset="utf-8"></script>
---
It was *delicious*.
```
- The browser runs the `<script>` inside the front matter (YAML just sees a string) -- so you get the nice url
  `https://example.com/2022-01-i-baked-a-pie/`, rendered.
- `type: page` makes it a page (about, contact, ...): in the nav menu, not the timeline.  Otherwise it's a post.
- `draft: true` (2026-11-09): the post shows at its own url, but nowhere else -- not the homepage, prior/next, tags,
  search, nor the build's `index.xml` (feed & sitemap).  Remove it to publish.
- `author:` (2026-11-11): a name, or a list (`author: [Ann, Bo]` -- shown in that order: "Ann & Bo").
  `authors:` works too.  W/o one, the post is by `config.yml`'s `author:`.  Shown by the post's date,
  & in the feed (`<dc:creator>`).
- Optional: `description:` (a one-liner for feeds), `featuredcaption:`.  Images go in `img/`.  A picture on its own line shows full width -- or
  `![pie](../img/pie.jpg#half)` (also `#two-thirds`, `#third`, `#quarter`) for smaller.  `#icon`: sized like text, inline
  (eg: `made w/ ![blogtini](../img/icon.svg#icon)`) -- or `#2em` (etc.) for a height.
- Your top-level `theme.js` loads blogtini: `import 'https://blogtini.com/index.js'` (latest),
  or pin a version (see [Versions](#versions)).
- Your top-level `config.yml`: `title`, `user` & `repo` (eg: for comments), `theme`, `menu`, `sidebar`, ...
  (see [this repo's](config.yml); maps like `sidebar:` merge w/ the defaults).
  A contact page (`/?contact`) uses `contact: email_service:` (eg: https://formspree.io).
- Host it free w/ GitHub (or GitLab) Pages, eg: https://traceypooh.github.io/blogtini/ --
  optionally w/ your own domain (~$20 USD/year), like https://blogtini.com.

**Fail open:** if the JS never loads, a page still shows its text after ~3s, instead of staying blank.

**Your own scripts:** a page can add its own `<script>`s (eg: a photo gallery) -- but they run while the page
is still raw markdown, before blogtini draws it.  So wait for blogtini -- in a `type="module"` script:
```js
// once the page is drawn -- even if it already was.  (A theme pick reloads the page: so again, in it)
await new Promise((resolve) => (document.documentElement.hasAttribute('data-blogtini-rendered')
  ? resolve()
  : document.addEventListener('data-blogtini-rendered', resolve, { once: true })))
// your stuff
```
- `<html data-blogtini-rendered>` says it's drawn; a `data-blogtini-rendered` event on `document` says when.
- (A classic script can't `await` -- use `new Promise(...).then(main)` instead.)
- To find your elements in any theme -- including inside shadow DOM (eg: future imperfect): `query_all(selector)`,
  from the event's `evt.detail`, or `import { query_all } from` the same blogtini `index.js` url your `theme.js` does.


## How a site finds its posts
A static host won't list its files, so the browser builds a post list (cached daily) from the first of
(code: `js/posts.js`):
1. `index.xml` -- from the [build](#build-optional): feed + sitemap + search index, in one request
2. `index.txt` -- a plain list, one post per line, eg: `find . -name index.html > index.txt` (or hand-edit it)
3. `sitemap.xml`
4. a crawl: your homepage's links (& your `config.yml` menu's) to your own site -- each file w/ front matter is a
   post or page -- then *their* links.  Through pages (eg: docs/ => docs/setup/), 2 levels deep
   (`discover_depth:` in `config.yml`; `0` for none) -- a post's links, as far as they go.
   So w/o any list: link your newest post from your homepage, & end each post w/ a link to the one before it,
   eg: `Before this: [My first post](../2026-01-first-post/)` -- & every post is found.  (Search engines w/o
   the build follow those links too.)  (2026-11-28)
5. else: just the pages you've opened -- the cache grows as you browse.  Search, recent posts, tags & prev/next
   still work, w/ what that visitor's seen -- so a one-post try-out shows every feature.  (Crawlers start fresh on
   every page, so they need the build or an `index.txt`.)

A hand-made `index.xml` works too: each `<item>` needs `<title>`, `<link>`, `<pubDate>`, and the markdown body
in `<content:encoded>` (for summaries & search) -- see the build's output for the full shape.
The page you're on always renders from its own file, so edits show right away.


## Build (optional)
[bin/build.js](bin/build.js) runs on [deno](https://deno.com) *or* `node` 18.19+
(even the [iOS Code App](https://apps.apple.com/us/app/code-app/id1512938504)'s ▶ button).

It makes your site better for everything that doesn't run JS: link previews, crawlers, RSS readers, people w/o JS.
It writes:
- `index.xml` -- RSS feed & sitemap of every post & page (w/ summaries, images, full text).
  Also the client's post list & search index.
- with `--seo`: a tiny head line atop each post (title, image, and the fail-open style), and `robots.txt`

Our GitHub Action runs it on each push -- with `--seo`, for the live site.  Locally, the default (`index.xml`) is
usually all you want: no head lines to `git checkout` (revert) afterwards.  Rerunning it changes nothing.
From the top of your site repo:
```sh
deno run --reload=https://blogtini.com --allow-read=. --allow-write=index.xml --allow-env=GITHUB_REPOSITORY \
  --allow-import=blogtini.com:443,esm.archive.org:443  https://blogtini.com/bin/build.js
```
or w/ node (18.19+ / 20.6+) -- [bin/node.js](bin/node.js) loads the same `build.js` over https (2026-11-07):
```sh
curl -s https://blogtini.com/bin/node.js | node --input-type=module -    # add --seo at the end for head lines
```
or, w/ a blogtini checkout next to your site repo:
```sh
../blogtini/bin/build            # deno
node ../blogtini/bin/build.js    # node
```
(In this repo itself: `./bin/build` or `node bin/build.js`.)  See [DENODE.md](DENODE.md) for running on Node.

- `deno task vendor`: self-host JS deps in `vendor/` so a site dir is complete & works offline
- `deno task vendor --inject`: adds import maps to html files


## Themes
16 themes ship w/ blogtini: future imperfect (default), editorial, massively, phantom, striped, forty, strata,
helios, strongly typed, hyperspace, librarian, terminal, dossier, cosmos, runes & rambles, grid -- many ported from
[HTML5 UP](https://html5up.net), terminal from [panr's Hugo theme](https://github.com/panr/hugo-theme-terminal);
librarian (a card catalog, on Tufte CSS), dossier (classified case files), cosmos (a vector arcade game, in space)
& runes & rambles (an old-school dungeon module) are our own.
Pick one in `config.yml` (`theme: editorial`), or try them live w/ the theme picker: a viewer's pick
(and light/dark choice) sticks for 24hr, just for them.  How themes plug in, & adding your own: [THEMES.md](THEMES.md).
- step thru them all: [blogtini.com/preview/](https://blogtini.com/preview/) -- a ← → bar over the site, in an
  iframe you can click around in.  (Its frame's name sets the theme, so nothing's saved.)  To preview *your* site
  in every theme, add a `preview/index.html`:
  ```html
  <!doctype html>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>theme previews</title>
  <script type="module" src="https://blogtini.com/js/preview.js"></script>
  ```
  It lists the themes of the blogtini your site runs (eg: a pinned version's).
- a post can pick its own theme: `theme: librarian` in its front matter (a viewer's pick still wins)
- a link can switch a viewer's theme, like the picker does: `[Try it](#theme=librarian)` in markdown,
  or share https://blogtini.com/#theme=librarian


## Comments
- Each new comment arrives as a pull request ([staticmin](https://github.com/traceypooh/staticmin), our tiny
  Staticman on Netlify) adding it to `comments.json` at the top of your repo -- merge it to publish it.
  No build step needed.
- `comments.json` is easy to read & hand-edit: each comment is a few lines, `path` (the post) first;
  delete those lines to remove a comment.
- No emails are stored -- not even as an md5.  Each commenter gets a private, site-specific `identity`.
  Their Gravatar (if any) comes in the same pull request, into `avatars/` -- so readers never
  call gravatar.com.  No Gravatar: an "identicon" (GitHub-style), drawn in the page.
- Replies nest under their parent, oldest first.

The format has 972 "slot" marker lines (`#0`..`#z`, `#a0`..`#zz`), never edited,
w/ each comment pretty-printed and *always* ending `},`
-- inserted right after a random marker.
So two pending pull requests only conflict if they pick the same slot (~1 in 972),
and GitHub's web "Merge" button just works.

Older comments (one file each, in `comments/<post>/`): convert once w/ staticmin's
[bin/convert-comments.js](https://github.com/traceypooh/staticmin/blob/master/bin/convert-comments.js).


## Versions
Use the latest (`https://blogtini.com/index.js`), or pin a release -- served from any git tag by the
Internet Archive's esm.sh mirror:
```js
import 'https://esm.archive.org/gh/traceypooh/blogtini@2.1.0/index.js?bundle=false'
```
The default theme comes from that same version, so `theme:` in `config.yml` is optional.
Always use `?bundle=false`: otherwise the theme gets its own bundled copy of `index.js`, and the two don't share
settings.  (A brand new tag can take a little while to show up on the mirror.)
Privacy: a pinned site's readers make no requests to blogtini.com (GitHub Pages) -- just to the mirror.
(A site hosted on GitHub Pages sends them to GitHub anyway, of course.)  (2026-11-07)


## Local development
For VS Code, w/ no server & no settings: open your `index.html`, then its 🌐 button (top right) → `Open in Integrated Browser`.

**OR**
Any static file webserver will do:
```sh
( sleep 3; open http://localhost:8000 ) &
python3 -m http.server
```

Or Safari, w/ no server: Develop menu → check `Disable Cross-Origin Restrictions`, open your `index.html` as a
`file:` url (uncheck it when done).

Run the [build](#build-optional) first if your post list looks wrong (it reads `index.xml`).
To rebuild the browser's post cache (eg: after adding or deleting a post), click the bottom ↻ button
(`localhost` & `file:` only), or add `?recache=1` to the url.

Fun: with the iOS Code App, you can open `bin/build.js` and hit its ▶ button to re/make `index.xml` anytime if you like to dev on your iPhone or iPad ;)


## Releases
Release notes live in the annotated git tags (1.0.6+), so you can read them from any clone:
```sh
bin/releases       # every release & its notes, newest first
git show 2.1.0     # one release's notes, atop its commits
```
Make a release in one shot (`;` as the comment char, so `#` markdown headers in the notes survive;
`-F notes.md` instead of the editor works too).  Drop the `gh` lines if you don't have it -- then use
the [Draft a new release] button on the releases page:
```sh
V=2.1.0 &&\
  which gh &&\
  git -c core.commentChar=';' tag -a ${V?} &&\
  git push --follow-tags &&\
  gh release create ${V?}  --verify-tag --title ${V?} --notes-from-tag
```


## Ideas / later
(Design notes for several of these: [TODO.md](TODO.md)).
- find posts w/o any list: the GitHub (or GitLab) tree API, or crawl the homepage's local links
- the build bakes a plain list of every post into the homepage, for no-JS readers
- import your socials: turn a Mastodon / Bluesky / Instagram / X export into posts
- combo sites: interleave your & your friends' blogtini (or Mastodon) feeds on one page
- port forward from [hugo-future-imperfect-slim](https://github.com/traceypooh/hugo-future-imperfect-slim):
  a homepage banner, & more -- see [future-imperfect.md](future-imperfect.md)
- (The build skips dirs named `test`, `research`, `theme`, `js`, `img`, `avatars`, `preview`,
  `node_modules`, `.*`, `_*` -- so a real post can't use those names.)
- `config.yml` `scheme: light | dark | auto` for the site's light/dark
- staticmin: check `allowedOrigins` (not enforced yet -- PR review is the gate); move netlify to Node 22
- preview *your own* site in each theme, from blogtini.com: `preview/?site=https://you.example/` -- the
  frame's name works across sites (your site's blogtini reads it); needs `postMessage()` to blogtini.com, &
  new frames (not reloads) to switch.  Plus a themes page w/ a big "Live preview themes" button
- wishlist: browsers & crawlers that render front matter + markdown natively, w/ a `theme:` module to "paint" it
- Fail-open tests & findings: [research/fail-open/](research/fail-open/README.md).

To do / fixmes: `git grep xxxx` (highest priority), `xxx` (lower).
