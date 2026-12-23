# blogtini -- notes for contributors & their AI agents

Markdown blogs & websites, rendered in the browser.  Each post is a plain text file (front matter + markdown);
one shared theme JS "paints" it.  **No build step is required; an optional build step makes it better.**

## Read first
- [CONTRIBUTING.md](CONTRIBUTING.md) -- ways to help (eg: port a theme), & what a theme pull request includes
- [README.md](README.md) -- what it is, setup, how a site finds its posts, the build, comments, versions, releases
- [THEMES.md](THEMES.md) -- how a theme plugs in (the `bt-*` elements, `reveal()`, ids blogtini looks for),
  adding a theme, & each theme's TODO / FIXMEs
- skim [TODO.md](TODO.md) -- design notes for ideas not built yet
- as needed: [DENODE.md](DENODE.md) (one build script for Deno *and* Node),
  [research/fail-open/README.md](research/fail-open/README.md) (no-JS / slow-JS findings)
- [design.md](design.md) is the early (2022) sketch of the web component idea -- the gist, not today's api.
  THEMES.md has the real contract.

## Map
- `index.js` -- the core: config, writes `<bt-body>`, loads the theme (posts come from `js/posts.js`).
  Its exports are the theme api (`cfg`, `state`, `url2post`, `all_posts`, `reveal`, `THEMES`, ...)
- `js/posts.js` -- finds & loads the posts (index.xml, index.txt, sitemap.xml, a crawl) & the cache.
  It & index.js import each other: fine, as posts.js only defines functions -- keep its top level free of index.js values
- `js/` -- also: search (lunr), text helpers (pure: Deno unit-tested), a tiny DOM for Deno
- `test/` -- tests (`deno task test`, `deno task test:themes`, `deno task test:cls`), on a tiny site: `test/fixtures/site/`.
  `research/` -- R&D experiments & findings (not tests)
- `theme/<name>/index.js` (+ `index.css`) -- 16+ themes.  `future-imperfect` (default) & `grid`: lit, shadow DOM.
  The rest: plain custom elements, light DOM, sharing `theme/html5up/shared.js`, fonts & Font Awesome
- `bin/build.js` -- the optional build: writes `index.xml` (feed + sitemap + search index); `--seo` adds post head lines.
  `bin/build` is the GitHub Action's entry point (other sites' workflows call it -- keep it working)
- `YYYY-MM-slug/index.html` -- posts (this repo is also blogtini.com).  `about/` etc: pages (`type: page`)
- `homepage.css` -- just blogtini.com's homepage pills.  Linked from `index.html`'s body, so it goes in every theme:
  select by the homepage's own `./` links only (see its comments).  Not a place for theme css
- `comments.json` -- comments; arrive as PRs from staticmin.  Keep its format exactly (see README "Comments")
- `index.xml` -- build output; regenerate it (`./bin/build`), don't hand-edit

## House rules
- **No third-party CDNs** (Google Fonts, jsDelivr, unpkg, cdnjs, gravatar.com, ...): they leak readers' IPs.
  Self-host (fonts, images), or import from `https://esm.archive.org/` (the Internet Archive's esm.sh mirror).
  Every runtime import host must also allow crawlers in its `robots.txt` -- a blocked import blanks the page for Google.
- **No required build.**  Raw markdown files + the `<script>` line must keep working, w/o `index.xml`.
- **Fail open.**  If the JS never loads, a page still shows its text.  Don't add `display:none`-forever styles.
- **Browser-native**: ES modules, no bundler, no TypeScript, no `npm install` (libraries are pinned esm.archive.org urls).
- No symlinks in what ships (GitHub Pages, the esm mirror & Windows checkouts may not follow them).
- Shadow or light DOM: light for an imported theme's page layout, lit + shadow DOM for reusable widgets
  (see THEMES.md "Shadow DOM or light DOM?").
- New theme?  Add it to `THEMES` in `index.js`, a section in THEMES.md, & keep HTML5 UP `main.css` files as is
  (only their `@import` lines change).
- Change behavior => update README.md / THEMES.md in the same change.  Date new notes, eg: `(2026-10-28)`.

## Code style
Match the surrounding code: 2-space indent, no semicolons, `snake_case` functions & vars, terse comments (`w/`, `--`).
To do / fixmes: `xxxx` (highest priority), `xxx` (lower).
Lint runs in CI (`.github/workflows/cicd.yml`: [dyno](https://github.com/internetarchive/dyno)'s `deno lint` + eslint).
Locally, `deno lint` catches most of it.

## Try it
```sh
./bin/build                 # or: node bin/build.js -- regenerates index.xml
python3 -m http.server      # then http://localhost:8000 -- add ?recache=1 after adding/removing posts
```
Try a theme w/o editing `config.yml`: http://localhost:8000/#theme=librarian

## Test
```sh
deno task test              # unit & build tests (test/*.test.js) -- seconds
deno task test:themes       # every theme, every kind of page, in headless Chrome -- & test/out/index.html screenshots
deno task test:cls          # every theme's layout shift (CLS), images arriving late -- & what moved
```
Theme work: run `deno task test:themes <name>` & look at its screenshots -- an agent can't see the page
otherwise.  `research/` is R&D (eg: fail-open findings), not tests.

Releases (annotated git tags, `bin/releases`) are made by the maintainer.
