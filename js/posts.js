// blogtini -- (c) 2022-2026 Tracey Jaquith -- MIT license: https://blogtini.com/LICENSE

// Finds & loads a site's posts into the cache (localStorage, daily) -- from the first of:
// index.xml, index.txt, sitemap.xml, a crawl of the homepage's links
// -- else just incrementally adds pages as a visitor browses.
// Also: parses a post's file, & adds a post to the cache.
// See README "How a site finds its posts".

import dayjs from 'https://esm.archive.org/dayjs@1.11.13'
import { cfg, state, fetcher, is_filter_post } from '../index.js'
import {
  markdown_parse, krsort, SKIP_DIRS, has_front_matter, page_links, date2ymd,
} from './text.js'


// eslint-disable-next-line no-console
const log = console.log.bind(console)

const STORAGE_KEY = url_to_base(location?.href ?? '') ?? 'blogtini'

// how many posts to fetch at once, when there's no index.xml w/ every post in it
const FETCH_BATCH = 10
// most pages a crawl fetches (see `crawl_posts()`)
const CRAWL_MAX = 200

const STORAGE = /[&?]recache=1/i.test(decodeURIComponent(location?.search ?? ''))
  ? {} :
  JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}


/**
 * Puts this page's post into the cache, replacing any older copy of it (keeping that copy's url).
 * Leaves the cache (and its localStorage write, of every post) alone when the copy is the same.
 *
 * NOTE: a copy from index.xml never compares the same -- eg: its `featured` is a full url (vs. `seo.jpg`)
 * and its body is trimmed.  So the first view of each post, after each (daily) rebuild from index.xml,
 * writes once -- harmlessly.  Later views compare the same, until the post's file changes.
 * (To skip even that write, compare just the fields that matter: body, title, date, tags, etc.)
 */
function storage_overlay(post) {
  const cached = STORAGE.docs.find((e) => is_filter_post(e.url))
  if (cached) {
    post.url = cached.url // eslint-disable-line no-param-reassign
    post.type ||= 'post' // eslint-disable-line no-param-reassign
    // (via JSON, so eg: a js-yaml `Date` matches the cached ISO string)
    if (JSON.stringify(post) === JSON.stringify(cached)) return
  }

  const docs = {}
  for (const doc of STORAGE.docs) {
    if (is_filter_post(doc.url))
      post.url = doc.url // eslint-disable-line no-param-reassign
    else
      docs[storage_key(doc)] = doc
  }
  STORAGE.docs = docs
  storage_add(post)
  STORAGE.docs = Object.values(krsort(STORAGE.docs))

  // a draft (front matter `draft: true`) shows on its own page -- but never joins the cache, so no other
  // page lists it (homepage, prior/next, tags, search)
  const docs_saved = post.draft ? STORAGE.docs.filter((e) => e !== post) : STORAGE.docs
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...STORAGE, docs: docs_saved }))
}


async function storage_create() {
  STORAGE.created = dayjs().format('MMM D, YYYY')
  // what we have so far (eg: posts opened while browsing) -- kept, unless we find a full list of posts
  const prior = Object.fromEntries(
    (Array.isArray(STORAGE.docs) ? STORAGE.docs : []).map((e) => [storage_key(e), e]),
  )
  STORAGE.docs = {}

  // the first that finds posts wins (see README "How a site finds its posts").  index.xml & a list have
  // every post.  A crawl might not -- so, like finding none, it keeps what this visitor's already seen
  const full = await posts_from_feed() || await posts_from_list()
  if (!full && cfg.discover_depth > 0)
    await crawl_posts()

  if (!full)
    STORAGE.docs = { ...prior, ...STORAGE.docs }
  log({ state })

  STORAGE.docs = Object.values(krsort(STORAGE.docs))

  localStorage.setItem(STORAGE_KEY, JSON.stringify(STORAGE))
}


/**
 * Loads every post in `index.txt`, else `sitemap.xml` -- a fetch per post.
 *
 * @returns {Promise<boolean>} true if either listed any posts
 */
async function posts_from_list() {
  const latest = await find_posts()

  /** @returns {array} [file, promise of its contents (text, or a fetch() Response)] */
  const fetch_post = (url) => {
    // NOTE: the final match is for a demo single page in a dir (eg: /index.html => /, /test/post/)
    const mat = url.match(/^(.*)\/([^/]+)$/) || url.match(/^()([^/]+)$/) || url.match(/^()(.*\/)$/)
    const file = state.sitemap_htm ? url : mat[2]

    const url2 = (state.filedev || state.localdev) && STORAGE.base ? url.replace(RegExp(`^${STORAGE.base}`), '') : url

    const fetchee = ((state.sitemap_htm && !url2.startsWith('https://') && !url2.startsWith('http://')
      ? state.pathrel
      : '')).concat(url2).concat(state.filedev && url2.endsWith('/') ? 'index.html' : '')
    log({ file, url2, fetchee })

    return [file, fetcher(file).then((contents) => contents || fetch(fetchee))]
  }

  // fetch the posts in parallel, a batch at a time
  for (let n = 0; n < latest.length; n += FETCH_BATCH) {
    const batch = latest.slice(n, n + FETCH_BATCH).map(fetch_post)
    const vals = await Promise.all(batch.map(([, prom]) => prom))

    await parse_posts(Object.fromEntries(batch.map(([file], idx) => [file, vals[idx]])))
  }
  return latest.length > 0
}


/**
 * Loads every post & page from the build step's `index.xml` feed (see `bin/build.js`):
 * one request, no per-post fetches.
 *
 * @returns {boolean} true if the feed was found and loaded
 */
async function posts_from_feed() {
  const xml = await fetcher(`${state.top_dir}index.xml`)
  if (!xml) return false

  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const items = [...doc.querySelectorAll('item')]
  if (doc.querySelector('parsererror') || !items.length) return false

  // a feed w/o markdown bodies (eg: our pre-v2 `bin/rss`, or another tool's) can't drive summaries & search,
  // so find & fetch each post instead
  const CONTENT = 'http://purl.org/rss/1.0/modules/content/'
  if (!items.some((e) => e.getElementsByTagNameNS(CONTENT, 'encoded').length)) {
    log('index.xml has no <content:encoded> bodies, ignoring it')
    return false
  }

  if (!STORAGE.base)
    setup_base(items.map((e) => e.querySelector('link')?.textContent ?? ''))

  // the feed's images are absolute (for feed readers), eg: https://example.com/img/pie.jpg -- but a post's own
  // file says just `pie.jpg`.  Back to that, so it works wherever the site is (eg: localhost, before it's live)
  const site = doc.querySelector('channel > link')?.textContent.trim() ?? ''
  const featured = (url) => (site && url.startsWith(`${site}img/`) ? url.slice(`${site}img/`.length) : url)

  for (const item of items) {
    const text = (tag) => item.querySelector(tag)?.textContent.trim() ?? ''
    const cats = (domain) => [...item.querySelectorAll(`category[domain="${domain}"]`)]
      .map((e) => e.textContent.trim().replace(/ /g, '-').toLowerCase())
    // namespaced elements, eg: <content:encoded>
    const ns = (uri, tag) => item.getElementsByTagNameNS(uri, tag)[0]
    const MEDIA = 'http://search.yahoo.com/mrss/'

    const date = new Date(text('pubDate'))
    if (isNaN(date)) continue

    // same shape as `markdown_to_post()` makes
    const post = {
      url: text('link'),
      title: text('title'),
      date: date.toISOString(),
      body_raw: ns(CONTENT, 'encoded')?.textContent ?? '',
      tags: cats('tag'),
      categories: cats('category'),
      featured: featured(ns(MEDIA, 'content')?.getAttribute('url') ?? ''),
      featuredcaption: ns(MEDIA, 'description')?.textContent.trim() ?? '',
    }
    const [type] = cats('type')
    if (type) post.type = type
    // (keep `body_raw` even when empty -- eg: a photo-only post -- like `markdown_to_post()` does)
    for (const key of Object.keys(post))
      if (post[key] === '' && key !== 'body_raw') delete post[key]


    storage_add(post)
  }
  log('loaded posts from index.xml', items.length)
  return true
}


function url_to_base(url) {
  // eg: https://traceypooh.github.io/dwebtini/
  // eg: https://ipfs.io/ipfs/QmZ2AkWMBq3eqr34GtFV2ut62TM6iQe5DRQHwr1XNhY2M6/
  const mat =
    url.match(/^https:\/\/[^.]+\.(github|gitlab)\.io\/[^/]+\//) ||
    url.match(/^https:\/\/ipfs\.io\/ipfs\/[^/]+\//) ||
    url.match(/^https:\/\/blogtini\.com\//)
  return (mat ? mat[0] : undefined)
}


function setup_base(urls) { // xxx get more sophisticated than this!  eg: if all "starts" in
  /*                           sitemap.xml are the same, compute the post-to-top pathrel/top_page */
  for (const url of urls) {
    const base = url_to_base(url)
    if (base) {
      STORAGE.base = base
      log('BASE', STORAGE.base)
      return
    }
  }
}


async function find_posts() {
  const FILES = []

  // a plain list of posts, eg: made via:  find . -name index.html > index.txt  (or hand-edited)
  // -- ahead of sitemap.xml: it's easier to write & keep up, so likelier the one someone means
  const list_urls = index_txt_urls(await fetcher(`${state.top_dir}index.txt`))

  // else a sitemap (eg: pre-v2 blogtini sites, hand-made)
  const urls = list_urls.length
    ? list_urls
    : (await fetcher(`${state.top_dir}sitemap.xml`))?.split('<loc>')
      .slice(1)
      .map((e) => e.split('</loc>').slice(0, 1).join(''))
      .filter((e) => e !== '')

  if (urls?.length) {
    log({ urls })
    FILES.push(...urls)
    state.sitemap_htm = true
    if (!STORAGE.base)
      setup_base(urls)
  } else {
    // handles the "i'm just trying it out" / no list of posts case:
    // the page itself gets added by `storage_overlay()` -- and the cache grows as you browse
    state.sitemap_htm = false
  }
  log({ cfg, state })

  const latest = FILES.filter((e) => e.endsWith('/') || e.match(/\.(md|markdown|html|htm)$/i)).sort().reverse() // xxx assumes file*names*, reverse sorted, is latest post first...
  log(latest.slice(0, cfg.posts_per_page))

  return latest
}


/**
 * For a site w/o any list of its posts (no index.xml, index.txt, nor sitemap.xml): find them.  Follows the
 * homepage's local links (& the `config.yml` menu's) -- keeping each file w/ front matter as a post or page --
 * then *their* links, etc.  Each found post joins the cache.  (2026-11-28)
 *
 * `cfg.discover_depth` limits how far it goes through *pages* (eg: docs/ => docs/setup/ => ...).  A post's
 * links are free -- so posts that link each other (eg: "Before this: ...") are all found, however many.
 * (`CRAWL_MAX` caps it all)
 *
 * @returns {Promise<number>} how many posts & pages it found
 */
async function crawl_posts() {
  const top = new URL(state.top_dir || './', location.href).href
  // the menu's links, as markdown links from the top, eg: `/about/` => [](about/)
  const menu = (cfg.menu?.main ?? []).map((e) => `[](${String(e.url ?? '').replace(/^\/+/, '')})`).join('\n')

  const seen = new Set()
  /** @type {[string, number][]} */
  const queue = [] // [url, depth]
  /** @param {string[]} urls  @param {number} depth */
  const enqueue = (urls, depth) => {
    if (depth > cfg.discover_depth) return
    for (const url of urls) {
      if (seen.has(url) || seen.size >= CRAWL_MAX) continue
      seen.add(url)
      queue.push([url, depth])
    }
  }
  enqueue(page_links(`${await fetcher(top) ?? ''}\n${menu}`, top, top), 1)

  let found = 0
  while (queue.length) {
    const batch = queue.splice(0, FETCH_BATCH)
    const texts = await Promise.all(batch.map(([url]) => fetcher(url)))
    const posts = {}
    batch.forEach(([url, depth], idx) => {
      const text = texts[idx]
      if (!has_front_matter(text)) return // eg: a theme preview, an html page -- not a post
      posts[url] = text
      const type = markdown_parse(text)[0]?.type ?? 'post'
      enqueue(page_links(text, url, top), type === 'post' ? depth : depth + 1)
    })
    await parse_posts(posts)
    found += Object.keys(posts).length
  }
  log('crawled', { found, fetched: seen.size })
  if (found && !STORAGE.base)
    setup_base([...seen])
  return found
}


/**
 * Parses a plain list of posts, one per line -- eg: made via:  find . -name index.html > index.txt
 * Lines can be like `./2024-07-my-post/index.html`, `2024-07-my-post/` or `2024-07-my-post`.
 * Skips blank lines, `#` comments, the homepage, and dirs that are never posts (eg: `test/`).
 *
 * @param {string|null} text  index.txt contents
 * @returns {string[]} absolute urls (same form as a post's own url, so the two match)
 */
function index_txt_urls(text) {
  const top = new URL(state.top_dir || './', location.href)
  const skip = (path) => path.split('/')
    .some((dir) => dir.startsWith('.') || dir.startsWith('_') || SKIP_DIRS.has(dir))

  return (text ?? '').split('\n')
    .map((e) => e.trim().replace(/^\.\//, '').replace(/(^|\/)index\.html$/, '$1'))
    .filter((e) => e && !e.startsWith('#') && !skip(e))
    .map((e) => new URL(e.endsWith('/') || e.match(/\.\w+$/) ? e : `${e}/`, top).href)
}


function markdown_to_post(markdown, url = location.pathname) {
  const [json, body_raw] = markdown_parse(markdown)
  if (!json) {
    // no front-matter or not parseable -- skip
    // eslint-disable-next-line no-console
    console.error('not parseable', { url, markdown })
    return undefined
  }

  log({ json })

  const title      = json.title?.trim() ?? ''
  const tags       = (json.tags       ?? []).map((e) => e.trim().replace(/ /g, '-').toLowerCase())
  const categories = (json.categories ?? []).map((e) => e.trim().replace(/ /g, '-').toLowerCase())
  const date       = json.date || json.created_at || '' // xxx any more possibilities should do?  // xxx try to parse date from start of path/url!

  if (!date) {
    // eslint-disable-next-line no-console
    console.error('no date', { url, json })
    return undefined
  }

  // hugo uses 'images' array - xxx reconcile & copy over related 0th element featuredalt, etc.

  const featured = json.featured?.trim() || json.featured_image?.trim() || (json.images
    ? (typeof json.images === 'object' ? json.images.shift() : json.images.trim())
    : '')
  log({ date, featured })

  // `author:` or `authors:` -- a name, or a list (kept in order).  stored only when set (small cache)
  const names = [json.author ?? json.authors ?? []].flat()
    .map((e) => String(e).trim()).filter(Boolean)

  const author = names.length > 1 ? names : names[0]

  const post = {
    url, title, date, body_raw, tags, categories, featured, author,
  }
  for (const key of ['featuredcaption'])
    if (key in json) post[key] = json[key]
  // keep stored hashmap small as possible - delete key/val where val is empty
  for (const key of Object.keys(post))
    if (post[key] === '' || post[key] === undefined || post[key] === null) delete post[key]

  if ('type' in json && json.type !== 'post') post.type = json.type
  if (json.draft === true) post.draft = true

  return post
}


async function parse_posts(markdowns) {
  for (const [file, markdown] of Object.entries(markdowns)) {
    const url = file.replace(/\.md$/, '')

    // the very first post might have been loaded into text if the webserver served the markdown
    // file directly.  the rest are fetch() results.
    const post = markdown_to_post(
      typeof markdown === 'string' ? markdown : await markdown.text(),
      url,
    )
    if (post && !post.draft) // a draft shows only on its own page (see `storage_overlay()`)
      storage_add(post)
  }
}


/**
 * @returns {string} key for `STORAGE.docs` -- newest first, when reverse sorted (a string sort).
 * The timestamp is offset & zero padded to 12 digits, so pre-2001 (9 digit) & pre-1970 (negative) dates sort right.
 */
function storage_key(post) {
  const ts = Math.round(new Date(post.date) / 1000)
  return `p${isNaN(ts) ? '' : String(ts + 1e11).padStart(12, '0')} ${post.url}`
}


function storage_add(post) { // xxx use snippet
  if (!('type' in post))
    // eslint-disable-next-line no-param-reassign
    post.type = 'post'

  STORAGE.docs[storage_key(post)] = post

  state.num_posts += 1


  const ymd = date2ymd(new Date(post.date))
  if (!STORAGE.newest || ymd > STORAGE.newest)
    STORAGE.newest = ymd
}


export {
  STORAGE, STORAGE_KEY, storage_create, storage_overlay, markdown_to_post,
}
