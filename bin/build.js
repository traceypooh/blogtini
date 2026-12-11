#!/usr/bin/env -S deno run --no-lock --allow-read=. --allow-write=. --allow-env=GITHUB_REPOSITORY --allow-import=esm.archive.org:443
// blogtini -- (c) 2022-2026 Tracey Jaquith -- MIT license: https://blogtini.com/LICENSE
/*
  The (optional) blogtini build step.  Makes your site better for everything that doesn't run JS:
  link previews, crawlers, RSS readers, and people w/o JS.

  Run from the top of your site repo (where `config.yml` is), eg:
    ../blogtini/bin/build            # index.xml -- what local dev needs
    ../blogtini/bin/build --seo      # also: each post's head line & robots.txt (GitHub Actions does this)

  Writes:
    index.xml             RSS feed of every post & page.  Also our sitemap and the client's content/search index.
  and w/ `--seo`:
    <post>/index.html     prepends one head line: title, og:image, and the fail-open style
    robots.txt            (only if missing) pointing crawlers to index.xml

  Idempotent: rerunning replaces its own head lines, so running twice changes nothing.

  Runs on Deno *and* Node, eg:  node ../blogtini/bin/build.js  (or ▶ in iOS Code App).  See DENODE.md:
  - `Deno` comes from `deno.js` (the real one on Deno; a small `node:*` stand-in on Node)
  - on Node, https imports need our hooks registered *first* -- and static imports resolve before any
    code runs.  So: static imports only for `node:*`-only files; everything else via `await import()`.
*/
import { Deno } from './deno.js'

// Node (`deno.js` never sets the global).  Loaded over https (via `bin/node.js`)?  then the hooks are already in
if (!globalThis.Deno && import.meta.url.startsWith('file:')) {
  const { register } = await import('node:module')
  register('./https-hooks.js', import.meta.url)
}
const { default: yml } = await import('https://esm.archive.org/js-yaml@4.1.0')
const {
  markdown_parse, markdown_to_html, friendly_truncate, SKIP_DIRS, homepage_markdown,
} = await import('../js/text.js')

// hides body for up to 3s (so no flash of raw markdown before JS renders), then shows it regardless.
// `pre-wrap` so a no-JS reader still sees the markdown's line breaks.  JS undoes both: `reveal()` in index.js
const STYLE = '<style>body{white-space:pre-wrap;animation:h 3s}@keyframes h{0%,to{visibility:hidden}}</style>'
// the head line the old `bin/seo` wrote -- remove it if a local checkout still has one
const OLD_HEAD_START = '<!DOCTYPE html><html><head><style>body{display:none}</style>'
// max chars for a post's RSS `<description>` one-liner (when front matter has no `description:`)
const RSS_DESCRIPTION_MAXLEN = 300

// eslint-disable-next-line no-console
const log = console.log.bind(console)


function esc(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function exists(path) {
  try {
    Deno.statSync(path)
    return true
  } catch {
    return false
  }
}

/** writes file only if contents changed (keeps mtimes & `git status` quiet) */
function write(path, contents) {
  if (exists(path) && Deno.readTextFileSync(path) === contents) return
  Deno.writeTextFileSync(path, contents)
  log('wrote', path)
}


/** @returns {string} the live site's url, ending in '/' */
function site_url(cfg) {
  let url = cfg.site_url
  if (!url && exists('CNAME')) url = `https://${Deno.readTextFileSync('CNAME').trim()}/`
  if (!url) {
    // eg: GITHUB_REPOSITORY=traceypooh/blogtini (in GitHub Actions) -- else (eg: a build on your own computer)
    // the clone's GitHub `origin`, eg: `url = git@github.com:traceypooh/blogtini.git` in .git/config
    let [owner, repo] = (Deno.env.get('GITHUB_REPOSITORY') ?? '').split('/')
    if (!(owner && repo) && exists('.git/config')) {
      const origin = Deno.readTextFileSync('.git/config').split(/^\[/m).find((e) => e.startsWith('remote "origin"'))
      ;[, owner, repo] = origin?.match(/url\s*=\s*\S*github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\s/) ?? []
    }
    if (owner && repo)
      url = repo === `${owner}.github.io` ? `https://${repo}/` : `https://${owner}.github.io/${repo}/`
  }
  if (!url) throw Error('set `site_url:` in config.yml, eg: site_url: https://example.com/')
  return url.endsWith('/') ? url : `${url}/`
}


/** @returns {string[]} paths to every `index.html` in a subdir (the top `index.html` is the homepage) */
function find_files(dir = '.') {
  const ret = []
  for (const e of Deno.readDirSync(dir)) {
    const path = dir === '.' ? e.name : `${dir}/${e.name}`
    if (e.isDirectory && !e.name.startsWith('.') && !e.name.startsWith('_') && !SKIP_DIRS.has(e.name))
      ret.push(...find_files(path))
    else if (e.isFile && e.name === 'index.html' && dir !== '.') // (the homepage: see `homepage_item()`)
      ret.push(path)
  }
  return ret.sort()
}


/**
 * like `imgurl()` in index.js.
 * Keeps any `#top` / `#bottom` (the theme uses it to position the image) -- strip it for `og:image`.
 */
function featured_url(fm, site) {
  // hugo uses 'images' array
  const featured = (fm.featured || fm.featured_image || [fm.images].flat()[0] || '').trim()
  if (!featured) return ''
  return featured.startsWith('https://') ? featured : `${site}img/${featured}`
}


/**
 * The one-liner for RSS `<description>`: front matter `description:`, else the start of the body's
 * first paragraph that has any text (skipping eg: an image-only one), as plain text.
 */
function description(fm, body) {
  if (fm.description) return String(fm.description).trim()
  for (const [para] of markdown_to_html(body).matchAll(/<p[\s>][\s\S]*?<\/p>/g)) {
    const text = para.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
    if (text) return friendly_truncate(text, RSS_DESCRIPTION_MAXLEN)
  }
  return ''
}


/**
 * Returns the feed items.  W/ `seo`, also prepends the head line to each post/page.
 */
function posts(cfg, site, seo) {
  const items = []
  for (const path of find_files()) {
    // remove any import map `bin/vendor.js --inject` wrote (local dev): its own top line, or the end of line 1
    let text = Deno.readTextFileSync(path)
      .replace(/^<script type=importmap data-vendor>.*?<\/script>\n/, '')
      .replace(/<script type=importmap data-vendor>.*?<\/script>/, '')

    // remove any head line a prior run wrote
    const nl = text.indexOf('\n')
    const line1 = text.slice(0, nl)
    if ((line1.startsWith('<!DOCTYPE html><title>') && line1.endsWith(STYLE)) ||
      (line1.startsWith(OLD_HEAD_START) && line1.endsWith('</head><body>')))
      text = text.slice(nl + 1)

    // posts & pages start with front matter.  anything else is someone else's html -- leave it be
    if (!text.startsWith('---')) continue
    const [fm, body] = markdown_parse(text)
    if (!fm) {
      log('skipping, unparseable front matter:', path)
      continue
    }
    if (fm.draft === true) {
      log('skipping draft:', path)
      continue
    }

    const img = featured_url(fm, site)
    if (seo) {
      const og_image = img.replace(/#(bottom|top)$/, '') || (cfg.img_site ? `${site}${cfg.img_site}` : '')
      const head = '<!DOCTYPE html>'.concat(
        `<title>${esc(fm.title || cfg.title || 'blogtini')}</title>`,
        og_image ? `<meta property="og:image" content="${esc(og_image)}">` : '',
        STYLE,
      )
      write(path, `${head}\n${text}`)
    }

    const date = new Date(fm.date || fm.created_at || '')
    if (isNaN(date)) {
      log('not in index.xml, no front matter `date:`', path)
      continue
    }
    items.push({ path, fm, body, img, date })
  }

  // the homepage, too -- a page (so: in search, the sitemap & the feed -- not in lists of posts)
  const home = homepage_item(cfg, items)
  if (home)
    items.push(home)

  // newest first; ties by path, so output is deterministic
  return items.sort((a, b) => (b.date - a.date) || (a.path < b.path ? 1 : -1))
}


/**
 * Returns the homepage (the top `index.html`), as a `type: page` feed item -- or null.  It's real html, w/ its
 * markdown in its `<body>` -- no front matter.  So:
 * - title: its `<title>` -- else the site's title
 * - date: the oldest post's -- a date that stays put (so rerunning the build changes nothing)
 * - body: its markdown, w/o any `<style>` & `<script>`s
 */
function homepage_item(cfg, items) {
  if (!exists('index.html')) return null
  const text = Deno.readTextFileSync('index.html')
  const body = homepage_markdown(text)
    ?.replace(/<(style|script)[\s>][\s\S]*?<\/\1>/gi, '').trim()
  if (!body) return null

  const title = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
    .replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim()
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
  const oldest = items.length
    ? items.reduce((min, e) => (e.date < min ? e.date : min), items[0].date)
    : new Date('2000-01-01T00:00:00Z')
  return {
    path: 'index.html',
    fm: { title: title || cfg.title || 'blogtini', type: 'page' },
    body,
    img: cfg.img_site ? `${site_url(cfg)}${cfg.img_site}` : '',
    date: oldest,
  }
}


function rss(cfg, site, items) {
  const title = cfg.title || 'blogtini'
  const newest = items.length ? items[0].date.toUTCString() : ''

  const xml_items = items.map(({ path, fm, body, img, date }) => {
    const link = `${site}${path.replace(/index\.html$/, '')}`
    const cats = [
      ...[fm.categories ?? []].flat().map((e) => `<category domain="category">${esc(e)}</category>`),
      ...[fm.tags ?? []].flat().map((e) => `<category domain="tag">${esc(e)}</category>`),
      ...(fm.type && fm.type !== 'post' ? [`<category domain="type">${esc(fm.type)}</category>`] : []),
    ]
    const desc = description(fm, body)
    // one <dc:creator> per author, in order -- the post's own, else config.yml's (pages: none)
    const names = [fm.author ?? fm.authors ?? (fm.type === 'page' ? [] : cfg.author ?? [])]
      .flat().map((e) => String(e).trim()).filter(Boolean)
    const creators = names.map((e) => `<dc:creator>${esc(e)}</dc:creator>`)
    return `
    <item>
      <title>${esc(fm.title ?? '')}</title>
      <link>${esc(link)}</link>
      <guid>${esc(link)}</guid>
      <pubDate>${date.toUTCString()}</pubDate>${[...creators, ...cats].map((e) => `\n      ${e}`).join('')}${
        desc ? `\n      <description>${esc(desc)}</description>` : ''}${

        !img
          ? ''
          : !fm.featuredcaption
            ? `\n      <media:content url="${esc(img)}" medium="image"/>`
            : `
      <media:content url="${esc(img)}" medium="image">
        <media:description>${esc(fm.featuredcaption)}</media:description>
      </media:content>`}
      <content:encoded><![CDATA[${body.trim().replaceAll(']]>', ']]]]><![CDATA[>')}]]></content:encoded>
    </item>`
  })

  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${esc(title)}</title>
    <link>${esc(site)}</link>
    <description>Recent content in ${esc(title)}</description>
    <lastBuildDate>${newest}</lastBuildDate>
    <atom:link href="${esc(site)}index.xml" rel="self" type="application/rss+xml"/>
    <generator>blogtini.com</generator>${xml_items.join('')}
  </channel>
</rss>
`
}


function main() {
  if (!exists('config.yml')) {
    log('run this from the top of your site repo (where config.yml is)')
    Deno.exit(1)
  }

  const seo = Deno.args.includes('--seo')
  const cfg = yml.load(Deno.readTextFileSync('config.yml')) ?? {}
  const site = site_url(cfg)

  const items = posts(cfg, site, seo)
  write('index.xml', rss(cfg, site, items))
  log(items.length, 'posts & pages in index.xml')

  if (seo && !exists('robots.txt'))
    write('robots.txt', `Sitemap: ${site}index.xml\n`)
}

main()
