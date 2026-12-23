/*
  Runes & Rambles -- its pen & ink line art: original svgs, drawn in code.  Black ink (`currentColor`) on the
  page's paper; shading is crosshatching (the `#rr-hatch` & `#rr-cross` patterns, in `DEFS` -- written once per
  page, by `<bt-body>`).

  More art: add an entry to `ART` -- eg: a pen drawing, traced to svg: `{ name, svg }` w/ its own viewBox.
  A post's margin gets one of them, picked from its url (so the same one each visit).
*/

/** The shared svg bits: hatch patterns -- & the ink filter, that makes a photo a stippled pen drawing */
const DEFS = `
<svg class="rr-defs" width="0" height="0" aria-hidden="true" focusable="false">
  <defs>
    <pattern id="rr-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <path d="M0 0V4" class="hatch-line"/>
    </pattern>
    <pattern id="rr-cross" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <path d="M0 0V4M0 0H4" class="hatch-line"/>
    </pattern>
    <pattern id="rr-grid" width="10" height="10" patternUnits="userSpaceOnUse">
      <rect width="10" height="10" class="grid-floor"/>
      <path d="M10 0V10H0" class="grid-line"/>
    </pattern>
    <!-- a photo => a pen drawing: gray, more contrast, then each pixel black or white.  (W/ a little noise mixed
         in first, so mid tones become a stipple of dots, instead of flat black or white) -->
    <!-- (just the picture's own box: else the noise spills past its edges) -->
    <filter id="rr-ink" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix" result="gray"
        values="0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 1 0"/>
      <feComponentTransfer in="gray" result="contrast">
        <feFuncR type="linear" slope="1.2" intercept="0.18"/>
        <feFuncG type="linear" slope="1.2" intercept="0.18"/>
        <feFuncB type="linear" slope="1.2" intercept="0.18"/>
      </feComponentTransfer>
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="1" seed="7" result="noise"/>
      <feColorMatrix in="noise" type="matrix" result="grain"
        values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1"/>
      <feComposite in="contrast" in2="grain" operator="arithmetic" k1="0" k2="1" k3="0.9" k4="-0.45"/>
      <feComponentTransfer>
        <feFuncR type="discrete" tableValues="0 1"/>
        <feFuncG type="discrete" tableValues="0 1"/>
        <feFuncB type="discrete" tableValues="0 1"/>
      </feComponentTransfer>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
  </defs>
</svg>`

const range = (n) => [...Array(n).keys()]

/** Returns a path's `d` for a crenellated top edge: merlons (the raised bits) `w` wide, gaps `gap` wide */
function battlements(x1, x2, y, up, w = 12, gap = 8) {
  let d = `M${x1} ${y}`
  for (let x = x1; x < x2; x += w + gap) {
    const right = Math.min(x + w, x2)
    d += `V${y - up}H${right}V${y}`
    if (right < x2) d += `H${Math.min(right + gap, x2)}`
  }
  return d
}

/** Returns stone courses: staggered rows of joints, inside a box */
function stones(x1, y1, x2, y2, row = 10, len = 18) {
  let d = ''
  for (let y = y1 + row, i = 0; y < y2; y += row, i++)
    d += `M${x1} ${y}H${x2}`
  for (let y = y1, i = 0; y < y2; y += row, i++) {
    for (let x = x1 + ((i % 2) * len) / 2 + len; x < x2; x += len)
      d += `M${x} ${y}V${Math.min(y + row, y2)}`
  }
  return d
}

/** Returns a little archer, in a gap in the battlements -- head & shoulders, bow drawn */
function archer(x, y, flip = false) {
  return `
  <g transform="translate(${x} ${y}) scale(${flip ? -1 : 1} 1)" class="figure">
    <circle cx="0" cy="-15" r="3.6" class="ink"/>
    <path d="M-2 -18 L1 -23 L3 -18Z" class="ink"/>
    <path d="M-5 0 C-5 -8 -4 -11 0 -11 C4 -11 6 -8 6 0Z" class="ink"/>
    <path d="M3 -10 L13 -12" class="line"/>
    <path d="M12 -26 C20 -19 20 -5 12 2" class="line"/>
    <path d="M12 -26 L5 -12 L12 2" class="thin"/>
    <path d="M5 -12 H24 M21 -14 L24 -12 L21 -10" class="thin"/>
  </g>`
}

/** A castle wall w/ a gate, a tower -- & archers on the wall */
function castle() {
  return `
<svg viewBox="0 0 240 150" class="art castle">
  <path d="M2 140 H238" class="line"/>
  <path d="${battlements(14, 176, 62, 12)} V140 H14Z" class="paper line"/>
  <path d="${stones(14, 62, 176, 140)}" class="thin"/>
  <path d="M78 140 V112 A17 17 0 0 1 112 112 V140Z" class="paper line"/>
  <path d="M78 140 V112 A17 17 0 0 1 112 112 V140Z" fill="url(#rr-cross)"/>
  <path d="M84 104 V140 M90 98 V140 M96 96 V140 M102 98 V140 M108 104 V140 M79 116 H111 M79 126 H111" class="thin"/>
  ${archer(36, 62)} ${archer(124, 62)}
  <path d="${battlements(168, 222, 30, 12, 10, 7)} V140 H168Z" class="paper line"/>
  <path d="M204 30 V140 H222 V30" fill="url(#rr-hatch)"/>
  <path d="${stones(168, 30, 222, 140, 11, 16)}" class="thin"/>
  <path d="M192 60 V80" class="line"/>
  <path d="M192 104 V122" class="line"/>
  <path d="M195 18 V2 L212 7 L195 12" class="line paper"/>
  <path d="M6 140 q4 -8 7 0 M228 140 q3 -7 6 0 M150 140 q3 -6 5 0" class="thin"/>
</svg>`
}

/** A round tower: a cone roof, a pennant, arrow slits */
function turret() {
  return `
<svg viewBox="0 0 100 170" class="art turret">
  <path d="M8 162 H92" class="line"/>
  <path d="M28 58 V162 H72 V58" class="paper line"/>
  <path d="M60 58 V162 H72 V58" fill="url(#rr-hatch)"/>
  <path d="${range(9).map((i) => `M28 ${70 + (i * 11)} Q50 ${74 + (i * 11)} 72 ${70 + (i * 11)}`).join('')}" class="thin"/>
  <path d="M22 60 L50 16 L78 60 Q50 66 22 60Z" class="paper line"/>
  <path d="M50 16 L78 60 Q66 63 56 63Z" fill="url(#rr-cross)"/>
  <path d="M50 16 V2 L66 6 L50 10" class="line paper"/>
  <path d="M44 88 V104 M56 112 V126" class="line"/>
  <path d="M40 162 V150 A6 6 0 0 1 52 150 V162" class="paper line"/>
</svg>`
}

/** A corridor, going away from you, into the dark -- & something in it, coming your way */
function corridor() {
  // the far opening: x 80..120, y 50..95 -- everything recedes toward it
  const [fx1, fx2, fy1, fy2] = [80, 120, 50, 95]
  const at = (t, a, b) => a + ((b - a) * t)
  const depth = [0.35, 0.6, 0.8, 0.92]
  // floor & ceiling: lines into the distance
  let d = ''
  for (const x of [40, 80, 120, 160]) {
    d += `M${x} 140 L${at(x / 200, fx1, fx2)} ${fy2}`
    d += `M${x} 0 L${at(x / 200, fx1, fx2)} ${fy1}`
  }
  // & across, closer together w/ distance
  for (const t of depth) {
    const yb = at(t, 140, fy2)
    const yt = at(t, 0, fy1)
    d += `M${at(t, 0, fx1)} ${yb} H${at(t, 200, fx2)} M${at(t, 0, fx1)} ${yt} H${at(t, 200, fx2)}`
    d += `M${at(t, 0, fx1)} ${yt} V${yb} M${at(t, 200, fx2)} ${yt} V${yb}`
  }
  // the walls' stone courses: from each wall edge, toward the opening
  for (const y of [20, 40, 60, 80, 100, 120]) {
    const y2 = at(y / 140, fy1, fy2)
    d += `M0 ${y} L${fx1} ${y2} M200 ${y} L${fx2} ${y2}`
  }
  return `
<svg viewBox="0 0 200 140" class="art corridor">
  <rect width="200" height="140" class="paper line"/>
  <path d="M0 0 L${fx1} ${fy1} M200 0 L${fx2} ${fy1} M0 140 L${fx1} ${fy2} M200 140 L${fx2} ${fy2}" class="line"/>
  <path d="${d}" class="thin"/>
  <path d="M0 0 L${fx1} ${fy1} V${fy2} L0 140Z" fill="url(#rr-hatch)" opacity="0.5"/>
  <rect x="${fx1}" y="${fy1}" width="${fx2 - fx1}" height="${fy2 - fy1}" class="ink"/>
  <path d="M90 95 C88 78 92 64 100 62 C108 64 112 78 110 95Z" class="shadow"/>
  <ellipse cx="96.5" cy="71" rx="1.6" ry="1" class="eye"/>
  <ellipse cx="103.5" cy="71" rx="1.6" ry="1" class="eye"/>
  <g transform="translate(176 58)">
    <path d="M-2 18 L4 0 L8 2 L3 19Z" class="paper line"/>
    <path d="M6 1 C0 -6 6 -12 4 -20 C10 -14 14 -8 10 0Z" class="flame"/>
  </g>
</svg>`
}

/** A torch, leaning out from the wall in an iron ring bracket */
function torch() {
  // (the head's top, after the tilt: where the flame starts)
  const [tilt, fx, fy] = [
    18,
    36 + (26 * Math.sin(Math.PI / 10)),
    80 - (26 * Math.cos(Math.PI / 10)),
  ]
  return `
<svg viewBox="0 0 70 130" class="art torch">
  <path d="${stones(0, 0, 70, 130, 13, 22)}" class="thin faint"/>
  <rect x="7" y="70" width="9" height="24" class="paper line"/>
  <circle cx="11.5" cy="74" r="1" class="ink"/><circle cx="11.5" cy="90" r="1" class="ink"/>
  <path d="M16 84 H30" class="line"/>
  <g transform="translate(36 80) rotate(${tilt})">
    <path d="M-3.5 -14 L-2 34 L2 34 L3.5 -14Z" class="paper line"/>
    <path d="M-1 0 V30" class="thin"/>
    <rect x="-6.5" y="-26" width="13" height="13" rx="1.5" class="paper line"/>
    <path d="M-6.5 -22 L6.5 -26 M-6.5 -17 L6.5 -22 M-6.5 -13 L6.5 -17" class="thin"/>
  </g>
  <ellipse cx="36" cy="83" rx="7" ry="2.6" class="line"/>
  <g transform="translate(${fx.toFixed(1)} ${fy.toFixed(1)})">
    <path d="M-7 0 C-13 -9 -6 -13 -8 -24 C-3 -18 -1 -20 -1 -33 C5 -24 7 -22 6 -14 C9 -17 10 -20 9 -24 C14 -15 13 -6 7 0Z" class="flame"/>
    <path d="M-3 -1 C-6 -7 -1 -10 -2 -17 C2 -12 5 -8 3 -1Z" class="flame inner"/>
  </g>
</svg>`
}

/** An arched wooden door: planks, iron bands, a ring -- in a stone arch */
function door() {
  const radial = range(9).map((i) => {
    const a = Math.PI + ((Math.PI * (i + 0.5)) / 9)
    return `M${50 + (30 * Math.cos(a))} ${62 + (30 * Math.sin(a))} L${50 + (40 * Math.cos(a))} ${62 + (40 * Math.sin(a))}`
  }).join('')
  return `
<svg viewBox="0 0 100 150" class="art door">
  <path d="M4 144 H96" class="line"/>
  <path d="M10 144 V62 A40 40 0 0 1 90 62 V144" class="paper line"/>
  <path d="${radial}" class="thin"/>
  <path d="M20 144 V62 A30 30 0 0 1 80 62 V144Z" class="paper line"/>
  <path d="M35 144 V36 M50 144 V32 M65 144 V36" class="thin"/>
  <path d="M20 70 H80 M20 118 H80" class="band"/>
  <circle cx="64" cy="96" r="5" class="line"/>
  <circle cx="64" cy="90" r="1.6" class="ink"/>
  <path d="M10 144 V62 H20 V144Z M80 144 V62 H90 V144Z" fill="url(#rr-hatch)"/>
</svg>`
}

/** All the art: the margin art (one per post) & the homepage's cover */
const ART = {
  castle: castle(),
  turret: turret(),
  corridor: corridor(),
  torch: torch(),
  door: door(),
}

export { DEFS, ART }
