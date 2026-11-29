// Unit tests for js/text.js -- shared by the browser & the build.  Run: deno task test
import { assert, assertEquals, assertMatch, assertNotMatch } from 'https://esm.archive.org/jsr/@std/assert@1'
import {
  markdown_parse, markdown_to_html, summarize_markdown, friendly_truncate,
  homepage_markdown, vrsort, SKIP_DIRS, has_front_matter, page_links,
} from '../js/text.js'


Deno.test('markdown_parse: front matter & body', () => {
  const [fm, body] = markdown_parse('---\ntitle: Pie\ndate: 2026-01-15\ntags:\n  - baking\n---\nIt was *good*.\n')
  assertEquals(fm.title, 'Pie')
  assertEquals(fm.tags, ['baking'])
  assertEquals(body.trim(), 'It was *good*.')
})

Deno.test('markdown_parse: skips the build\'s head line, before the front matter', () => {
  const [fm, body] = markdown_parse('<!DOCTYPE html><title>Pie</title>\n---\ntitle: Pie\n---\nyum\n')
  assertEquals(fm.title, 'Pie')
  assertEquals(body.trim(), 'yum')
})

Deno.test('markdown_parse: a `---` in the body stays in the body', () => {
  const [, body] = markdown_parse('---\ntitle: x\n---\nabove\n---\nbelow\n')
  assertMatch(body, /above\n---\nbelow/)
})

Deno.test('markdown_parse: a duplicate key -- the last one wins (no throw)', () => {
  const [fm] = markdown_parse('---\ntitle: one\ntitle: two\n---\n')
  assertEquals(fm.title, 'two')
})

Deno.test('markdown_parse: unparseable front matter => [undefined, undefined]', () => {
  assertEquals(markdown_parse('---\ntitle: [unclosed\n---\nbody\n'), [undefined, undefined])
})

Deno.test('markdown_to_html: markdown, tables & youtube shortcodes', () => {
  assertMatch(markdown_to_html('*hi*'), /<em>hi<\/em>/)
  assertMatch(markdown_to_html('| a |\n|---|\n| 1 |'), /<table>/)
  assertMatch(markdown_to_html('{{< youtube abc123 >}}'), /youtube\.com\/embed\/abc123/)
})

Deno.test('markdown_to_html: a picture alone in its paragraph is a photo (full width, or #half etc)', () => {
  assertMatch(markdown_to_html('![a pie](pie.jpg)'), /<img class="bt-photo" src="pie\.jpg" alt="a pie"/)
  assertMatch(markdown_to_html('[![a pie](pie.jpg)](pie/)'), /<a href="pie\/"><img class="bt-photo" src="pie\.jpg"/)
  // a size: the fragment comes off the url
  assertMatch(markdown_to_html('![a pie](pie.jpg#half)'), /<img class="bt-photo size-half" src="pie\.jpg"/)
  assertMatch(markdown_to_html('![a pie](pie.jpg#two-thirds)'), /class="bt-photo size-two-thirds" src="pie\.jpg"/)
  // not ours: other fragments stay
  assertMatch(markdown_to_html('![a pie](pie.jpg#top)'), /<img class="bt-photo" src="pie\.jpg#top"/)
  // left alone: in a line of text, or w/ its own width or class
  assertNotMatch(markdown_to_html('a pie ![a pie](pie.jpg) for you'), /bt-photo/)
  assertNotMatch(markdown_to_html('<img src="pie.jpg" width="300" height="200">'), /bt-photo/)
  assertNotMatch(markdown_to_html('<img src="pie.jpg" class="mine">'), /bt-photo/)
})

Deno.test('markdown_to_html: #icon & #2em -- a picture sized like text, inline', () => {
  const htm = markdown_to_html('Made w/ ![blogtini](icon.svg#icon) blogtini')
  assertMatch(htm, /<img class="bt-icon" style="height: 1\.2em; width: auto; vertical-align: -0\.25em; aspect-ratio: auto 1 \/ 1" src="icon\.svg"/)
  assertMatch(markdown_to_html('big ![b](icon.svg#2em) icon'), /class="bt-icon" style="height: 2em;[^"]*" src="icon\.svg"/)
  assertMatch(markdown_to_html('half ![b](icon.svg#1.5em) icon'), /style="height: 1\.5em;/)
  // alone on its line: still an icon -- not a full width photo
  const alone = markdown_to_html('![blogtini](icon.svg#icon)')
  assertMatch(alone, /class="bt-icon"/)
  assertNotMatch(alone, /bt-photo/)
  // not ours: other fragments, & pictures w/ their own class or style
  assertNotMatch(markdown_to_html('a ![x](x.jpg#top) b'), /bt-icon/)
  assertNotMatch(markdown_to_html('<img src="x.svg#icon" class="mine">'), /bt-icon/)
})

Deno.test('markdown_to_html: pictures after the first 4 lazy load; all decode async', () => {
  const htm = markdown_to_html([1, 2, 3, 4, 5, 6].map((n) => `![${n}](p${n}.jpg)`).join('\n\n'))
  const imgs = htm.match(/<img [^>]*>/g)
  assertEquals(imgs.length, 6)
  imgs.forEach((img, i) => {
    assertMatch(img, /decoding="async"/)
    if (i < 4) assertNotMatch(img, /loading=/)
    else assertMatch(img, /loading="lazy"/)
  })
  // its own `loading`: left as is
  const own = markdown_to_html(`${'![x](x.jpg)\n\n'.repeat(4)}<img src="y.jpg" loading="eager">`)
  assertMatch(own, /src="y\.jpg" loading="eager">/)
})

Deno.test('summarize_markdown: the 1st paragraph, & no longer than maxlen (+ "...")', () => {
  const s = summarize_markdown('First para here.\n\nSecond para.')
  assertMatch(s, /First para here/)
  assertNotMatch(s, /Second/)
  assert(summarize_markdown(`${'word '.repeat(200)}`, 50).length <= 50 + '<p>...'.length)
})

Deno.test('friendly_truncate: cuts at a space, w/ "..."', () => {
  assertEquals(friendly_truncate('short', 10), 'short')
  assertEquals(friendly_truncate('hello there world', 13), 'hello there...')
  assertEquals(friendly_truncate('abcdefghij', 5), 'abc..') // no space: a hard cut
  assertEquals(friendly_truncate('🌱🌱🌱🌱', 4), '🌱🌱🌱🌱') // counts characters, not bytes
})

Deno.test('homepage_markdown: whatever is inside <body>', () => {
  assertEquals(homepage_markdown('<html><head><title>x</title></head><body class="homepage">\n# Hi\n</body></html>'), '# Hi')
  assertEquals(homepage_markdown('no body here'), undefined)
})

Deno.test('vrsort: by value, biggest first', () => {
  assertEquals(Object.keys(vrsort({ a: 1, b: 3, c: 2 })), ['b', 'c', 'a'])
})

Deno.test('SKIP_DIRS: dirs that are never posts', () => {
  for (const dir of ['theme', 'js', 'img', 'test', 'research', 'preview'])
    assert(SKIP_DIRS.has(dir), dir)
})

Deno.test('has_front_matter: `---` on the top line -- or the 2nd, after an html line', () => {
  assert(has_front_matter('---\ntitle: x\n---\nhi'))
  assert(has_front_matter('<!DOCTYPE html><title>x</title>\n---\ntitle: x\n---\nhi'))
  assert(!has_front_matter('<!DOCTYPE html>\n<html>\n<body>hi</body>'))
  assert(!has_front_matter('# just markdown'))
  assert(!has_front_matter(null))
})

Deno.test('page_links: a page\'s links to this site\'s posts & pages -- full urls, de-duped', () => {
  const top = 'https://example.com/blog/'
  const page = `
[pie](2026-01-pie/) [pie again](./2026-01-pie/index.html) [cake](https://example.com/blog/2026-02-cake)
<a href="about/">About</a> <a href='notes.md'>notes</a>
[tags](?tags/pie) [top](#top) [home](./) [mail](mailto:me@example.com) [elsewhere](https://other.com/x/)
[up & out](../other/) ![a picture](img/pie.jpg) [a pdf](files/menu.pdf) [theme](theme/x/) [draft](_drafts/x/)
`
  assertEquals(page_links(page, top, top), [
    'https://example.com/blog/2026-01-pie/', 'https://example.com/blog/2026-02-cake/',
    'https://example.com/blog/about/', 'https://example.com/blog/notes.md',
  ])
  // relative links are from the page they're on
  assertEquals(page_links('[cake](../2026-02-cake/)', `${top}2026-01-pie/`, top),
               ['https://example.com/blog/2026-02-cake/'])
})
