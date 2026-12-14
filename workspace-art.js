// A side-on miniature of the Hermes floor. All drawings are local to this SVG.
(function () {
  'use strict';
  const defs = `
    <linearGradient id="shell" x2=".4" y2="1">
      <stop stop-color="#fffcf3"/><stop offset=".6" stop-color="#e4e2da"/><stop offset="1" stop-color="#8e9ca6"/>
    </linearGradient>
    <linearGradient id="glass" x2=".18" y2="1">
      <stop stop-color="#273743"/><stop offset=".46" stop-color="#05090f"/><stop offset="1" stop-color="#102331"/>
    </linearGradient>
    <linearGradient id="steel" x2=".4" y2="1">
      <stop stop-color="#617180"/><stop offset=".08" stop-color="#36444f"/><stop offset=".85" stop-color="#131a23"/><stop offset="1" stop-color="#2b3844"/>
    </linearGradient>
    <linearGradient id="wall" x2="0" y2="1">
      <stop stop-color="#141c26"/><stop offset=".68" stop-color="#0a1016"/><stop offset="1" stop-color="#213241"/>
    </linearGradient>
    <linearGradient id="ground" x2="0" y2="1">
      <stop stop-color="#121d26"/><stop offset=".08" stop-color="#2a3946"/><stop offset="1" stop-color="#0b1016"/>
    </linearGradient>
    <radialGradient id="aura">
      <stop stop-color="#00e7ff" stop-opacity=".45"/><stop offset="1" stop-color="#00ccff" stop-opacity="0"/>
    </radialGradient>
    <pattern id="perforations" width="4" height="4" patternUnits="userSpaceOnUse">
      <circle cx="1.5" cy="1.5" r="1" fill="#000" opacity=".75"/>
    </pattern>
    <pattern id="floor-tiles" width="90" height="27" patternUnits="userSpaceOnUse" patternTransform="skewX(-30)">
      <path d="M0 27V0H90" stroke="#000" stroke-width="2.2" fill="none"/>
      <path d="M1 27V1H90" stroke="#a8dfff" stroke-opacity=".15" fill="none"/>
    </pattern>
    <pattern id="rack" width="32" height="12" patternUnits="userSpaceOnUse">
      <rect width="32" height="11" fill="#233342" rx="2"/>
      <rect x="1" y="2" width="30" height="8" fill="#080f18"/>
      <path d="M4 5h15M4 7h15" stroke="#344652"/>
      <path d="M21 6h2" stroke="#ff8426" stroke-width="2"/>
      <path d="M26 6h2" stroke="#61f5f3" stroke-width="2"/>
    </pattern>
    <g id="racing">
      <path stroke="#04dbed" stroke-width="3" d="M0 0h22"/>
      <path stroke="#ff991c" stroke-width="3" d="M0 4h22"/>
      <path stroke="#fa4225" stroke-width="3" d="M0 8h22"/>
    </g>
    <g id="bay">
      <path d="M-90 0H90V111H-90Z" fill="url(#wall)"/>
      <path d="M-85 0V111M85 0V111M-82 17H82M-82 86H82" stroke="#080c12" stroke-width="4"/>
      <path d="M-82 1H82M-82 20H82M-82 89H82" stroke="#304353" stroke-width="1.2"/>
      <rect x="-54" y="4" width="108" height="8" rx="4" fill="#05090d"/>
      <rect x="-40" y="6" width="80" height="3" rx="1.5" fill="#b3e4ee" opacity=".45" class="ceiling"/>
      <path d="M-78 88V35L-66 24H64L78 35V88" fill="none" stroke="#32414e" stroke-width="2"/>
      <rect x="-76" y="0" width="14" height="109" fill="url(#perforations)"/>
      <rect x="62" y="0" width="14" height="109" fill="url(#perforations)"/>
      <path d="M-81 40v36m162-36v36" stroke="#405361" stroke-width="4"/>
      <path d="M-81 44v10m162-10v10" stroke="#ec7826" stroke-width="2"/>
    </g>
    <g id="console">
      <rect x="-9" y="66" width="18" height="26" fill="url(#steel)"/>
      <rect x="-56" y="22" width="112" height="61" rx="6" fill="#05080d" stroke="#526575" stroke-width="2"/>
      <rect x="-51" y="27" width="102" height="50" rx="3" fill="#08161e" stroke="#1b3f4a"/>
      <path d="M-49 29H48M-46 80h9" stroke="#458090" opacity=".55"/>
      <path d="M39 80h6" stroke="#5bf2ed" stroke-width="1.5"/>
    </g>
    <g id="desk">
      <path d="M-66 99H66V121H-66Z" fill="#0a1015" stroke="#354451"/>
      <path d="M-57 104h27v13h-27zM30 104h27v13H30Z" fill="url(#rack)" opacity=".45"/>
      <rect x="-21" y="107" width="42" height="12" fill="url(#perforations)"/>
      <path d="M-66 89h132l9 10v5H-75v-5Z" fill="url(#steel)" stroke="#121c22" stroke-width="2"/>
      <path d="M-74 98H74" stroke="#8297a2" stroke-width="1.5"/>
      <path d="M-27 92h54l3 5h-60Z" fill="#071118" stroke="#4e6a73"/>
      <path d="M-23 94h46M-24 96h48" stroke="#31818d" stroke-dasharray="3 1"/>
      <path d="M-66 101h23m86 0h23" stroke="#24cacf" stroke-width="1.7" class="rail-light"/>
      <rect x="47" y="80" width="18" height="11" fill="#1b2b36" stroke="#536978" rx="1"/>
      <path d="M50 84h4m2 0h5" stroke="#ffab56" stroke-width="2"/>
    </g>
    <g id="shoe">
      <path d="M-8-3q0-9 5-10h8l9 6q3 2 2 6H-8Z" fill="url(#shell)" stroke="#0c1822" stroke-width="2"/>
      <path d="M-8-3h24v4H-8Z" fill="#080f19"/>
      <path d="M5-4h9" stroke="#00e9f5" stroke-width="2"/>
    </g>
    <g id="hand">
      <path d="M-5-2l3-4 7 1 2 7-5 6-6-2Z" fill="url(#shell)" stroke="#0a111c" stroke-width="2"/>
      <path d="M1 0l3 4m-6-2 3 4" stroke="#546670"/>
    </g>`;

  // Stylized console graphics have no invented metrics or status text.
  const screens = [
    `<rect x="-47" y="28" width="94" height="48" fill="url(#rack)"/>
      <path d="M-16 27V76M16 27V76" stroke="#385160" stroke-width="3"/>`,
    `<g fill="none" stroke="#49dbed" stroke-width="1.8">
      <circle cx="-20" cy="52" r="19"/><ellipse cx="-20" cy="52" rx="9" ry="19"/>
      <path d="M-39 52h38M-36 43q16 5 32 0M-36 61q16-5 32 0"/></g>
      <path d="M8 37h32M8 44h22M8 68h32" stroke="#41899a" stroke-width="3"/>
      <path d="M7 60l7-5 7 5 7-9 7 3 7-5" stroke="#ff9131" stroke-width="2" fill="none"/>`,
    `<path d="M-28 42l-11 10 11 10m24-20 11 10-11 10m-8-24-9 28" fill="none" stroke="#4be9f8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M17 36h25m-19 7h13m-19 14h9m-9 9h15" stroke="#50a8cb" stroke-width="3"/>
      <path d="M17 50h14m-1 7h10" stroke="#ff9630" stroke-width="3"/>
      <path class="cursor" d="M36 66h7" stroke="#e0faff" stroke-width="3"/>`,
    `<g stroke="#ffac49" fill="none" stroke-width="2.5">
        <path d="M-25 59c0-6-8-5-8-15a12 12 0 0 1 24 0c0 10-8 9-8 15zM-26 63h10m-8 4h6M-21 58V46m-5-3 5 5 5-5"/>
        <path d="M-42 46h5m32 0h5M-41 33l5 4m30 0 5-4"/></g>
       <path d="M9 38h34m-34 7h26M9 60h31M9 67h23" stroke="#3d8da3" stroke-width="3"/>
       <path d="M9 52h16" stroke="#ffac49" stroke-width="3"/>`,
    `<path d="M-38 33h41l9 9v29h-50Z" fill="#25475b" stroke="#7ae9f8" stroke-width="1.6"/>
      <path d="M3 33v10h9M-31 43h23M-31 51H1m-32 6H1m-32 6h21" fill="none" stroke="#8bdeee" stroke-width="2.5"/>
      <path d="M20 65V52m9 13V40m9 25V47" stroke="#ff9940" stroke-width="5"/>`
  ];
  const bays = screens.map((s,i) => `<g class="console-bay" transform="translate(${270+180*i} 0)">
      <use href="#bay"/><ellipse class="station-aura" cy="62" rx="94" ry="83" fill="url(#aura)"/>
      <use href="#console"/><g class="monitor-art">${s}</g>
      <rect class="sweep" x="-50" y="28" width="100" height="2" fill="#b4faff"/>
      <path d="M-40 7h80" stroke="#c6ffff" stroke-width="4" stroke-linecap="round" class="active-light"/>
    </g>`).join('');
  const desks = screens.map((_,i)=>`<use href="#desk" x="${270+180*i}"/>`).join('');
  const joint = (type,i) => `<g id="${type}${i}">
    <path class="frame" stroke="#08121d" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path class="upper" stroke="url(#shell)" stroke-width="9" stroke-linecap="round"/>
    <path class="lower" stroke="#d8dddd" stroke-width="9" stroke-linecap="round"/>
    <use href="#${type === 'arm' ? 'hand' : 'shoe'}"/>
    </g>`;
  const hermes = `<g id="walker">
    <ellipse cy="2" rx="36" ry="5" fill="#02060a" opacity=".85"/>
    <ellipse cy="3" rx="22" ry="2" fill="#00cfe8" opacity=".32"/>
    <g id="pose">
      <g opacity=".88">${joint('leg',0)}${joint('arm',0)}</g>
      ${joint('leg',1)}
      <g id="torso">
        <rect x="-19" y="-48" width="16" height="22" rx="4" fill="#1d2d3a" stroke="#778e9d" stroke-width="1.5"/>
        <path d="M-18-45v11" stroke="#ff7531" stroke-width="2"/>
        <rect x="-11" y="-43" width="23" height="20" rx="7" fill="#0c1824"/>
        <path d="M-14-45l5-6h18l7 7-4 14-20 1-6-5Z" fill="url(#shell)" stroke="#09121b" stroke-width="2"/>
        <path d="M3-44h10l-3 8H4Z" fill="#101c22"/>
        <path d="M6-41h5" stroke="#25f6ed" stroke-width="2.5"/>
        <g id="helmet">
          <path d="M-22-56Q-28-63-24-78Q-20-92-2-93Q18-95 26-83L31-69Q31-55 22-50L-4-48Q-14-47-22-56Z" fill="url(#shell)" stroke="#09131e" stroke-width="2.5"/>
          <path d="M-19-80q8-14 32-9" fill="none" stroke="#fff" stroke-width="2"/>
          <use href="#racing" transform="translate(-23 -76) rotate(-9) scale(.89)"/>
          <path d="M-4-75Q3-81 25-80Q32-79 32-68Q32-57 24-56L5-55Q-5-55-7-66Z" fill="url(#glass)" stroke="#667781" stroke-width="2"/>
          <path d="M-2-72q5-6 24-6" stroke="#95c8db" stroke-width="1.6" fill="none"/>
          <g id="eyes" fill="#24f4ff">
            <ellipse cx="16" cy="-67" rx="20" ry="8" fill="url(#aura)"/>
            <rect x="6" y="-72" width="5.5" height="10" rx="2.75"/>
            <rect x="22" y="-72" width="5" height="10" rx="2.5"/>
          </g>
          <path d="M6-51l16-1" stroke="#45596a" stroke-width="2"/>
          <circle cx="-14" cy="-62" r="9" fill="url(#steel)" stroke="#101923" stroke-width="1.5"/>
          <circle cx="-14" cy="-62" r="5" fill="#141f29" stroke="#bac4ce" stroke-width="2"/>
          <path d="M-16-62h5" stroke="#31f9f8" stroke-width="2"/>
        </g>
      </g>
      ${joint('arm',1)}
      <g id="parcel" visibility="hidden">
        <rect width="23" height="26" x="-11" y="-13" rx="3" fill="#10232d" stroke="#02ecf5" stroke-width="2"/>
        <path d="M-6-6H6M-6 0H6M-6 6H1" stroke="#c2f8ff" stroke-width="2"/>
      </g>
    </g>
  </g>`;
  document.getElementById('floor-art').innerHTML = `<svg viewBox="0 0 1080 166" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs>${defs}</defs>
    <use href="#bay" x="90"/>
    <path d="M29 109V39l14-17h94l14 17v70Z" fill="#0a121b" stroke="#364855" stroke-width="5"/>
    <path d="M35 105V40l11-13h88l11 13v65" fill="none" stroke="#58c4db" stroke-width="2"/>
    <rect x="44" y="33" width="92" height="75" fill="url(#perforations)"/>
    <use href="#racing" transform="translate(74 43) skewX(-25) scale(1.65 1.4)"/>
    ${bays}
    <path d="M0 106H1080v60H0Z" fill="url(#ground)"/>
    <rect y="107" width="1080" height="59" fill="url(#floor-tiles)"/>
    <path d="M0 109H1080M0 154H1080" stroke="#52788d" stroke-width="1.5"/>
    <path d="M0 158H1080" stroke="#378492" stroke-width="1.8" stroke-dasharray="26 3"/>
    <ellipse cx="90" cy="119" rx="75" ry="14" fill="#050b12" stroke="#516674" stroke-width="3"/>
    <ellipse id="base-light" cx="90" cy="119" rx="64" ry="9" fill="#102029" stroke="#06b3bb" stroke-width="2"/>
    ${desks}
    <ellipse id="reflection" cy="132" rx="99" ry="23" fill="url(#aura)" opacity="0"/>
    ${hermes}
  </svg>`;
})();
