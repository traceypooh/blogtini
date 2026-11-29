// blogtini -- (c) 2022-2026 Tracey Jaquith -- MIT license: https://blogtini.com/LICENSE
import yml from 'https://esm.archive.org/js-yaml@4.1.0'
import showdown from 'https://esm.archive.org/showdown@2.1.0'

const MD2HTM = new showdown.Converter({ tables: true, simplifiedAutoLink: true })


function markdown_to_html(str) {
  return lazy(photos(icons(MD2HTM.makeHtml(
    str.replace(
      // replace any youtube shortcodes
      /{{<\s*youtube\s+([^\s>}]+)\s*>}}/g,
      '<iframe width="848" height="477" src="https://www.youtube.com/embed/$1" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>',
    ),
  ))))
}

/**
 * A picture w/ an `#icon` url fragment shows text sized, inline -- like a letter: `![blogtini](../img/icon.svg#icon)`.
 * `#2em` (any number of `em`): that height instead of 1.2em.  Marks it `class="bt-icon"` -- so it's never a full width
 * photo (`photos()`), nor a theme's captioned figure.  Its sizing is inline styles, so themes' `img` rules can't undo
 * it.  Placeholder shape: square (most icons are) -- so text beside it doesn't nudge as it loads.
 */
function icons(htm) {
  return htm.replace(/<img\s([^>]*?)\s*(\/?)>/gi, (all, attrs, slash) => {
    const mat = attrs.match(/src="([^"#]*)#(icon|\d+(?:\.\d+)?em)"/)
    if (!mat || /(^|\s)(class|style)=/i.test(attrs))
      return all
    const height = mat[2] === 'icon' ? '1.2em' : mat[2]
    const attrs2 = attrs.replace(mat[0], `src="${mat[1]}"`)
    const style = `height: ${height}; width: auto; vertical-align: -0.25em; aspect-ratio: auto 1 / 1`
    return `<img class="bt-icon" style="${style}" ${attrs2}${slash ? ' /' : ''}>`
  })
}

// a post's first few pictures load right away (they're usually near the top) -- the rest, as the reader nears them
const EAGER_IMAGES = 4

/**
 * Lazy loads a post's pictures after its first `EAGER_IMAGES`: `loading="lazy"` -- so a 60-picture post doesn't
 * download them all up front.  Every picture gets `decoding="async"`.  Safe for layout shift: photos already
 * have their space held (`photos()` & `index.js` `img_ratio_css()`).  An `<img>` w/ its own `loading` is left as is.
 */
function lazy(htm) {
  let n = 0
  return htm.replace(/<img\s([^>]*?)\s*(\/?)>/gi, (all, attrs, slash) => {
    n += 1
    if (/(^|\s)loading=/i.test(attrs))
      return all
    const extra = `${n > EAGER_IMAGES ? ' loading="lazy"' : ''}${/(^|\s)decoding=/i.test(attrs) ? '' : ' decoding="async"'}`
    return `<img ${attrs}${extra}${slash ? ' /' : ''}>`
  })
}

// url fragments that pick a smaller photo size, eg: ![a pie](pie.jpg#half)
const PHOTO_SIZES = ['half', 'two-thirds', 'third', 'quarter']

/**
 * Marks each picture alone in its paragraph (maybe in a link) as a photo: `class="bt-photo"`.  A photo shows full
 * width -- so it has a width *before* it loads, & its placeholder shape (`index.js` `img_ratio_css()`) holds its space:
 * no layout shift.  A `#half`, `#two-thirds`, `#third` or `#quarter` url fragment: that much of the width instead
 * (`size-half` etc).  Left as is: pictures in a line of text, & any w/ its own `width` or `class`.
 */
function photos(htm) {
  return htm.replace(/<p>(\s*(?:<a [^>]*>)?\s*)<img ([^>]*?)\s*\/?>(\s*(?:<\/a>)?\s*)<\/p>/g, (all, pre, attrs, post) => {
    if (/\s(width|class)=/i.test(` ${attrs}`))
      return all
    let size = ''
    const attrs2 = attrs.replace(/src="([^"#]*)#([\w-]+)"/, (src_attr, src, frag) => {
      if (!PHOTO_SIZES.includes(frag))
        return src_attr // (eg: #top -- not ours)
      size = ` size-${frag}`
      return `src="${src}"`
    })
    return `<p>${pre}<img class="bt-photo${size}" ${attrs2}>${post}</p>`
  })
}

function summarize(str, maxlen = 500) {
  const para1 = (str.match(/<p.*?>(.|\n)*?<\/p>/) || [undefined])[0]
  return friendly_truncate(para1 || str, maxlen).replace(/&amp;/g, '&')
}

function summarize_markdown(str, maxlen = 500) {
  return summarize(markdown_to_html(str), maxlen)
}


/**
 * Splits a post/page file into its parsed front matter and markdown body.
 * Shared by the browser and `bin/build.js`, so they always agree.
 *
 * @param {string} markdown  whole file contents
 * @returns {array} [front matter object, markdown body] -- or [undefined, undefined] if unparseable
 */
function markdown_parse(markdown) {
  const chunks = markdown.split('\n---')

  // Normally we are "headless" -- but the optional GH Action SSR step can add a <head> for SEO...
  // Also, another user wanted some arbitrary HTML for the first line, eg: GH-8
  // So skip a top line starting with '<' that is before the frontmater start
  if (chunks[0].trim().startsWith('<')) chunks.shift()

  const front_matter = chunks.shift()
  const body_raw = chunks.join('\n---')

  try {
    // `json: true` -- a duplicate key's last value wins (instead of throwing), eg: a commented-out copy
    const parsed = yml.load(front_matter, { json: true })
    return [parsed, body_raw]
    /* eslint-disable-next-line no-empty */ // deno-lint-ignore no-empty
  } catch {}

  return [undefined, undefined]
}


// ---------------------------------------------------------------------------------------------
// The functions below were copied verbatim from https://av.archive.org/js/util/strings.js
// on 2026-10-03 -- because that host's robots.txt is `Disallow: /` (since ~mid 2025), so
// Googlebot couldn't load it, which failed our whole ES module graph, so Google saw blank pages.
// ---------------------------------------------------------------------------------------------

/**
 * Returns the string if length < "maxlen" chars; else returns
 * at most "maxlen" chars with "..." postpended, but also walks "backwards"
 * to first <SPACE> char so we don't truncate mid-word!
 *
 * NOTE: assumes UTF-8 by default and is compatible with it (so 🌱 length is 1, not 2, etc.)
 *
 * @param {string} str  String to return or shorten
 * @param {number} maxlen  Maximum length - defaults to 300
 * @param {boolean} full_ok_if_space_before_maxlen - defaults to false
 */
function friendly_truncate(str, maxlen = 300, full_ok_if_space_before_maxlen = false) {
  const chars = [...str]
  if (chars.length <= maxlen)
    return str

  const shorter = chars.slice(0, maxlen).join('')

  // find last <SPACE> char:
  const pos = shorter.lastIndexOf(' ')
  if (pos >= 0) {
    if (full_ok_if_space_before_maxlen)
      return str

    return `${shorter.slice(0, pos)}...`
  }

  return `${chars.slice(0, maxlen - 2).join('')}..`
}


/**
 * Sorts a hashmap by keys in reverse order
 *
 * @param {object} map  hashmap of keys/vals
 * @returns {object} copy, key sorted
 */
function krsort(map) {
  // eslint-disable-next-line
  return Object.keys(map).sort().reverse().reduce((ary, key) => (ary[key] = map[key], ary), {})
}


/**
 * Sorts a hashmap by values -- like PHP `asort()`
 * HOWEVER input keys that are numbers come back with SPACE appended :(
 * (due to limitations on JS objects)
 *
 * @param {object} map  hashmap of keys/vals
 * @param {boolean} reverse  truthy will sort in reverse/descending direction
 * @returns {object} copy, value sorted
 */
function vsort(map, reverse = false) {
  // make an array of [key, val] pairs, and then sort by value
  const kv = Object.entries(map)

  if (reverse) {
    kv.sort((a, b) => (a[1] < b[1] ? 1 : (a[1] > b[1] ? -1 : 0)))
  } else {
    kv.sort((a, b) => (a[1] > b[1] ? 1 : (a[1] < b[1] ? -1 : 0)))
  }

  // now take the sorted _tuples_ (of [key, val]) and insert into fresh object
  const ret = {}
  for (const keyval of Object.values(kv)) {
    // NOTE: numeric (even as strings) throw off the insert order :(
    const [k, val] = keyval
    const key = k.concat(k.match(/^\d+$/) ? ' ' : '')
    ret[key] = val
  }

  return ret
}


/**
 * Sorts a hashmap by values in reverse order -- like PHP `arsort()`
 * HOWEVER input keys that are numbers come back with SPACE appended :(
 * (due to limitations on JS objects)
 *
 * @param {object} map  hashmap of keys/vals
 * @returns {object} copy, value sorted
 */
function vrsort(map) {
  return vsort(map, true)
}


// dirs that are never posts (nor are any dirs starting with `.` or `_`).  Shared w/ `bin/build.js`
const SKIP_DIRS = new Set(['node_modules', 'test', 'research', 'theme', 'js', 'img', 'avatars', 'preview'])


/**
 * Returns the markdown in a homepage file: everything inside its `<body>`.  Shared w/ `bin/build.js`
 * @returns {string|undefined}
 */
function homepage_markdown(text) {
  return text?.match(/<body[^>]*>([\s\S]*?)(<\/body>|$)/i)?.[1].trim()
}


/** Returns a date's UTC day, eg: '2026-11-28' */
function date2ymd(date) {
  return [
    date.getUTCFullYear(),
    `${1 + date.getUTCMonth()}`.padStart(2, '0'),
    `${date.getUTCDate()}`.padStart(2, '0'),
  ].join('-')
}


/**
 * Is this file a post or page?  Its front matter starts (`---`) on its top line -- or on its 2nd, after one
 * html line (eg: the build's head line).  (2026-11-28)
 */
function has_front_matter(text) {
  const [a = '', b = ''] = (text ?? '').split('\n', 2).map((e) => e.trim())
  return a === '---' || (a.startsWith('<') && b === '---')
}


/**
 * Returns the links in a page (markdown or html) that could be this site's posts or pages -- as full urls,
 * de-duped, in the same form as `index.txt`'s (eg: `https://example.com/2026-01-pie/`).  Skips other sites,
 * `#` & `?` links (eg: `?tags/x`), the homepage, files that aren't pages (eg: `.jpg`), & `SKIP_DIRS`.
 * For crawling a site w/o any list of its posts.  (2026-11-28)
 *
 * @param {string} text  the page
 * @param {string} page  the page's full url -- its relative links are from here
 * @param {string} top   the site's full top url, eg: https://example.com/blog/
 * @returns {string[]}
 */
function page_links(text, page, top) {
  const links = [
    ...(text ?? '').matchAll(/\]\(\s*<?([^)\s>]+)/g), // markdown, eg: [my pie](2026-01-pie/)
    ...(text ?? '').matchAll(/\shref\s*=\s*["']([^"']+)["']/gi), // html
  ].map((e) => e[1])

  const urls = new Set()
  for (const link of links) {
    if (link.startsWith('#') || link.includes('?')) continue
    if (/^[a-z][a-z0-9+.-]*:/i.test(link) && !/^https?:/i.test(link)) continue // eg: mailto:

    let url
    try {
      url = new URL(link, page)
    } catch {
      continue
    }
    url.hash = ''
    if (!url.href.startsWith(top)) continue // another site

    const path = url.href.slice(top.length).replace(/(^|\/)index\.html?$/, '$1')
    const file = path.split('/').pop()
    if (!path) continue // the homepage
    if (path.split('/').some((dir) => dir.startsWith('.') || dir.startsWith('_') || SKIP_DIRS.has(dir))) continue
    if (file.includes('.') && !/\.(md|markdown|html?)$/i.test(file)) continue // eg: a picture

    urls.add(new URL(path.endsWith('/') || file.includes('.') ? path : `${path}/`, top).href)
  }
  return [...urls]
}


export {
  markdown_to_html, summarize, summarize_markdown, markdown_parse,
  friendly_truncate, krsort, vsort, vrsort, SKIP_DIRS, homepage_markdown,
  has_front_matter, page_links, date2ymd,
}
