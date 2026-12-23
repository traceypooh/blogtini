/*
  Runes & Rambles -- an original blogtini theme: an old-school dungeon module, the kind w/ a blue map inside the
  cover, a numbered key to its rooms, & pen & ink drawings in the margins.  (Its own art & words -- no game's.)
  All light DOM, like librarian, dossier, cosmos & the HTML5 UP ports.

  - each list of posts is a dungeon level: a blue graph paper map, made from the posts (the same each visit) --
    each post a numbered room, linked by corridors -- & below it the "key": each post's area, its first lines as a
    boxed "read aloud" text.  The next page?  Stairs down, to the next level
  - a post: its stat block (encountered: its date, reading time in rounds, hit points: its words, alignment: its
    categories, treasure: its tags), its opening in a read aloud box w/ a drop cap, photos as pen & ink drawings
    (hover or tap: the real photo), & a pen & ink drawing in the margin
  - a d20, bottom corner: roll it -- a wandering monster: a random post
  - tags: a random encounter table (d6, d8, d12 ... by how many).  Dark: torchlight
  `<bt-body>` writes those & moves blogtini's content into `#wrapper`; the rest replace themselves w/ plain html.
*/

import {
  cfg, state, url2post, urlify, summarize_markdown, markdown_to_html, datetime, imgurl, reveal,
  word_count, reading_time, byline, all_posts,
} from '../../index.js'
import { vrsort } from '../../js/text.js'
import {
  esc, nodes, post_img, menu_items, theme_items, scheme_toggles, social_list, pager, comments,
  highlight_code, tag_cloud, contact_form, comments_entryid,
} from '../html5up/shared.js'
import { DEFS, ART } from './art.js'
import { dungeon_map, hash } from './map.js'
import { comments_parse } from '../future-imperfect/bt-comments.js'

// a long ramble (pillars, on the map): this many words, or more
const LONG = 1000


/** Returns a form placeholder, the old way, eg: 'Name' => 'Thy Name', 'Email' => 'Thine Email' (before a vowel) */
function thy(word) {
  return `${/^[aeiou]/i.test(word) ? 'Thine' : 'Thy'} ${word}`
}
// the comment form's placeholders (see bt-comments.js `labels`)
const THY = Object.fromEntries(['Name', 'Website', 'Email', 'Message'].map((e) => [e.toLowerCase(), thy(e)]))

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Is this the homepage's first page? */
function is_home() {
  return state.is_homepage && !location.search
}

/** Returns a date, w/o any weekday or time, eg: 'October 27, 2026' */
function day(date) {
  return datetime(date).replace(/^\w+, /, '').replace(/ \d+:\d+ [AP]M$/, '')
}

/** Returns the module's code, from the site title, eg: 'Test Kitchen' => 'TK1' */
function module_code() {
  const letters = (cfg.title ?? '').match(/\b[A-Za-z]/g) ?? ['R']
  return `${letters.slice(0, 2).join('').toUpperCase()}1`
}

/** Returns a post's categories & tags, as links */
function alignment(post) {
  return (post.categories ?? []).map((e) => `<a href="${esc(state.top_page)}?categories/${esc(e)}">${esc(e)}</a>`).join(', ')
}
function treasure(post) {
  return (post.tags ?? []).map((e) => `<a href="${esc(state.top_page)}?tags/${esc(e)}">#${esc(e)}</a>`).join(', ')
}

/** Returns a post's stat block: the old-school one-paragraph kind, small caps labels */
function stat_block(post, brief = false) {
  const stats = [
    ['Encountered', esc(day(post.date))],
    byline(post) ? ['Scribe', esc(byline(post))] : null,
    cfg.reading_time ? ['Reading', `${reading_time(post)} round${reading_time(post) === 1 ? '' : 's'}`] : null,
    !brief ? ['Hit points', `${word_count(post).toLocaleString('en')} (words)`] : null,
    alignment(post) ? ['Alignment', alignment(post)] : null,
    treasure(post) ? ['Treasure', treasure(post)] : null,
  ].filter(Boolean)
  return `<p class="stats">${stats.map(([k, v]) => `<span class="stat"><b>${k}:</b> ${v}</span>`).join('; ')}.</p>`
}


/** Returns a post's area in the level's key: its number, title, stats, picture & read aloud box */
function area(url, num, id) {
  const post = url2post(url)
  if (!post)
    return ''
  const href = esc(urlify(post.url))
  const img = post_img(post)
  const summary = nodes(summarize_markdown(post.body_raw ?? '', 320)).textContent.trim()
  return `
<article class="area" ${id ? `id="${esc(id)}"` : ''}>
  <h3><span class="num">${num}.</span> <a href="${href}">${esc(post.title)}</a></h3>
  ${stat_block(post, true)}
  ${img ? `<a href="${href}" class="plate small"><img src="${esc(img)}" alt="" loading="lazy" class="ink"></a>` : ''}
  ${summary ? `<div class="read-aloud">${esc(summary)}</div>` : ''}
  <p class="enter"><a href="${href}">Enter area ${num} &rarr;</a></p>
</article>`
}


/** Returns the way on: stairs between levels (pages of posts) -- or passages to a post's neighbors */
function passages() {
  const pg = pager()
  if (!pg)
    return ''
  const level = state.page + 1
  const [left, rite] = pg.single
    ? ['&larr; Retreat to', 'Onward to &rarr;']
    : [`&#8679; Stairs up, to level ${level - 1}`, `Stairs down, to level ${level + 1} &#8681;`]
  return `
<nav class="passages">
  ${pg.left_url ? `<a href="${esc(pg.left_url)}" class="prior"><small>${left}</small>${pg.single ? esc(pg.left_title) : ''}</a>` : '<span></span>'}
  ${pg.rite_url ? `<a href="${esc(pg.rite_url)}" class="next"><small>${rite}</small>${pg.single ? esc(pg.rite_title) : ''}</a>` : '<span></span>'}
</nav>`
}


customElements.define('bt-body', class extends HTMLElement {
  connectedCallback() {
    if (this.rendered)
      return
    this.rendered = true

    // blogtini's main content -- eg: `<bt-posts>`.  (minus any `<hr>`)
    const content = [...this.childNodes].filter((e) => e.nodeName !== 'HR')
    const categories = JSON.parse(this.getAttribute('categories') || '{}')
    const tags = JSON.parse(this.getAttribute('tags') || '{}')

    this.innerHTML = `
${DEFS}
<header class="cover ${is_home() ? 'big' : ''}">
  <p class="module-code">Module ${esc(module_code())}</p>
  ${is_home()
    ? `<h1 class="title">${esc(cfg.title)}</h1>
       <p class="subtitle">An adventure in writing, for character levels 1 &ndash; &infin;</p>
       <div class="cover-art">${ART.castle}</div>
       ${cfg.intro?.paragraph ? `<p class="blurb">${cfg.intro.paragraph}</p>` : ''}`
    : `<p class="title"><a href="${esc(state.top_page)}">${esc(cfg.title)}</a></p>`}
  <nav>
    <ul>
      ${menu_items()}
      <li><a href="#appendix"><i class="fas fa-scroll"></i> Appendix</a></li>
      <li><a href="#scheme" class="scheme-toggle"><i class="fas fa-fire"></i> Torch</a></li>
    </ul>
  </nav>
</header>

<main id="wrapper"></main>`

    this.querySelector('#wrapper').append(...content)
    this.append(nodes(passages()))
    this.append(nodes(appendix(categories, tags)))
    this.append(nodes(footer()))
    this.append(nodes(d20()))

    scheme_toggles(this)
    roller(this)
    unveil(this)

    // the content's elements render right after this -- then show the page
    requestAnimationFrame(() => reveal())
  }
})


/** Returns the appendix: the oracle (search), encounters (tags), lands (categories), other modules (themes) */
function appendix(categories, tags) {
  const entries = cfg.sidebar.categories_by_count
    ? Object.entries(vrsort(categories))
    : Object.entries(categories)
  const boxes = [
    cfg.header.search
      ? `
    <div class="box search">
      <h3>Consult the oracle</h3>
      <input type="text" id="search-input" placeholder="Search the runes&hellip;" autocomplete="off" spellcheck="false">
      <div id="search-results"></div>
    </div>`
      : '',
    Object.keys(tags).length
      ? `
    <div class="box">
      <h3><a href="${esc(state.top_page)}?tags">Random encounters</a></h3>
      <p class="tagcloud">${tag_cloud(tags, 0.85, 1.5)}</p>
    </div>`
      : '',
    cfg.sidebar.categories && entries.length
      ? `
    <div class="box">
      <h3><a href="${esc(state.top_page)}?categories">The lands</a></h3>
      <ul class="index">${entries.map(([cat, cnt]) => `<li><a href="${esc(state.top_page)}?categories/${esc(cat)}">${esc(cat.toLowerCase())}</a> <span class="count">${cnt}</span></li>`).join('')}</ul>
    </div>`
      : '',
    cfg.header.theme
      ? `
    <div class="box">
      <h3>Other modules</h3>
      <ul id="theme-menu" class="index">${theme_items()}</ul>
    </div>`
      : '',
  ].filter(Boolean)

  if (!boxes.length)
    return ''
  return `
<section id="appendix" class="appendix">
  <h2>Appendix</h2>
  <div class="boxes">${boxes.join('')}</div>
</section>`
}


/** Returns the footer: social links, credits */
function footer() {
  const icon = (cls) => `fa${cls.startsWith('brands') ? 'b' : 's'} ${cls.split(' ').pop()}`
  const social = social_list().map((e) => `<a href="${esc(e.href)}" title="${esc(e.title)}" ${e.title === 'RSS' ? 'type="application/rss+xml"' : `target="_blank" rel="${e.rel}"`}><i class="${icon(e.cls)}"></i></a>`).join(' ')
  const year = state.newest?.slice(0, 4) ?? ''
  return `
<footer class="colophon">
  ${social ? `<p class="social">${social}</p>` : ''}
  <p>${cfg.copyright ? esc(cfg.copyright) : `&copy; ${esc(year)} ${esc(cfg.author ?? cfg.title)}`}.
    No dragons were harmed in the writing of this blog.</p>
  <p class="credits">Design: <a href="https://blogtini.com/themes/" target="_blank" rel="noopener">Runes &amp; Rambles by blogtini</a>.
    Powered by <a href="https://blogtini.com/" target="_blank" rel="noopener">blogtini.com</a>.</p>
</footer>`
}


/** Returns the d20: a wandering monster -- roll it, & off to a random post */
function d20() {
  return `
<button type="button" class="d20" title="A wandering monster!  Roll for a random post" aria-label="Roll a d20: go to a random post">
  <i class="fas fa-dice-d20"></i><span class="rolled" aria-live="polite"></span>
</button>`
}

/** Rolls the d20, when clicked: shows the roll -- then goes to a random post (never this one) */
function roller(btbody) {
  const die = btbody.querySelector('.d20')
  die?.addEventListener('click', () => {
    const here = state.filter_post_url
    const posts = all_posts().filter((p) => (p.type ?? 'post') === 'post' && urlify(p.url) !== here)
    if (!posts.length || die.classList.contains('rolling'))
      return
    const roll = 1 + Math.floor(Math.random() * 20)
    const post = posts[Math.floor(Math.random() * posts.length)]
    die.classList.add('rolling')
    die.querySelector('.rolled').textContent = roll
    setTimeout(() => {
      location.href = urlify(post.url)
    }, reduced() ? 300 : 1100)
  })
}

/** A pen & ink photo shows the real photo on hover -- & on a tap (touch screens have no hover) */
function unveil(btbody) {
  btbody.addEventListener('click', (evt) => {
    const img = evt.target.closest?.('img.ink')
    if (!img || img.closest('a'))
      return
    img.classList.toggle('unveiled')
  })
}


customElements.define('bt-posts', class extends HTMLElement {
  connectedCallback() {
    const posts = [...this.querySelectorAll('bt-post')].map((e) => [e.getAttribute('url'), e.id])
    const first = (state.page * cfg.posts_per_page) + 1
    const level = state.page + 1

    let title = `Level ${level}`
    if (state.filter_tag)
      title = `The #${state.filter_tag} caverns, level ${level}`
    else if (state.filter_cat)
      title = `The lands of ${state.filter_cat}, level ${level}`

    const pg = pager()
    const rambles = all_posts().filter((p) => (p.type ?? 'post') === 'post')
    const newest = rambles[0]?.url
    const areas = posts.map(([url], i) => {
      const post = url2post(url)
      if (!post)
        return null
      return {
        num: first + i,
        title: post.title ?? '',
        href: urlify(post.url),
        statue: pictures(post) >= 2,
        pillars: word_count(post) >= LONG,
        fountain: post.url === newest,
        entryid: cfg.staticman?.enabled ? comments_entryid(post) : '',
      }
    }).filter(Boolean)

    // the secret door leads deeper: a post older than any on this level -- the same one each visit
    // (all_posts() is newest first)
    const here = new Set(posts.map(([url]) => url2post(url)?.url))
    const deeper = rambles.slice(
      1 + Math.max(-1, ...rambles.map((p, i) => (here.has(p.url) ? i : -1))),
    )
    const pick = deeper[hash(posts.map(([url]) => url).join(' ')) % (deeper.length || 1)]
    const secret = pick ? { href: urlify(pick.url), title: pick.title ?? '' } : null

    const map = dungeon_map(areas, { up: pg?.left_url, down: pg?.rite_url, secret })
    const frag = nodes(`
<section class="level">
  <h2>${esc(title)}</h2>
  <figure class="map-plate">
    ${map.svg}
    <figcaption>Map of ${esc(title.replace(/^Level/, 'level'))}.  One square = 10 feet.</figcaption>
    ${map.legend}
  </figure>
  <h2 class="key">Key to ${esc(title.replace(/^Level/, 'level'))}</h2>
  <div class="areas">${posts.map(([url, id], i) => area(url, first + i, id)).join('')}</div>
</section>`)
    const section = frag.firstElementChild
    this.replaceWith(frag)
    void trapdoors(section)
  }
})

/** Returns how many pictures a post has: its featured one & those in its markdown (or html) */
function pictures(post) {
  const body = post.body_raw ?? ''
  return (post.featured ? 1 : 0) + (body.match(/!\[[^\]]*\]\(/g)?.length ?? 0) + (body.match(/<img\b/gi)?.length ?? 0)
}

/**
 * Something stirs below: a post w/ comments gets a trap door in its room.  (One fetch of `comments.json` --
 * the same file `bt-comments` reads -- & only if comments are on)
 */
async function trapdoors(section) {
  const rooms = [...section.querySelectorAll('.room[data-entryid]')]
  if (!rooms.length)
    return
  let all = []
  try {
    const res = await fetch(`${state.top_dir}comments.json`)
    if (res.ok)
      all = comments_parse(await res.text())
    /* eslint-disable-next-line no-empty */ // deno-lint-ignore no-empty
  } catch {}
  const stirring = new Set(all.map((e) => e.path))
  let any = false
  for (const room of rooms) {
    if (stirring.has(room.dataset.entryid)) {
      room.classList.add('stirs')
      any = true
    }
  }
  if (any)
    section.querySelector('.map-legend .trapdoor')?.classList.add('stirs')
}

// (normally inside `<bt-posts>`, which renders them itself)
customElements.define('bt-post', class extends HTMLElement {
  connectedCallback() {
    this.replaceWith(nodes(`<div class="areas">${area(this.getAttribute('url'), 1, this.id)}</div>`))
  }
})


customElements.define('bt-post-full', class extends HTMLElement {
  connectedCallback() {
    const post = url2post(this.getAttribute('url'))
    if (!post)
      return
    const body = markdown_to_html(post.body_raw)

    // the homepage's own content: the module's introduction
    if (post.type === 'homepage') {
      this.replaceWith(nodes(`
<article class="intro">
  <h2>Introduction</h2>
  <div class="post-body">${body}</div>
</article>`))
      highlight_code()
      return
    }

    const is_post = !post.type || post.type === 'post'
    const featured = post.featured
      ? `
    <figure class="plate">
      <img src="${esc(imgurl(post, true, true))}" alt="${esc(post.featuredalt ?? '')}" class="ink">
      ${post.featuredcaption ? `<figcaption>${esc(post.featuredcaption)}</figcaption>` : ''}
    </figure>`
      : ''
    const names = Object.keys(ART).filter((e) => e !== 'castle')
    const art = ART[names[hash(post.url ?? '') % names.length]]

    const frag = nodes(`
<article class="module-page">
  <h1>${esc(post.title)}</h1>
  ${is_post ? stat_block(post) : ''}
  ${featured}
  <div class="post-body">${body}</div>
  <aside class="marginalia" aria-hidden="true">${art}</aside>
  <p class="fin">&#10070; &nbsp; Here ends the ramble &nbsp; &#10070;</p>
  ${comments(post, THY)}
</article>`)
    read_aloud(frag.querySelector('.post-body'))
    for (const img of frag.querySelectorAll('.post-body img:not(.bt-icon)'))
      img.classList.add('ink')
    this.replaceWith(frag)

    highlight_code()
  }
})

/** A post's opening paragraph (just text, & not tiny) becomes a boxed "read aloud" text, w/ a drop cap */
function read_aloud(body) {
  const p = body?.firstElementChild
  if (p?.nodeName !== 'P' || p.querySelector('img') || p.textContent.trim().length < 40)
    return
  p.classList.add('read-aloud')
}


/** Tags: a random encounter table -- the smallest die that covers them (d4 .. d20, else d100) */
function encounter_table(histogram) {
  const rows = Object.entries(vrsort(histogram)).slice(0, 100)
  const die = [4, 6, 8, 10, 12, 20, 100].find((e) => e >= rows.length) ?? 100
  return `
<table class="encounters">
  <thead><tr><th>d${die}</th><th>Encounter</th><th>No. appearing</th></tr></thead>
  <tbody>${rows.map(([tag, cnt], i) => {
    const roll = i === rows.length - 1 && rows.length < die ? `${i + 1}&ndash;${die}` : `${i + 1}`
    return `<tr><td>${roll}</td><td><a href="${esc(state.top_page)}?tags/${esc(tag)}">#${esc(tag)}</a></td><td>${cnt}</td></tr>`
  }).join('')}</tbody>
</table>`
}

customElements.define('bt-histogram', class extends HTMLElement {
  connectedCallback() {
    const tags = !!state.list_tags
    const histogram = JSON.parse(this.getAttribute('histogram') || '{}')
    this.replaceWith(nodes(`
<article class="module-page">
  <h1>${tags ? 'Random encounters' : 'The lands'}</h1>
  ${tags
    ? encounter_table(histogram)
    : `<ul class="index">${Object.entries(vrsort(histogram)).map(([cat, cnt]) => `<li><a href="${esc(state.top_page)}?categories/${esc(cat)}">${esc(cat)}</a> <span class="count">${cnt}</span></li>`).join('')}</ul>`}
</article>`))
  }
})


customElements.define('bt-contact', class extends HTMLElement {
  connectedCallback() {
    this.replaceWith(nodes(`
<article class="module-page contact">
  <h1>Send a raven</h1>
  ${contact_form().replace(/placeholder="Your (\w+)"/g, (_, word) => `placeholder="${esc(thy(word))}"`)}
</article>`))
  }
})
