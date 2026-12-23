/*
  Runes & Rambles -- a dungeon level's map, made from its posts.  Pure: no DOM, no blogtini -- so it can be
  tried (& tested) anywhere, eg: in Deno.
*/

// map: a grid square's size (svg units) & each room's slot, in squares
const SQ = 10
const SLOT_W = 12
const SLOT_H = 10

/** Returns a simple string hash: a non-negative int */
function hash(str) {
  let h = 0
  for (const c of str)
    h = ((h * 31) + c.charCodeAt(0)) >>> 0
  return h
}

/** Returns a seeded random number maker: each call, the next number in 0 .. 1 (mulberry32) */
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Returns a random int in lo .. hi (inclusive) */
function int(rnd, lo, hi) {
  return lo + Math.floor(rnd() * (hi - lo + 1))
}

/** Returns text, safe to put in svg/html */
function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}


/**
 * Returns a map symbol, centered in a square at (x, y) -- svg units.  (The classic modules' little vocabulary)
 * @param {string} kind  statue, pillar, fountain, trapdoor, stairs, door, secret
 */
function symbol(kind, x, y) {
  const c = SQ / 2
  switch (kind) {
    case 'statue': {
      const pts = [...Array(10).keys()].map((i) => {
        const r = i % 2 ? 1.6 : 4
        const a = (Math.PI / 5) * i - (Math.PI / 2)
        return `${(x + c + (r * Math.cos(a))).toFixed(1)},${(y + c + (r * Math.sin(a))).toFixed(1)}`
      })
      return `<polygon points="${pts.join(' ')}" class="sym fill"/>`
    }
    case 'pillar':
      return `<circle cx="${x + c}" cy="${y + c}" r="1.8" class="sym fill"/>`
    case 'fountain':
      return `<circle cx="${x + c}" cy="${y + c}" r="3.6" class="sym"/><circle cx="${x + c}" cy="${y + c}" r="1.1" class="sym fill"/>`
    case 'trapdoor':
      return `<path d="M${x + 1.5} ${y + 1.5}h7v7h-7z M${x + 1.5} ${y + 1.5}l7 7 M${x + 8.5} ${y + 1.5}l-7 7" class="sym"/>`
    case 'stairs':
      return `<rect x="${x}" y="${y}" width="${SQ}" height="${SQ}" class="floor"/><path d="${[2, 4, 6, 8].map((d) => `M${x} ${y + d}H${x + SQ}`).join('')}" class="sym"/>`
    case 'door':
      return `<rect x="${x + 2}" y="${y + 3.5}" width="6" height="3" class="sym door"/>`
    case 'secret':
      return `<text x="${x + c}" y="${y + c}" class="secret">S</text>`
    default:
      return ''
  }
}

// the legend's lines, in order: [kind, label]
const LEGEND = [
  ['door', 'Door'],
  ['secret', 'Secret door'],
  ['stairs', 'Stairs, to another level'],
  ['statue', 'Statue: a ramble w/ many pictures'],
  ['pillar', 'Pillars: a long ramble'],
  ['trapdoor', 'Trap door: something stirs below (comments)'],
  ['fountain', 'Fountain: the newest ramble'],
]

/**
 * Returns a dungeon level's map: an svg of blue graph paper, each post a numbered room (a link to it), joined
 * in order by corridors (w/ doors) -- a stair up (to the prior page) or the entrance, & a stair down (to the next
 * page).  Here & there: a secret door to a hidden alcove, & map symbols that say something about a post.  Made from
 * the posts' urls: the same map each visit -- & a new post, a new level.
 *
 * @param {object[]} areas  [{ num, title, href, statue, pillars, fountain, entryid }] -- the symbols: booleans.
 *   `entryid`: the post's comments id -- its room gets a hidden trap door, shown (by the theme) if it has comments
 * @param {object} stairs  { up, down } -- hrefs, if any.  & `secret`: { href, title } -- where the alcove leads
 * @returns {{ svg: string, legend: string }}  the map -- & its legend (html), of the symbols it has
 */
function dungeon_map(areas, stairs = {}) {
  const n = areas.length
  if (!n)
    return { svg: '', legend: '' }
  const rnd = rng(hash(areas.map((e) => e.href).join(' ')))
  const cols = Math.min(n, Math.max(2, Math.round(Math.sqrt(n * 2))))
  const rows = Math.ceil(n / cols)
  const W = (cols * SLOT_W) + 2
  const H = (rows * SLOT_H) + 2

  // each room in its own slot (so none overlap), back & forth across the rows
  const rooms = areas.map((area, i) => {
    const r = Math.floor(i / cols)
    const c = r % 2 ? cols - 1 - (i % cols) : i % cols
    const w = int(rnd, 4, SLOT_W - 4)
    const h = int(rnd, 3, SLOT_H - 4)
    const x = 1 + (c * SLOT_W) + int(rnd, 1, SLOT_W - 1 - w)
    const y = 1 + (r * SLOT_H) + int(rnd, 1, SLOT_H - 1 - h)
    return {
      ...area,
      x, y, w, h,
      cx: x + Math.floor(w / 2),
      cy: y + Math.floor(h / 2),
      cut: w >= 5 && h >= 5 && rnd() < 0.35,
    }
  })

  // corridors, a square wide: each room to the next -- an L, one way or the other
  const halls = []
  const across = (x1, x2, y) => halls.push([Math.min(x1, x2), y, Math.abs(x2 - x1) + 1, 1])
  const down = (y1, y2, x) => halls.push([x, Math.min(y1, y2), 1, Math.abs(y2 - y1) + 1])
  const join = (a, b) => {
    if (rnd() < 0.5) {
      across(a.cx, b.cx, a.cy)
      down(a.cy, b.cy, b.cx)
    } else {
      down(a.cy, b.cy, a.cx)
      across(a.cx, b.cx, b.cy)
    }
  }
  for (let i = 1; i < n; i++)
    join(rooms[i - 1], rooms[i])
  // & a loop or two: a room to its neighbor in the next row
  for (let i = 0; i < n; i++) {
    const below = rooms.find(
      (e, j) => j > i + 1 && Math.abs(e.cx - rooms[i].cx) < SLOT_W && e.y > rooms[i].y + 2,
    )
    if (below && rnd() < 0.3)
      join(rooms[i], below)
  }
  // the way in: from the top edge, down to room 1
  down(0, rooms[0].cy, rooms[0].cx)

  const px = (v) => v * SQ
  const floor = (room) => {
    const [x1, y1, x2, y2] = [px(room.x), px(room.y), px(room.x + room.w), px(room.y + room.h)]
    if (!room.cut)
      return `<rect x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" class="floor"/>`
    // corners cut off: an octagon
    return `<polygon points="${x1 + SQ},${y1} ${x2 - SQ},${y1} ${x2},${y1 + SQ} ${x2},${y2 - SQ} ${x2 - SQ},${y2} ${x1 + SQ},${y2} ${x1},${y2 - SQ} ${x1},${y1 + SQ}" class="floor"/>`
  }
  const used = new Set()
  const at = (kind, x, y) => {
    used.add(kind)
    return symbol(kind, px(x), px(y))
  }

  // doors: wherever a corridor goes thru a room's wall -- drawn on the wall, across the corridor
  const doors = new Map()
  for (const [hx, hy, hw, hh] of halls) {
    for (const room of rooms) {
      if (hh === 1 && hw > 1 && hy >= room.y && hy < room.y + room.h) {
        for (const wall of [room.x, room.x + room.w]) {
          if (hx < wall && hx + hw > wall)
            doors.set(`${wall},${hy},v`, [wall - 0.5, hy, true])
        }
      }
      if (hw === 1 && hh > 1 && hx >= room.x && hx < room.x + room.w) {
        for (const wall of [room.y, room.y + room.h]) {
          if (hy < wall && hy + hh > wall)
            doors.set(`${hx},${wall},h`, [hx, wall - 0.5, false])
        }
      }
    }
  }
  const door_svg = [...doors.values()].map(([x, y, upright]) => {
    used.add('door')
    const [cx, cy] = [px(x) + (SQ / 2), px(y) + (SQ / 2)]
    return `<g transform="rotate(${upright ? 90 : 0} ${cx} ${cy})">${symbol('door', px(x), px(y))}</g>`
  }).join('')

  // a secret door, to a hidden alcove (2 x 2 squares), off one room -- where there's room for it, touching nothing
  const taken = new Set()
  const take = (x, y, w, h) => {
    for (let i = x; i < x + w; i++)
      for (let j = y; j < y + h; j++) taken.add(`${i},${j}`)
  }
  for (const room of rooms) take(room.x, room.y, room.w, room.h)
  for (const [x, y, w, h] of halls) take(x, y, w, h)
  const free = (x, y, w, h) => {
    if (x < 1 || y < 1 || x + w > W - 1 || y + h > H - 1)
      return false
    for (let i = x; i < x + w; i++) {
      for (let j = y; j < y + h; j++)
        if (taken.has(`${i},${j}`)) return false
    }
    return true
  }
  let alcove = null
  const start = int(rnd, 0, n - 1)
  for (let k = 0; k < n && !alcove && stairs.secret; k++) {
    const room = rooms[(start + k) % n]
    // [passage x, y, alcove x, y, wall: the S's square] -- right, left, below, above
    const sides = [
      [room.x + room.w, room.cy, room.x + room.w + 1, room.cy - 1],
      [room.x - 1, room.cy, room.x - 3, room.cy - 1],
      [room.cx, room.y + room.h, room.cx - 1, room.y + room.h + 1],
      [room.cx, room.y - 1, room.cx - 1, room.y - 3],
    ]
    for (const [sx, sy, ax, ay] of sides) {
      // (the alcove & a square of rock all around it -- & the passage)
      if (free(ax - 1, ay - 1, 4, 4) && free(sx, sy, 1, 1)) {
        alcove = { sx, sy, ax, ay }
        break
      }
    }
  }
  const alcove_svg = alcove
    ? `
  <a href="${esc(stairs.secret.href)}" class="alcove"><title>A secret door!  It leads to: ${esc(stairs.secret.title)}</title>
    <rect x="${px(alcove.sx)}" y="${px(alcove.sy)}" width="${SQ}" height="${SQ}" class="floor"/>
    <rect x="${px(alcove.ax)}" y="${px(alcove.ay)}" width="${px(2)}" height="${px(2)}" class="floor"/>
    ${at('secret', alcove.sx, alcove.sy)}
  </a>`
    : ''

  // each room's symbols, in its corners -- one square in, for a room w/ its corners cut off
  const room_svg = (room) => {
    const k = room.cut ? 1 : 0
    const [x1, y1, x2, y2] = [room.x + k, room.y, room.x + room.w - 1 - k, room.y + room.h - 1]
    let s = ''
    if (room.statue) s += at('statue', x1, y1)
    if (room.fountain) s += at('fountain', x2, y1)
    if (room.pillars) {
      const spots = room.w >= 5 && room.h >= 4
        ? [
          [room.x + 1, room.y + 1],
          [room.x + room.w - 2, room.y + 1],
          [room.x + 1, y2 - 1], [room.x + room.w - 2, y2 - 1],
        ]
        : [[x1 + 1, y1], [x2 - 1, y1]]
      s += spots.map(([x, y]) => at('pillar', x, y)).join('')
    }
    if (room.entryid)
      s += `<g class="trapdoor">${symbol('trapdoor', px(x1), px(y2))}</g>`
    return s
  }

  const last = rooms[n - 1]
  const steps = (x, y, href, label) => `<a href="${esc(href)}" class="stairs"><title>${esc(label)}</title>${at('stairs', x, y)}</a>`
  const lk = last.cut ? 1 : 0

  const svg = `
<svg class="dungeon-map" viewBox="0 0 ${px(W)} ${px(H)}" role="img" aria-label="A map of this level: ${n} area${n === 1 ? '' : 's'}">
  <rect width="${px(W)}" height="${px(H)}" class="rock"/>
  ${halls.map(([x, y, w, h]) => `<rect x="${px(x)}" y="${px(y)}" width="${px(w)}" height="${px(h)}" class="floor"/>`).join('')}
  ${alcove_svg}
  ${rooms.map((room) => `
  <a href="${esc(room.href)}" class="room" ${room.entryid ? `data-entryid="${esc(room.entryid)}"` : ''}><title>${room.num}. ${esc(room.title)}</title>
    ${floor(room)}
    ${room_svg(room)}
    <text x="${px(room.x + (room.w / 2))}" y="${px(room.y + (room.h / 2))}" class="num">${room.num}</text>
  </a>`).join('')}
  ${door_svg}
  ${stairs.up ? steps(rooms[0].cx, 0, stairs.up, 'Stairs up, to the level above') : ''}
  ${stairs.down ? steps(last.x + last.w - 1 - lk, last.y + last.h - 1, stairs.down, 'Stairs down, to the next level') : ''}
</svg>`

  // the legend: just the symbols this map has.  (Trap doors: hidden, til the theme finds a post w/ comments)
  if (rooms.some((e) => e.entryid))
    used.add('trapdoor')
  const legend = `
<ul class="map-legend">${LEGEND.filter(([kind]) => used.has(kind)).map(([kind, label]) => `
  <li class="${kind}"><svg viewBox="-4 -4 ${SQ + 8} ${SQ + 8}" aria-hidden="true"><rect x="-4" y="-4" width="${SQ + 8}" height="${SQ + 8}" class="rock"/><rect width="${SQ}" height="${SQ}" class="floor"/>${symbol(kind, 0, 0)}</svg> ${esc(label)}</li>`).join('')}
</ul>`
  return { svg, legend }
}

export { dungeon_map, hash }
