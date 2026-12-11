#!/usr/bin/env -S deno run --no-lock --allow-read=. --allow-write=. --allow-run=deno
/* eslint-disable no-console */
// blogtini -- (c) 2022-2026 Tracey Jaquith -- MIT license: https://blogtini.com/LICENSE
/*
  Self-hosts a site's esm.sh-style imports (default: https://esm.archive.org/) into ./vendor/ --
  *browser* builds -- & writes vendor/importmap.json, which points a browser at them (eg: offline).
  For any repo of local JS + such imports.  Run from the top of the repo (the dir you serve), eg:
    ../blogtini/bin/vendor.js --inject        # vendor, & put the map in every .html file
    ../blogtini/bin/vendor.js --uninject      # take it back out (before you commit!)
    ../blogtini/bin/vendor.js --skip=gh/me/mylib@  --host=esm.archive.org,esm.sh  --base=/mysite/
  W/o --inject: paste vendor/importmap.json into a page's <script type=importmap>, before any module script.
  Reruns reuse what's in vendor/, so they work offline.

  Options:
    --host=a,b        hosts to vendor (default: esm.archive.org)
    --skip=re         don't vendor urls matching this regex (they're mapped to themselves: stay online)
    --base=/p/        url path the repo is served at (default: /)
    --inject[=a,b]    also write the map into these .html files (default: every .html / .htm)
    --uninject[=a,b]  just remove an injected map from these files (default: every .html / .htm)
    --clean           empty vendor/ first

  --inject writes `<script type=importmap data-vendor>{...}</script>`
    - right after `<head>` -- same line (else after `<!DOCTYPE>`, else its own top line)
    - a blogtini post/page (front matter): its own top line, above the `---`.  Or, if the file already
      starts w/ an html line (eg: `bin/build --seo`'s head line), the end of that line -- since only
      one html line may come before the front matter.  `bin/build.js` ignores it.

  Why not `deno check --vendor`?  esm.sh picks its build target from the User-Agent, & deno can't
  change its UA, so it gets `denonext` builds.  It also follows `x-typescript-types` headers, so it
  fetches .d.ts files, not the runtime JS.  So here: a deno import map adds `?target=es2022` to each
  import, & `deno install --entrypoint` fetches the code.  Deno only (it runs `deno install` & `deno info`).

  The browser map is mostly 2 prefix rules per host:
    imports  https://HOST/   => /vendor/HOST/         our own imports
    scopes   /vendor/HOST/: { / => /vendor/HOST/ }    esm.sh files import each other root-relative,
                                                      eg: "/showdown@2.1.0/es2022/showdown.mjs"
                            { /vendor/ => /vendor/ }  but their relative imports are already right
  plus exact entries for the "stubs": urls w/ a query or w/o an extension, eg: `lit@3.2.1?target=es2022`.
  A static server drops queries, & `lit@3.2.1` can't be both a file & a dir, so Deno saves those as
  `#lit@3.2.1_9185a.js`: '#' + 1st 20 chars of the last path segment (less .js) + '_' +
  5 hex chars of sha256(segment?query).
*/

const opts = Object.fromEntries(Deno.args.map((arg) => arg.replace(/^--/, '').split(/=(.*)/s)))
const HOSTS = (opts.host ?? 'esm.archive.org').split(',')
const SKIP = opts.skip ? new RegExp(opts.skip) : null
const BASE = (opts.base ?? '/').replace(/\/*$/, '/')
const TARGET = 'es2022'
const VENDOR = 'vendor'
const SKIP_DIRS = new Set([VENDOR, 'node_modules', 'out'])

const esc = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const URL_RE = new RegExp(`https://(?:${HOSTS.map(esc).join('|')})/[^'"\`\\s)]+`, 'g')
const vendored = (url) => HOSTS.includes(new URL(url).host)

const MAP_TAG = '<script type=importmap data-vendor>'

/** every file under dir (w/o vendor/, node_modules/, dot dirs, ...) */
async function* walk(dir) {
  for await (const ent of Deno.readDir(dir)) {
    const path = dir === '.' ? ent.name : `${dir}/${ent.name}`
    if (ent.isDirectory) {
      if (!SKIP_DIRS.has(ent.name) && !ent.name.startsWith('.')) yield* walk(path)
    } else if (ent.isFile) {
      yield path
    }
  }
}

/** every url on HOSTS in .js & .html files */
async function find_urls() {
  const urls = new Set()
  for await (const path of walk('.')) {
    if (!/\.(m?js|html?)$/.test(path)) continue
    for (const [url] of (await Deno.readTextFile(path)).matchAll(URL_RE)) {
      if (!url.includes('${')) urls.add(url)
    }
  }
  return urls
}

/** the .html files an option names (`--inject=a.html,b/index.html`) -- or all of them */
async function html_files(val) {
  if (val) return val.split(',')
  const files = []
  for await (const path of walk('.')) if (/\.html?$/.test(path)) files.push(path)
  return files.sort()
}

/** text w/o an injected map: its own top line, or right after `<head>` / at the end of line 1 */
const uninject = (text) => text
  .replace(new RegExp(`^${esc(MAP_TAG)}.*?</script>\n`), '')
  .replace(new RegExp(`${esc(MAP_TAG)}.*?</script>`), '')

/** text w/ the map tag injected -- see the top comment for where */
function inject(text0, tag) {
  const text = uninject(text0)
  const [a = '', b = ''] = text.split('\n', 2).map((e) => e.trim())
  if (a === '---') return `${tag}\n${text}`
  if (a.startsWith('<') && b === '---') return text.replace('\n', `${tag}\n`)
  for (const re of [/<head\b[^>]*>/i, /<!DOCTYPE[^>]*>/i]) {
    const m = text.match(re)
    if (m) return text.replace(m[0], `${m[0]}${tag}`) // same line: so uninject is exact
  }
  return `${tag}\n${text}`
}

/** rewrites each file w/ change(text) -- returns how many changed */
async function rewrite(files, change) {
  let n = 0
  const utf8 = new TextDecoder('utf-8', { fatal: true })
  for (const path of files) {
    let text
    try {
      text = utf8.decode(await Deno.readFile(path))
    } catch {
      console.warn('skipping, not utf-8:', path) // eg: an old latin-1 page -- rewriting would mangle it
      continue
    }
    const text2 = change(text)
    if (text2 !== text) {
      await Deno.writeTextFile(path, text2)
      n += 1
    }
  }
  return n
}

if ('uninject' in opts) {
  console.log(`map removed from ${await rewrite(await html_files(opts.uninject), uninject)} files`)
  Deno.exit(0)
}

function with_target(url) {
  const u = new URL(url)
  if (!u.searchParams.has('target')) u.searchParams.set('target', TARGET)
  return u.href
}

async function sha256_hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** is this url saved under a hashed name? */
const is_stub = (url) => {
  const u = new URL(url)
  return u.search !== '' || !/\.m?js$/.test(u.pathname)
}

/** url => its vendored copy: file path & web path, eg: /vendor/esm.archive.org/%23lit@3.2.1_9185a.js */
async function local_path(url) {
  const u = new URL(url)
  const segs = u.pathname.split('/')
  const last = segs.pop() ?? ''
  let name = last
  if (is_stub(url)) {
    const query = u.search.slice(1)
    const hash = (await sha256_hex(query ? `${last}?${query}` : last)).slice(0, 5)
    name = `#${last.replace(/\.m?js$/, '').slice(0, 20)}_${hash}.js`
  }
  const dir = `${VENDOR}/${u.host}${segs.join('/')}`
  return { file: `${dir}/${name}`, web: `${BASE}${dir}/${name.replace('#', '%23')}` }
}

async function deno(...args) {
  const out = await new Deno.Command('deno', { args, stderr: 'inherit' }).output()
  if (!out.success) throw Error(`deno ${args.join(' ')} failed`)
  return new TextDecoder().decode(out.stdout)
}

const found = [...await find_urls()].sort()
const skipped = found.filter((url) => SKIP?.test(url))
const urls = found.filter((url) => !SKIP?.test(url))

// a throwaway entry point that imports everything, w/ a deno import map that adds ?target=
if ('clean' in opts) await Deno.remove(VENDOR, { recursive: true }).catch(() => {})
await Deno.mkdir(VENDOR, { recursive: true })
const entry = `${VENDOR}/.entry.js`
const deno_map = `${VENDOR}/.importmap-deno.json`
await Deno.writeTextFile(entry, urls.map((url) => `import '${url}'\n`).join(''))
await Deno.writeTextFile(deno_map, JSON.stringify({
  imports: Object.fromEntries(urls.map((url) => [url, with_target(url)])),
}, null, 2))

const flags = ['--no-lock', '--vendor', '--allow-import', `--import-map=${deno_map}`]
await deno('install', ...flags, '--entrypoint', entry)
const info = JSON.parse(await deno('info', ...flags, '--json', entry))
const redirects = info.redirects ?? {}

// the browser import map
const imports = {}
const scopes = {}
for (const host of HOSTS) {
  imports[`https://${host}/`] = `${BASE}${VENDOR}/${host}/`
  scopes[`${BASE}${VENDOR}/${host}/`] = {
    '/': `${BASE}${VENDOR}/${host}/`,
    [`${BASE}${VENDOR}/`]: `${BASE}${VENDOR}/`, // relative imports (`./css-tag.mjs`) stay put
  }
}
for (const url of skipped) imports[url] = url

const missing = []
/** web path of url's vendored copy (following redirects) -- or null if the prefix rules cover key */
const stub_path = async (key, url0) => {
  let url = url0
  while (redirects[url]) url = redirects[url]
  if (!is_stub(url) && !is_stub(new URL(key, url).href)) return null
  const { file, web } = await local_path(url)
  try {
    await Deno.stat(file)
    return web
  } catch {
    missing.push(url)
    return null
  }
}
for (const url of urls) {
  const web = await stub_path(url, with_target(url))
  if (web) imports[url] = web
}
// root-relative imports between vendored files, eg: `import "/lit-html@^3.2.0?target=es2022"`
for (const mod of info.modules) {
  if (!mod.specifier.startsWith('https://') || !vendored(mod.specifier)) continue
  const { host } = new URL(mod.specifier)
  for (const dep of mod.dependencies ?? []) {
    if (!dep.specifier.startsWith('/') || !dep.code?.specifier) continue
    if (/\.d\.m?ts$/.test(dep.code.specifier)) continue
    const web = await stub_path(dep.specifier, dep.code.specifier)
    if (web) scopes[`${BASE}${VENDOR}/${host}/`][dep.specifier] = web
  }
}

await Deno.remove(entry)
await Deno.remove(deno_map)
await Deno.writeTextFile(`${VENDOR}/importmap.json`, JSON.stringify({ imports, scopes }, null, 2))
const n = [imports, ...Object.values(scopes)].reduce((sum, map) => sum + Object.keys(map).length, 0)
console.log(`${urls.length} imports vendored, ${n} import map entries => ${VENDOR}/importmap.json`)
if (missing.length) console.warn('xxx not found in vendor/:', [...new Set(missing)])

if ('inject' in opts) {
  const tag = `${MAP_TAG}${JSON.stringify({ imports, scopes })}</script>`
  const files = await html_files(opts.inject)
  console.log(`map injected into ${await rewrite(files, (text) => inject(text, tag))} files`)
}
