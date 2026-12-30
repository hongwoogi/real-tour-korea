// River, bridge and a brass finisher's medal. Pure SVG, loaded only with the hall.
export const medal = `<svg class="hall-art" viewBox="0 0 280 160" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="hfBrass" x1="0" y1="0" x2=".65" y2="1">
      <stop stop-color="#fff3b3"/><stop offset=".35" stop-color="#ffdb7a"/>
      <stop offset=".73" stop-color="#df9833"/><stop offset="1" stop-color="#ffe187"/>
    </linearGradient>
    <linearGradient id="hfRibbon" x1="0" x2=".4" y2="1">
      <stop stop-color="#a86317"/><stop offset="1" stop-color="#edb34d"/>
    </linearGradient>
    <linearGradient id="hfRiver"><stop stop-color="#246964" stop-opacity="0"/><stop offset="1" stop-color="#35847e"/></linearGradient>
    <path id="hfLeaf" d="M0 0C-8 -1 -9 -8 -9 -13Q-1 -11 0 0Z"/>
    <g id="hfWheat" fill="#ffe5a0">
      <path d="M-12 45Q-60 26 -44 -21" stroke="currentColor" stroke-width="1.4" fill="none"/>
      ${Array.from(
        { length: 7 },
        (_, i) => `<g transform="rotate(${-30 + 13 * i}) translate(-47 0)">
        <use href="#hfLeaf" transform="rotate(-17) scale(.75)"/><use href="#hfLeaf" transform="rotate(5) scale(-.64 .64)"/>
      </g>`,
      ).join('')}
    </g>
  </defs>
  <circle cx="181" cy="70" r="84" stroke="#dbca79" stroke-width=".75" opacity=".13" fill="none"/>
  <circle cx="181" cy="70" r="70" stroke="#dbca79" stroke-width=".6" opacity=".25" fill="none"/>
  <path d="M0 160L28 121L59 83L68 86L95 65L125 82L160 55L215 72L280 27V160Z" fill="#29665d" opacity=".7"/>
  <path d="M8 160L28 135L56 109L87 95L105 83L129 98L191 87L221 90L249 75L280 67V160Z" fill="#348177" opacity=".6"/>
  <path d="M42 160Q89 104 139 111L280 103V160" fill="url(#hfRiver)"/>
  <path d="M70 108Q138 108 194 109Q87 118 179 129Q250 137 166 160H116Q192 134 134 129Q75 121 168 110Z" fill="#ffda7a" opacity=".35"/>
  <g fill="none" stroke="#86b4a2" stroke-width="1.4" opacity=".65">
    <path d="M25 110H124M71 92V116M98 94V115M34 110Q60 108 71 95Q84 112 98 95L118 110"/>
    <path d="M84 106V110M52 106V110M60 103V110M65 100V110M106 102V110"/>
  </g>
  <path d="M280 86Q237 99 203 137L161 160H280" fill="#164642"/>
  <path d="M280 99Q242 124 211 133L165 160H280" fill="#10332f"/>
  <g fill="#ffecb8">
    <path d="M110 21L112 28L119 30L112 32L110 39L108 32L101 30L108 28Z"/>
    <path d="M239 35L240 39L244 40L240 41L239 45L238 41L234 40L238 39Z"/>
    <circle cx="84" cy="58" r="1.6"/><circle cx="220" cy="15" r="1.2"/><circle cx="125" cy="17" r="1.5"/>
  </g>
  <g transform="translate(181 70)" color="#ffdf86">
    <path d="M-24 20L-42 68L-24 60L-14 74L2 30L17 74L27 60L44 68L24 20Z" fill="url(#hfRibbon)"/>
    <path d="M-20 34L-31 62M22 34L32 62" fill="none" stroke="#ffdc7d" stroke-width="2.4"/>
    <use href="#hfWheat"/><use href="#hfWheat" transform="scale(-1 1)"/>
    <circle r="39" cy="3" fill="#a5691c"/>
    <circle r="39" fill="url(#hfBrass)"/>
    <circle r="34.4" fill="#173e38" stroke="#a97225" stroke-width="1.4"/>
    <circle r="31.5" fill="none" stroke="#f3c475" stroke-width=".9" stroke-dasharray="1.5 2.2"/>
    <g fill="#ffe093">
      <path d="M0 -25L2 -21L7 -20L3 -17L4 -12L0 -14L-4 -12L-3 -17L-7 -20L-2 -21Z"/>
      <circle cx="-12" cy="-17" r="1.7"/><circle cx="12" cy="-17" r="1.7"/>
    </g>
    <g stroke="url(#hfBrass)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" fill="none">
      <circle cx="-13" cy="8" r="8"/><circle cx="13" cy="8" r="8"/>
    </g>
    <path d="M-13 8L-5 -4L1 8L-13 8M1 8L9 -4H-5L-7 -8M-10 -8H-4M13 8L8 -9H13"
      fill="none" stroke="#ffdf82" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M-7 22H7" stroke="#ffda81" stroke-width="1.6" stroke-linecap="round"/>
  </g>
</svg>`
