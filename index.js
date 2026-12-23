// blogtini -- (c) 2022-2026 Tracey Jaquith -- MIT license: https://blogtini.com/LICENSE


import yml from 'https://esm.archive.org/js-yaml@4.1.0'
import dayjs from 'https://esm.archive.org/dayjs@1.11.13'
import showdown from 'https://esm.archive.org/showdown@2.1.0'

// adds header click actions, etc.

import search_setup, { btbody_root } from './js/search-setup.js'
import {
  markdown_to_html, summarize_markdown, markdown_parse, homepage_markdown, date2ymd,
} from './js/text.js'
// finding & loading the posts (index.xml, index.txt, sitemap.xml, a crawl), & the cache
import {
  STORAGE, STORAGE_KEY, storage_create, storage_overlay, markdown_to_post,
} from './js/posts.js'


// eslint-disable-next-line no-console
const log = console.log.bind(console)

// log(new URLSearchParams(location?.search))
const SEARCH = decodeURIComponent(location?.search)
const filter_tag  = (SEARCH.match(/^\?tags\/([^&/]+)/)        || ['', ''])[1]
const filter_cat  = (SEARCH.match(/^\?categories\/([^&/]+)/)  || ['', ''])[1]
const state = {
  tags: {},
  cats: {},
  urls_filtered: [],
  num_posts: 0,
  filedev: location?.protocol === 'file:',
  // dev on your own computer: localhost, 127.0.0.1, ::1, or eg: `mymac.local` (a computer on your network)
  localdev: /^(localhost|127\.0\.0\.1|\[::1\]|.*\.local)$/.test(location?.hostname ?? ''),
  pathrel: '',
  is_homepage: globalThis.document?.querySelector('body').classList.contains('homepage'),
  filter_post_url: null,
  page: Number((SEARCH.match(/[?/]page\/(\d+)/) || [1, 1])[1]) - 1,
  list_tags: !filter_tag && SEARCH.match(/[?&]tags/),
  list_cats: !filter_cat && SEARCH.match(/[?&]categories/),
  filter_tag,
  filter_cat,
}
const filter_post = (state.is_homepage
  ? '' :
  `${location?.origin}${location?.pathname}`.replace(/\/index\.html$/, '/'))


/**
 * The themes shipped alongside this `index.js` (dirs under `theme/`) -- eg: for a theme's theme picker.
 * Picker links show them via `theme_name()`, eg: 'future imperfect', 'runes & rambles' -- and map back w/ it, too.
 */
const THEMES = [
  'future-imperfect',
  'editorial',
  'massively',
  'phantom',
  'striped',
  'forty',
  'strata',
  'helios',
  'strongly-typed',
  'hyperspace',
  'librarian',
  'terminal',
  'dossier',
  'cosmos',
  'runes-and-rambles',
  'grid',
]

/**
 * A theme's name, to show people, eg: 'runes-and-rambles' => 'runes & rambles'.  (js/preview.js has a copy)
 * @param {string} theme
 */
const theme_name = (theme) => theme.replace(/-and-/g, ' & ').replace(/-/g, ' ')

// in the theme previewer (`preview/`), its iframe is named for the theme to show, eg: 'bt-preview:librarian'
const PREVIEW_PREFIX = 'bt-preview:'
const PREVIEW_THEME = (() => {
  const theme = globalThis.Deno ? '' : `${globalThis.name ?? ''}`
  return theme.startsWith(PREVIEW_PREFIX) && THEMES.includes(theme.slice(PREVIEW_PREFIX.length))
    ? theme.slice(PREVIEW_PREFIX.length)
    : null
})()

/**
 * Returns the absolute url of a theme shipped alongside *this* `index.js` --
 * so a site pinning a blogtini version (eg: `blogtini@1.0.5/index.js`) gets that version's theme, too.
 *
 * esm.sh-style mirrors (eg: esm.archive.org/gh/) run us from a rebuilt `.../es2022/index.nobundle.mjs`,
 * so map back to the repo url, w/ `?bundle=false` -- so theme and `index.js` share one `cfg` & `state`.
 *
 * @param {string} theme eg: 'future-imperfect'
 */
function theme_url(theme) {
  const esm = import.meta.url.match(/^(https:\/\/.*\/gh\/[^/]+\/[^/]+@[^/]+)\/es20\d\d\/index\.nobundle\.mjs$/)
  if (esm)
    return `${esm[1]}/theme/${theme}/index.js?bundle=false`
  return new URL(`theme/${theme}/index.js`, import.meta.url).href
}

// defaults

let cfg = {
  user: '',
  repo: '',
  branch: 'main', // xxxx autodetect or 'master'
  site_url: 'https://example.com/',
  theme: theme_url('future-imperfect'),
  title: 'welcome to my blog',
  attribution: "Theme: <a href='https://github.com/pacollins/hugo-future-imperfect-slim' target='_blank' rel='noopener'>Hugo Future Imperfect Slim</a><br>A <a href='https://html5up.net/future-imperfect' target='_blank' rel='noopener'>HTML5 UP port</a> | Powered by <a href='https://blogtini.com/'  target='_blank' rel='noopener'>blogtini.com</a>",
  img_site: '',
  // Masks site image in a certain shape. Supported are: circle, triangle, diamond, and hexagon.
  img_site_shape: 'hexagon',
  posts_per_page: 10,
  // w/o any list of posts (index.xml, index.txt, sitemap.xml): follow the homepage's links to find them -- this
  // many levels deep through pages (a post's links: always followed).  0: don't.  See `crawl_posts()` (js/posts.js)
  discover_depth: 2,
  // an image atop future-imperfect's intro, eg: img/logo.png (from the site's top) -- or none.  (It used to
  // default to blogtini's own logo, on traceypooh.github.io: a 3rd-party request on every site -- 2026-11-07)
  site_header: '',
  reading_time: true,
  summary_length: 500,
  // homepage: a heading between its own text & its posts (`<h2 class="bt-posts-heading">`).  '' for none
  posts_heading: 'Latest posts',
  // img_ratio: '1 / 1' -- placeholder shape for images w/o a width & height (default: the theme's, else 3 / 2).
  // See `img_ratio_css()`
  menu: {
    main: [], // xxx add some defaults
  },
  header: {
    share: true,
    search: true,
    language: false,
    theme: true,
  },
  // sidebar "See More" button.  default: homepage, scrolled to the post after the sidebar's recent posts
  view_more_posts_link: '',
  sidebar: {
    post_amount: 5,
    categories: true,
    categories_by_count: true,
  },
  social: {},
  social_share: ['twitter', 'facebook', 'pinterest', 'email'],
  remove_blur: true,
  contact: {
    answer_time: 24,
  },
}


function PR(str, val) {
  return val === '' || val === undefined || val === null ? '' : `${str[0]}${val}${str[1]}`
}

/** Returns a post's authors, in order: its own `author:` (a name or a list) -- else `config.yml` `author:` */
function authors(post) {
  return [post?.author ?? cfg.author ?? []].flat().map(String).filter(Boolean)
}

/** Returns a post's byline, eg: 'Ann', 'Ann & Bo', 'Ann, Bo & Cy' -- or '' */
function byline(post) {
  const names = authors(post)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names.at(-1)}` : names[0] ?? ''
}

function urlize(url) { // xxx only handles post or cgi; xxx assumes posts are 1-dir down from top
  if ((state.filedev || state.localdev) && STORAGE.base && url.startsWith('https://'))
    // eslint-disable-next-line no-param-reassign
    url = url.replace(RegExp(`^${STORAGE.base}`), '')

  // (http, too -- eg: a post's own url, from adding itself to the cache, in localhost dev)
  if (url.startsWith('https://') || url.startsWith('http://'))
    return url

  // eslint-disable-next-line no-param-reassign
  url = url.replace(/\/index\.html$/, '')

  const cgi = url.startsWith('?')
  if (state.filedev) {
    // eslint-disable-next-line no-param-reassign
    url = url.replace(/\/+$/, '')
    if (state.is_homepage)
      return (cgi ? `./index.html${url}` : `${url}/index.html`)
    return (cgi ? `../index.html${url}` : `../${url}/index.html`)
  }

  if (state.is_homepage)
    return (cgi ? `./${url}` : `${url}/`)
  return (cgi ? `../${url}` : `../${url}/`)

  /*
  xxx when state.filedev mode, change links like:  src="./"  src="../"  href="./"  href="../" that
  xxx .. end in "/" to "/index.html".  use same method for emitting urls, eg:
  xxx .. site header /favorites/, / home, etc..., recent posts, etc.

  xxx when in top page / tags / cats mode, change links like:  src="../"  href="../"  to  "./"
  */
}

function urlify(url, no_trail_slashes = false) {
  return urlize(url).replace(/\/+$/, no_trail_slashes ? '' : '/')
}

/**
 * Returns a `config.yml` menu url, relative to this page -- or as is, if off-site (eg: `https://github.com/...`).
 * In `file:` mode, a dir gets `index.html` -- before any `?` or `#`, eg: `/?page/1` => `index.html?page/1`
 */
function navurl(url) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url))
    return url
  const [, dir, args] = url.replace(/^\/+/, '').match(/^([^?#]*)(.*)$/)
  const file = state.filedev && (dir === '' || dir.endsWith('/')) ? 'index.html' : ''
  const ret = `${state.top_dir}${dir}${file}${args}`
  return ret === '' ? './' : ret
}

/**
 * Returns an absolute or relative url for a theme asset;
 * depending on the `config.yml` value of `theme`.
 *
 * Example paths: fonts/raleway-regular.woff2, index.js
 *
 * @param {string} path relative path to fetch. if an absolute url (eg: 'https://'), path is returned as is
 */
function path_to_theme_url(path) {
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//i
  if (path.match(absolute))
    return path

  // (ignore any `?query` -- eg: `?bundle=false` from esm.sh-style mirrors)
  const theme_dir = cfg.theme.replace(/\?.*$/, '').replace(/\/[^/]+\.js$/, '/')

  if (theme_dir.match(absolute))
    return `${theme_dir}${path}`

  // compute paths from hostname
  const path_from_top = cfg.site_url.replace(/^https:\/\/[^/]+/, '')
  return `${path_from_top}${path.startsWith(theme_dir) ? '' : theme_dir}${path}`
}


async function fetcher(url)  {
  const text = !url.match(/\.(json)$/i) || url.endsWith('/')

  if (globalThis.Deno && !url.startsWith('http')) {
    const tmp = Deno.readTextFileSync(url)
    return text ? tmp : JSON.parse(tmp)
  }

  try {
    const ret = await fetch(url.concat(url.endsWith('/') ? 'index.html' : ''))
    if (!ret.ok) {
      // safari file:// doesnt set .ok properly...
      if (!state.filedev || url.startsWith('http'))
        return null
    }
    const tmp = (text ? await ret.text() : await ret.json())
    return tmp

    /* eslint-disable-next-line no-empty */ // deno-lint-ignore no-empty
  } catch {}
  return null
}


function main_section(histogram) {
  // NOTE: keep in mind, anything returned *not* in a web component "wrapper" below, will be in
  // the unstyled light DOM, for example the `<hr>` below
  if (state.list_tags || state.list_cats)
    return `<bt-histogram histogram=${JSON.stringify(histogram)}></bt-histogram>`

  if (state.is_homepage && location.search?.startsWith('?contact'))
    return '<bt-contact></bt-contact>'

  state.show_previous_and_next = true

  if (filter_post)
    return `<bt-post-full url="${state.filter_post_url}"></bt-post-full>`

  return `
    ${state.show_top_content
      ? `<bt-post-full url="homepage/"></bt-post-full> <hr style="height:1px;padding:0;border:0;border-bottom:1px solid #a1a1a166;margin:2em 0">
        ${cfg.posts_heading ? `<h2 class="bt-posts-heading">${cfg.posts_heading}</h2>` : ''}`
      : ''}

    <bt-posts>
      ${state.urls_filtered.map((url, idx) => `<bt-post id="post${state.page * cfg.posts_per_page + idx}" url="${urlify(url)}"></bt-post>`).join('')}
    </bt-posts>`
}

function bt_body() {
  const categories_histogram = {}
  if (cfg.sidebar.categories) {
    for (const cat of Object.keys(state.cats).sort())
      categories_histogram[cat] = state.cats[cat].length
  }

  const tags_histogram = {}
  for (const tag of Object.keys(state.tags).sort())
    tags_histogram[tag] = state.tags[tag].length


  const histogram = state.list_tags
    ? tags_histogram
    : (state.list_cats ? categories_histogram : null)

  // the newest posts -- not pages (eg: about, docs), which are for the nav menu
  const recent_posts = STORAGE.docs.filter((e) => !e.type || e.type === 'post')
    .slice(0, cfg.sidebar.post_amount).map((e) => e.url)

  document.querySelector('body').innerHTML =
    `<bt-body
      recent_posts='${JSON.stringify(recent_posts)}'
      tags='${JSON.stringify(tags_histogram)}'
      categories='${JSON.stringify(categories_histogram)}'
    >${main_section(histogram)}</bt-body>`
}


async function main() {
  let tmp

  // this page's own file -- in parallel w/ everything else, until we need it
  const self_prom = !globalThis.Deno && (filter_post || state.is_homepage)
    ? fetch_self()
    : Promise.resolve(null)

  // see if this is an (atypical) "off site" page/post, compared to the main site
  const body_contents = globalThis.document?.querySelector('body').innerHTML.trim()

  const [my_frontmatter] = markdown_parse(body_contents ?? '')
  const base = my_frontmatter?.base

  state.pathrel = state.is_homepage || globalThis.Deno ? '' : '../' // xxxx generalize
  state.top_dir = base ?? state.pathrel
  // './' not '' -- `href=""` (or `href="#post5"`) would stay on the current `?page/2` or `?tags/x` page
  state.top_page = state.top_dir.concat(state.filedev ? 'index.html' : '') || './'

  if (!globalThis.Deno) {
    dark_mode()


    head_insert_generics()
  }

  if (!globalThis.Deno) {
    // default expect github pages hostname - user can override via their own `config.yml` file
    [tmp, cfg.user, cfg.repo] = location.href.match(/^https:\/\/(.*)\.github\.io\/([^/]+)/) || ['', '', '']
  }


  STORAGE.base ||= base

  tmp = yml.load(await fetcher(`${state.top_dir}config.yml`))
  if (tmp) {
    // ensure we deep merge `sidebar` value hashmap, etc.
    // one level deep: eg: a `sidebar:` w/ just `about:` keeps the default `post_amount`, etc.
    // (lists & plain values replace the defaults)
    const is_map = (/** @type {any} */ v) => v && typeof v === 'object' && !Array.isArray(v)
    /** @type {Record<string, any>} */
    const merged = { ...cfg }
    for (const [key, val] of Object.entries(tmp))
      merged[key] = is_map(merged[key]) && is_map(val) ? { ...merged[key], ...val } : val
    cfg = /** @type {typeof cfg} */ (merged)
  }

  // no `site_url:` in config.yml?  It's where we are: this site's top.  (The build does the same, from CNAME or
  // GitHub's repo name -- so a new site needn't set it)
  if (!tmp?.site_url && !globalThis.Deno)
    cfg.site_url = new URL(state.top_dir || './', location.href).href

  // a post can pick its own theme (front matter `theme:`), eg: a post showing off a theme
  if (filter_post && my_frontmatter?.theme)
    cfg.theme = my_frontmatter.theme

  // a viewer trying out themes w/ the theme picker overrides the site's theme (for them, for 24h)
  if (!globalThis.Deno && viewer_prefs().theme)
    cfg.theme = viewer_prefs().theme

  // a link to try a theme, eg: https://blogtini.com/#theme=librarian -- same as picking it in the theme picker
  const hash_theme = globalThis.Deno ? null : location.hash.match(/^#theme=([\w-]+)$/)?.[1]
  if (hash_theme && THEMES.includes(hash_theme))
    cfg.theme = hash_theme

  // in the theme previewer (`preview/`): its iframe's name says the theme -- & a name sticks as you click
  // around in it.  So nothing gets saved (the viewer's real picks stay as they were)
  if (PREVIEW_THEME)
    cfg.theme = PREVIEW_THEME

  // a bare theme name (eg: `grid`) is one shipped alongside this `index.js` -- so it follows a pinned version
  if (cfg.theme.match(/^[\w-]+$/))
    cfg.theme = theme_url(cfg.theme)


  if (globalThis.Deno)
    return // the build step's head lines, index.xml, etc. are now in `bin/build.js`

  // (a post's title -- & tags & categories pages' titles -- get set as we find the posts)
  if (state.list_tags)
    head_insert_titles(`Tags - ${cfg.title}`)
  else if (state.list_cats)
    head_insert_titles(`Categories - ${cfg.title}`)
  else if (state.is_homepage && !filter_tag && !filter_cat)
    head_insert_titles(cfg.title)


  log({
    filter_post, base: STORAGE.base, STORAGE_KEY, cfg, state,
  })
  // log('STORAGE', JSON.parse(localStorage.getItem(STORAGE_KEY)))


  add_css(path_to_theme_url('index.css'))
  img_ratio_css()

  state.show_top_content = state.is_homepage && body_contents && !location.search
  if (state.show_top_content) {
    // NOTE: the front matter below wont get used -- but we need a title & date

    const date = date2ymd(new Date())

    state.homepage_post = markdown_to_post(`
---
title:
date: ${date}
type: homepage
---

${homepage_markdown(await self_prom) || body_contents}
`.trimStart(), location.href)
  }


  // The cache is for *this* site.  (Eg: several sites dev'd on the same localhost:8888 share one localStorage --
  // so w/o this, one site could show another's cached posts -- & its links -- for the rest of the day)
  const site_id = `${cfg.title}|${cfg.site_url}`
  if (STORAGE.site !== site_id) {
    for (const key of Object.keys(STORAGE))
      delete STORAGE[key]
    STORAGE.base ||= base
  }

  if (!STORAGE.created || STORAGE.created !== dayjs().format('MMM D, YYYY')) {
    STORAGE.site = site_id
    await storage_create()
  }

  // trust this post's own file over the (up to a day old) cache -- eg: it was just edited
  const self = filter_post ? await self_prom : null
  const self_post = self ? markdown_to_post(self, filter_post) : undefined
  if (self_post)
    storage_overlay(self_post)


  storage_loop()


  bt_body()

  if (state.filedev || state.localdev)
    add_recache_button()


  add_interactivity()

  // if (state.filedev || state.localdev) // xxx ideally use normal customElements for production
  await import('https://esm.archive.org/redefine-custom-elements@0.1.3')

  await import(path_to_theme_url(cfg.theme))

  if (hash_theme && THEMES.includes(hash_theme) && !PREVIEW_THEME) {
    history.replaceState(null, '', location.href.replace(/#.*$/, '')) // (it's saved -- tidy the url)
    viewer_prefs_set('theme', hash_theme)
  }


  globalThis.onunhandledrejection = (unhandled_rejection) => {
    reveal()
    // eslint-disable-next-line no-console
    console.error({ unhandled_rejection })
  }
}


/**
 * Shows the body, now that we've rendered it.
 * The build's head line hides it with a 3s CSS animation (so it shows even w/o JS) and `pre-wrap`
 * (so raw markdown keeps its line breaks w/o JS) -- undo both.
 * Older built pages & homepages hide with `display:none` instead -- undo that, too.
 */
function reveal() {
  const { style } = document.querySelector('body')
  style.animation = 'none'
  style.whiteSpace = 'normal'

  // older pages: drop their hiding `<style>` -- rather than an inline `display: block`,
  // which would override a theme's own `body` display (eg: striped's `display: flex`)
  for (const e of document.querySelectorAll('head style')) {
    if (e.textContent?.trim() === 'body{display:none}')
      e.remove()
  }

  // eg: sidebar "See More" goes to `#post5`.  The browser looked for it before we rendered it -- so scroll now
  if (!state.scrolled_to_hash && location.hash.match(/^#post\d+$/)) {
    state.scrolled_to_hash = true
    document.getElementById(location.hash.slice(1))?.scrollIntoView()
  }

  rendered()
}


/**
 * Tells a page's own scripts that the page is drawn.  A page's `<script>`s run while it's still raw markdown,
 * so they wait for it (see README):  `<html data-blogtini-rendered>` says it already happened, else a
 * `data-blogtini-rendered` event on `document` (w/ `evt.detail.query_all`) says when it does.
 * (A theme pick reloads the page -- so once per page load)
 */
function rendered() {
  if (state.rendered)
    return // (a theme may call `reveal()` more than once)
  state.rendered = true
  // a frame later: lit (shadow DOM) themes finish drawing their children
  requestAnimationFrame(() => {
    after_reload()
    if (PREVIEW_THEME && globalThis.parent !== globalThis) {
      // tell the previewer page (same site only) what we're showing
      const bt_preview = {
        theme: PREVIEW_THEME, themes: THEMES, url: location.href, title: document.title,
      }
      // (a `file:` page has no origin to name -- `*`: it's just a theme name, url & title)
      globalThis.parent.postMessage({ bt_preview }, state.filedev ? '*' : location.origin)
    }
    document.documentElement.setAttribute('data-blogtini-rendered', '') // (same name as the event)
    document.dispatchEvent(new CustomEvent('data-blogtini-rendered', { detail: { query_all } }))
  })
}

/**
 * Returns every element matching a css selector -- in the page *and* inside shadow DOM (eg: future-imperfect).
 * So a page's scripts can find their elements in any theme.
 *
 * @param {string} selector
 * @returns {Element[]}
 */
function query_all(selector, root = document) {
  const ret = [...root.querySelectorAll(selector)]
  for (const e of root.querySelectorAll('*')) {
    if (e.shadowRoot)
      ret.push(...query_all(selector, e.shadowRoot))
  }
  return ret
}


/**
 * Fetches this page's own file, exactly as written.  (Not the DOM: the browser has parsed our markdown
 * as html by then -- eg: `> quote` reads back as `&gt; quote`, and code like `a<b` turns into tags.)
 * Every page renders from its own file, over the (up to a day old) cache -- so edits always show,
 * and dev renders the same bytes as prod's index.xml.
 * Dev mode skips the HTTP cache, too, so a reload shows what you just saved.
 *
 * @returns {Promise<string|null>}
 */
async function fetch_self() {
  try {
    const res = await fetch(location.href.replace(/[?#].*$/, ''), {
      cache: state.filedev || state.localdev ? 'no-cache' : 'default',
    })
    if (res.ok) return await res.text()
    /* eslint-disable-next-line no-empty */ // deno-lint-ignore no-empty
  } catch {}
  log('could not fetch this page, using the cache', location.href)
  return null
}


/**
 * Dev mode: a small button to rebuild the post cache -- eg: after adding or deleting a post.
 * Same as adding `?recache=1` to the url -- for when you can't, eg: a phone editor's preview pane.
 * (Not in a theme, so every theme gets it.)
 */
function add_recache_button() {
  const btn = document.createElement('button')
  btn.textContent = '↻'
  btn.title = 'dev: rebuild the post cache (eg: after adding or deleting a post)'
  btn.setAttribute('aria-label', btn.title)
  // `all:initial` so no theme `button` styles leak in.
  // a button's width in from the right -- clear of the bottom-right "back to top" button many themes have
  btn.style.cssText = [
    'all:initial', 'position:fixed', 'z-index:9999', 'right:44px',
    'bottom:calc(12px + env(safe-area-inset-bottom))', 'width:44px', 'height:44px',
    'border-radius:50%', 'background:rgba(0,0,0,.6)', 'color:#fff', 'cursor:pointer',
    'font:22px/44px system-ui,sans-serif', 'text-align:center',
  ].join(';')
  btn.addEventListener('click', () => {
    try {
      localStorage.removeItem(STORAGE_KEY)
      /* eslint-disable-next-line no-empty */ // deno-lint-ignore no-empty
    } catch {}
    location.reload()
  })
  document.body.appendChild(btn)
}


/*
  A viewer's own theme picker & light/dark picks -- kept for 24h, just for them (this browser, this site).
  So people can try out themes (eg: on blogtini.com) and click around, before changing their own `config.yml`.
  (localStorage, not a cookie -- so it never gets sent to any server)
*/
const VIEWER_PREFS_KEY = `${STORAGE_KEY}-viewer`
const VIEWER_PREFS_MS = 24 * 60 * 60 * 1000
// a theme pick reloads the page: whether to show the notice, after -- just for this tab
const RELOAD_KEY = `${STORAGE_KEY}-reload`

/**
 * Returns the viewer's unexpired picks, eg: { theme: 'editorial', scheme: 'dark' }
 */
function viewer_prefs() {
  const ret = {}
  try {
    const prefs = JSON.parse(localStorage.getItem(VIEWER_PREFS_KEY)) ?? {}
    for (const [key, { val, until }] of Object.entries(prefs)) {
      if (until > Date.now())
        ret[key] = val
    }
    /* eslint-disable-next-line no-empty */ // deno-lint-ignore no-empty
  } catch {}
  return ret
}

/**
 * Remembers a viewer's pick for 24h -- even if it's the site's default (so the notice stays once-a-day).
 * Shows a notice about it, unless they already had a pick saved.
 *
 * @param {string} key  'theme' or 'scheme'
 * @param {string} val  eg: 'editorial' or 'dark'
 * @param {boolean} notice  false: no notice (eg: the page is about to reload -- it shows after)
 */
function viewer_prefs_set(key, val, notice = true) {
  if (!val || !`${val}`.match(/^[\w-]+$/))
    return
  const had_prefs = Object.keys(viewer_prefs()).length
  try {
    const prefs = JSON.parse(localStorage.getItem(VIEWER_PREFS_KEY)) ?? {}
    prefs[key] = { val, until: Date.now() + VIEWER_PREFS_MS }
    localStorage.setItem(VIEWER_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    return
  }
  if (!had_prefs && notice)
    viewer_prefs_notice()
}

/** After a theme pick's reload: the notice, if it was their first pick */
function after_reload() {
  let notice = false
  try {
    notice = sessionStorage.getItem(RELOAD_KEY) === 'notice'
    sessionStorage.removeItem(RELOAD_KEY)
    /* eslint-disable-next-line no-empty */ // deno-lint-ignore no-empty
  } catch {}
  if (notice)
    viewer_prefs_notice()
}

/**
 * A closable notice, centered over a dimmed page: picks here are just for this viewer, for 24h.
 * Closes w/ its buttons, a click on the dimmed page, or Escape.
 * (Plain text & `all:initial` so no theme styles leak in.)
 */
function viewer_prefs_notice() {
  const screen = document.createElement('div')
  screen.style.cssText = [
    'all:initial', 'position:fixed', 'inset:0', 'z-index:10001', 'background:rgba(0,0,0,.55)',
    'display:flex', 'align-items:center', 'justify-content:center', 'padding:16px', 'box-sizing:border-box',
  ].join(';')

  const box = document.createElement('div')
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-modal', 'true')
  box.setAttribute('aria-label', 'Theme picks are just for you, for 24 hours')
  box.style.cssText = [
    'all:initial', 'position:relative', 'display:block', 'box-sizing:border-box', 'max-width:30em',
    'padding:24px 44px 20px 24px', 'border-radius:10px', 'background:#fff', 'color:#222',
    'font:16px/1.5 system-ui,sans-serif', 'box-shadow:0 10px 40px rgba(0,0,0,.4)',
  ].join(';')

  const text = document.createElement('div')
  text.style.cssText = 'all:initial;display:block;font:inherit;color:inherit'
  text.textContent = 'Your theme and light/dark picks are saved for 24 hours -- just for you, in this browser. ' +
    "To change the theme of your own site, for you and all your viewers, set `theme:` in your site's top config.yml file."

  const close = () => {
    screen.remove()
    // eslint-disable-next-line no-use-before-define
    document.removeEventListener('keydown', on_key)
  }

  const on_key = (evt) => {
    if (evt.key === 'Escape')
      close()
  }

  const button = (label, css) => {
    const btn = document.createElement('button')
    btn.textContent = label
    btn.style.cssText = `all:initial;cursor:pointer;font-family:system-ui,sans-serif;${css}`
    btn.addEventListener('click', () => close())
    return btn
  }
  const x = button('×', 'position:absolute;top:8px;right:10px;width:32px;height:32px;font-size:24px;line-height:32px;text-align:center;color:#666')
  x.setAttribute('aria-label', 'Close')
  const ok = button('OK', 'display:block;margin:16px 0 0 auto;padding:8px 22px;border-radius:6px;background:#222;color:#fff;font-size:15px')

  screen.addEventListener('click', (evt) => {
    if (evt.target === screen)
      close()
  })
  document.addEventListener('keydown', on_key)

  box.append(x, text, ok)
  screen.appendChild(box)
  document.body.appendChild(screen)
  ok.focus()
}


function storage_loop() {
  showdown.setFlavor('github')

  state.newest = STORAGE.newest

  for (const post of STORAGE.docs) {
    for (const tag of post.tags) {
      state.tags[tag] ||= []
      state.tags[tag].push(post.url)
    }
    for (const cat of post.categories) {
      state.cats[cat] ||= []
      state.cats[cat].push(post.url)
    }

    if (state.list_tags || state.list_cats)
      continue

    // a page (eg: `type: page` -- about, docs) is for the nav menu: not in the list of posts, nor a post's
    // prior/next.  (Tag & category lists still show it -- it was tagged on purpose)
    const is_page = post.type && post.type !== 'post'

    if (filter_tag.length  &&       !(post.tags.includes(filter_tag))) continue
    if (filter_cat.length  && !(post.categories.includes(filter_cat))) continue
    if (filter_post) {
      if (!is_filter_post(post.url) && STORAGE.docs.length !== 1) {
        if (is_page)
          continue
        // note prior and next posts
        if (!state.filter_post_url)
          state.filter_post_url_prior = urlify(post.url)
        if (state.filter_post_url && !state.filter_post_url_next)
          state.filter_post_url_next = urlify(post.url)

        continue
      }
      state.filter_post_url = urlify(post.url)
      state.filter_post_is_page = is_page
    }

    if (filter_post) {
      head_insert_json_ld(post)

      head_insert_titles(post.title, imgurl(post, true, false))
    } else if (filter_tag.length) {
      head_insert_titles(`posts tagged: ${filter_tag} - ${cfg.title}`)
    } else if (filter_cat.length) {
      head_insert_titles(`posts in category: ${filter_cat} - ${cfg.title}`)
    }

    if (!filter_post && (!is_page || filter_tag.length || filter_cat.length))
      state.urls_filtered.push(post.url)
  }

  // a page has no prior/next posts
  if (state.filter_post_is_page) {
    state.filter_post_url_prior = null
    state.filter_post_url_next = null
  }

  const postL = state.page * cfg.posts_per_page
  const postR = postL + cfg.posts_per_page
  state.page_more = postR < state.urls_filtered.length
  state.urls_filtered = state.urls_filtered.slice(postL, postR)
}


/** @returns {boolean} true if `url` is this (single post/page) page's post */
function is_filter_post(url) {
  const url_no_args = url.replace(/\?.*$/, '').replace(/&.*$/, '')
  return Boolean(
    url_no_args === filter_post ||
    url_no_args === `${filter_post}/` ||
    // deal with IPFS immutable (and unknowable a priori) CID
    (filter_post.startsWith('https://ipfs.io/ipfs/') && !url_no_args.startsWith('https://') &&
      filter_post.replace(/^https:\/\/ipfs\.io\/ipfs\/[^/]+\//, '') === url_no_args) ||
    // local file:// dev.  (Not the homepage -- its url is just the base, so '' -- & every url "ends w/" '')
      ((state.filedev || state.localdev) && STORAGE.base && local_tail(url_no_args) &&
        filter_post.endsWith(local_tail(url_no_args))), // xxxx endsWith() lame
  )
}

/** Returns a url w/o the live site's base, eg: 'https://blogtini.com/2026-10-x/' => '2026-10-x/' */
function local_tail(url) {
  return url.replace(RegExp(`^${STORAGE.base}`), '')
}


function datetime(date) {
  // front matter dates w/o a time, eg: `date: 2023-06-15`, arrive as UTC midnight.  Show that day --
  // not "Wednesday, Jun 14, 2023 5:00 PM", which is what UTC midnight is in local time west of UTC.
  // (They arrive as a `Date` from js-yaml, or an ISO string from index.xml or localStorage)
  const d = new Date(date)
  if (isNaN(d)) return String(date ?? '')
  if ((typeof date === 'string' && date.length <= 10) || d.toISOString().endsWith('T00:00:00.000Z'))
    return dayjs(date2ymd(d)).format('MMMM D, YYYY') // dayjs reads 'YYYY-MM-DD' as local midnight

  return dayjs(d).format('dddd, MMM D, YYYY h:mm A')
}

/** Returns how many words a post has (roughly: its markdown, split on whitespace) */
function word_count(post) {
  return post.body_raw?.trim().split(/\s+/).filter(Boolean).length ?? 0
}

/** Returns a post's estimated reading time, in whole minutes (at least 1) -- eg: for a theme's "4 min read" */
function reading_time(post) {
  return Math.max(1, Math.ceil(word_count(post) / 213))
}

/**
 * Sets dark theme if prefers dark mode *and* it's nighttime: before 7am or from 6pm, localtime.
 * Unless the viewer picked light or dark (w/ a theme's "Scheme" lightbulb) in the last 24h.
 */
function dark_mode() {
  const { scheme } = viewer_prefs()
  if (scheme) {
    document.documentElement.setAttribute('scheme', scheme)
    return scheme === 'dark'
  }

  const hour = new Date().getHours()
  const dark = (hour < 7 || hour > 17) && globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches
  if (dark)
    document.documentElement.setAttribute('scheme', 'dark')
  return dark
}

function add_interactivity() {
  if (!btbody_root()) {
    setTimeout(add_interactivity, 250) // xxx
    return
  }

  // one listener for the page -- for every theme's Scheme toggle & theme picker
  document.addEventListener('click', (evt) => {
    const path = evt.composedPath()

    // a theme's "Scheme" lightbulb.  (Its own click handler already toggled the scheme -- remember it)
    if (path.some((e) => e.matches?.('.scheme-toggle'))) {
      if (!PREVIEW_THEME)
        viewer_prefs_set('scheme', document.documentElement.getAttribute('scheme'))
      return
    }

    // In the previewer, a link to the previewer (eg: the "Live preview themes" button, or a Themes page card's
    // `preview/#librarian`) would nest one inside our frame.  Instead: the site's homepage, in that theme
    // (else the one we're showing) -- the previewer's bar hears about it, as for any page
    if (PREVIEW_THEME) {
      const a = path.find((e) => e.matches?.('a[href]'))
      const to = a ? new URL(a.getAttribute('href'), location.href) : null
      if (to?.origin === location.origin && /\/preview\/(index\.html)?$/.test(to.pathname)) {
        evt.preventDefault()
        const theme = to.hash.slice(1)
        globalThis.name = `${PREVIEW_PREFIX}${THEMES.includes(theme) ? theme : PREVIEW_THEME}`
        // (the previewer's dir is atop the site)
        location.href = new URL(state.filedev ? '../index.html' : '../', to).href
        return
      }
    }

    // `file:` url has no server to find a dir's index.html -- eg: a markdown link `[x](preview/)`.
    // So on click, a local dir link gets index.html, before any `?` or `#` -- in its (still relative) href.
    // The browser then follows it as usual: same tab, new tab, etc.
    if (state.filedev) {
      const a = path.find((e) => e.matches?.('a[href]'))
      const href = a?.getAttribute('href')
      const to = a ? new URL(href, a.baseURI) : null
      if (to?.protocol === 'file:' && to.pathname.endsWith('/')) {
        const [, dir, args] = href.match(/^([^?#]*)(.*)$/)
        a.setAttribute('href', `${dir}index.html${args}`) // eg: preview/ => preview/index.html
      }
    }

    // (`.theme-menu`, too: for a theme w/ a 2nd picker, eg: in a phone nav panel -- ids must be unique)
    const link = path.find((e) => e.matches?.('#theme-menu a, .theme-menu a'))
    // a "try this theme" link, eg: in a post's markdown: `[Try it now](#theme=librarian)`
    const try_link = path.find((e) => e.matches?.('a[href^="#theme="]'))
    if (!link && !try_link)
      return

    evt.preventDefault()
    const theme = link
      ? THEMES.find((e) => theme_name(e) === link.textContent.trim().replace(/\s+/g, ' ').toLowerCase())
      : try_link.getAttribute('href').replace(/^#theme=/, '')
    if (!theme || !THEMES.includes(theme))
      return

    log({ theme })

    if (PREVIEW_THEME) {
      // in the previewer: just rename our frame (the previewer page hears about it after the reload)
      globalThis.name = `${PREVIEW_PREFIX}${theme}`
      location.reload()
      return
    }

    // Remember it, & reload -- so each theme starts w/ a clean page.  (Swapping themes in place left the old
    // theme behind: eg: future-imperfect's many files don't re-run on a 2nd visit, so its elements stayed the
    // prior theme's -- and themes' page-wide listeners & flags piled up.)  It starts at the top.
    const first_pick = !Object.keys(viewer_prefs()).length
    viewer_prefs_set('theme', theme, false)
    try {
      if (first_pick)
        sessionStorage.setItem(RELOAD_KEY, 'notice')
      /* eslint-disable-next-line no-empty */ // deno-lint-ignore no-empty
    } catch {}
    history.scrollRestoration = 'manual' // (else browsers restore the scroll spot -- often a strange place)
    location.reload()
  })

  search_setup(STORAGE.docs, cfg)
}


function add_css(file) {
  const { head } = document
  const e = document.createElement('link')
  e.type = 'text/css'
  e.rel = 'stylesheet'
  e.href = file
  e.dataset.themeCss = '' // (marks the theme's css)
  head.appendChild(e)
}

/**
 * Reserves space for images w/o a width & height, before they load -- so they don't shift the page (Google's CLS).
 * (An `<img>` w/ both `width` & `height` attributes is skipped: those give its real shape -- & any css, even this
 * no-specificity rule, would beat them)
 * `auto`: a placeholder shape until the image loads, then its real one.  Shape: `config.yml` `img_ratio` (eg: '1 / 1'),
 * else the theme's `--bt-img-ratio`, else 3 / 2.  `:where()` has no specificity, so a theme's own rule wins (eg: a list's
 * fixed crop box).  Only an image w/ a definite width (eg: `width: 100%`) gets space -- one w/ `width: auto` is 0 wide
 * until it loads, as before.  Custom properties reach into shadow DOM, so lit themes can use the same var.
 * See future-imperfect.md
 */
function img_ratio_css() {
  const e = document.createElement('style')
  // photos (a picture alone in its paragraph -- see js/text.js `photos()`): full width, or a `#half` etc fraction
  e.textContent = `
:where(img:not([width][height])) { aspect-ratio: auto var(--bt-img-ratio, 3 / 2) }
:where(img.bt-photo) { width: 100%; height: auto }
:where(img.size-half, img.size-two-thirds, img.size-third, img.size-quarter) { display: block; margin: 0 auto }
:where(img.size-half) { width: 50% }
:where(img.size-two-thirds) { width: 66.667% }
:where(img.size-third) { width: 33.333% }
:where(img.size-quarter) { width: 25% }`
  document.head.appendChild(e)
  if (cfg.img_ratio)
    document.documentElement.style.setProperty('--bt-img-ratio', cfg.img_ratio) // inline: beats a theme's `:root`
}

function head_insert_generics() {
  /*
    // NOTE: it's too late in JS to set the charset -- and GH Pages already do for us.
    // so this section is left as a kind of reminder, if ever move off GH Pages, etc..
  {
    const e = document.createElement('meta')
    e.setAttribute('charset', 'utf-8')
    document.head.appendChild(e)
  }
  */
  {
    const e = document.createElement('meta')
    e.setAttribute('name', 'viewport')
    e.setAttribute('content', 'width=device-width, initial-scale=1')
    document.head.appendChild(e)
  }
  // the site's own favicon.ico (atop it) -- else a post's browser looks at the *domain's* top, eg: for a
  // https://you.github.io/REPO/ site: https://you.github.io/favicon.ico -- someone else's, or none
  if (!document.querySelector('link[rel~="icon"]')) {
    const e = document.createElement('link')
    e.setAttribute('rel', 'icon')
    e.setAttribute('href', `${state.top_dir}favicon.ico`)
    document.head.appendChild(e)
  }
}

function imgurl(post, nohash = true, relative = false) {
  const prefix = relative ? state.top_dir : cfg.site_url

  if (!post.featured)
    return `${prefix}${cfg.img_site}`

  const img = post.featured.startsWith('https://')
    ? post.featured
    : `${prefix}img/${post.featured}` // xxxcc /img/

  return nohash ? img.replace(/#(bottom|top)$/, '') : img
}

function head_insert_titles(title, img) {
  // (plain text -- no html escaping needed, here or in `setAttribute()` below)
  document.title = title

  // document.getElementsByTagName('meta')['description'].content = 'New meta description'
  // document.getElementsByTagName('meta')['viewport']
  // <meta name="description" content="SPA metadata is not so fun"/>

  if (img) {
    const e = document.createElement('meta') // chexxx
    e.setAttribute('property', 'og:image')
    e.setAttribute('content', img)
    document.head.appendChild(e)
  }
}

function head_insert_json_ld(post) {
  // https://schema.org/BlogPosting#Examples

  const { head } = document
  const e = document.createElement('script')
  e.type = 'application/ld+json'

  const img = imgurl(post)
  const data = {
    '@context': 'https://schema.org/',
    '@type': 'BlogPosting',
    '@id': `${post.url}#BlogPosting`,
    url: post.url,
    mainEntityOfPage: post.url,
    headline: post.title,
    name: post.title,
    datePublished: date2ymd(new Date(post.date ?? new Date().getTime())),
    wordCount: word_count(post),
    keywords: [...new Set([...post.tags, ...post.categories])], // unique array(s); preserve order
    image: {
      '@type': 'ImageObject',
      '@id': img,
      url: img,
      // height: '362', // xxxcc
      // width: '388', // xxxcc
    },
    // dateModified: '2019-05-14', // xxxcc
    // "description": "xxxcc",
  }
  log('JSONLD', { post, data })

  e.innerHTML = JSON.stringify(data)
  head.appendChild(e)
}


/*
function head_insert_specifics() {
  // document.getElementsByTagName('meta')['keywords'].content = 'updated keywords xxx'
  // document.getElementsByTagName('meta')['description'].content = 'updated description xxx'
} */

/*
function slugify(str) {
  return str.toLowerCase()
    .replace(/'s/g, 's')
    .replace(/[^a-z0-9-]/g, '-') // xxx i18l
    .replace(/--+/g, '-')
    .replace(/^-/, '')
    .replace(/-$/, '')
} */


const url2post_map = {}
function url2post(url = '') {
  if (url === 'homepage/')
    return state.homepage_post

  if (!Object.keys(url2post_map).length) {
    for (const [idx, post] of Object.entries(STORAGE.docs)) {
      // in localdev/filedev mode, make so we can find post with "short" urls
      url2post_map[urlify(post.url)] = idx
      url2post_map[post.url] = idx
    }
    // log({ url2post_map })
  }
  return STORAGE.docs[url2post_map[url]]
}

/**
 * Returns every post & page blogtini knows of, newest first -- eg: for a theme's calendar or archive.
 * (Don't change them -- they're blogtini's cache)
 */
function all_posts() {
  return STORAGE.docs ?? []
}


if (!globalThis.blogtini_imported) {
  globalThis.blogtini_imported = true // avoid any inadvertent double import

  void main()
}


export {
  cfg,
  state,
  url2post,
  summarize_markdown,
  urlify,
  navurl,
  datetime,
  markdown_to_html,
  PR,
  imgurl,
  fetcher,
  path_to_theme_url,
  reveal,
  btbody_root,
  THEMES,
  theme_name,
  all_posts,
  word_count,
  reading_time,
  query_all,
  authors,
  byline,
  is_filter_post, // (for js/posts.js)
}
