// Hermes' floor. Five stations stand three hours apart, so the floor is also the timeline of his day.
// All drawings are local to this SVG. One unit of width is the same at every station: 200 units = 3 hours.
(function () {
  'use strict';
  const defs = `
    <linearGradient id="shell" x2=".4" y2="1">
      <stop stop-color="#fffcf3"/><stop offset=".6" stop-color="#e4e2da"/><stop offset="1" stop-color="#8e9ca6"/>
    </linearGradient>
    <linearGradient id="glass" x2=".18" y2="1">
      <stop stop-color="#273743"/><stop offset=".46" stop-color="#05090f"/><stop offset="1" stop-color="#102331"/>
    </linearGradient>
    <linearGradient id="steel" x2=".3" y2="1">
      <stop stop-color="#3d4b56"/><stop offset=".1" stop-color="#222c34"/><stop offset="1" stop-color="#0c1115"/>
    </linearGradient>
    <linearGradient id="wall" x2="0" y2="1">
      <stop stop-color="#05080a" stop-opacity=".72"/><stop offset=".55" stop-color="#070b0e" stop-opacity=".95"/><stop offset="1" stop-color="#0c1216"/>
    </linearGradient>
    <linearGradient id="ground" x2="0" y2="1">
      <stop stop-color="#1a242b"/><stop offset=".3" stop-color="#10171c"/><stop offset="1" stop-color="#080b0d"/>
    </linearGradient>
    <linearGradient id="day" gradientUnits="userSpaceOnUse" x1="0" x2="1200">
      <stop stop-color="#00e5e9"/><stop offset=".45" stop-color="#00e5e9"/><stop offset=".72" stop-color="#ff951b"/><stop offset=".95" stop-color="#ff3524"/>
    </linearGradient>
    <linearGradient id="lamp" x2="0" y2="1">
      <stop stop-color="#8ff8ff" stop-opacity=".3"/><stop offset="1" stop-color="#00d9e6" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="aura">
      <stop stop-color="#00e7ff" stop-opacity=".45"/><stop offset="1" stop-color="#00ccff" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="press-mouth"><path d="M-60 0H60V93H-60Z"/></clipPath>
    <g id="racing">
      <path stroke="#04dbed" stroke-width="3" d="M0 0h22"/>
      <path stroke="#ff991c" stroke-width="3" d="M0 4h22"/>
      <path stroke="#fa4225" stroke-width="3" d="M0 8h22"/>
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

  // Every .slot is one line of the report at that station. workspace.js colors as many as the report has.
  const range = n => [...Array(n).keys()];
  const stations = [
    // Infrastructure: three racks. A result lights one unit.
    `${range(3).map(r => `<g transform="translate(${-37 + r*37} 0)">
        <rect x="-17" y="34" width="34" height="107" rx="2.5" fill="url(#steel)" stroke="#46545f" stroke-width="1.2"/>
        <rect x="-13.5" y="39" width="27" height="94" fill="#05080a"/>
        ${range(8).map(u => `<path d="M-11 ${48.5+u*11.6}h13" stroke="#33414b" stroke-width="1.5"/><path d="M8 ${48.5+u*11.6}h2.5" stroke="#33414b" stroke-width="2.5"/>`).join('')}
      </g>`).join('')}
     ${range(9).map(i => `<g class="slot" transform="translate(${-37 + (i%3)*37} ${44 + [12,35,0,46,23,58,69,81,46][i]})">
        <rect x="-13.5" y="-1" width="27" height="10.5" rx="1" class="fill" opacity=".24"/><path d="M-11 4.5h13" class="line" stroke-width="1.8"/><path d="M8 4.5h2.5" class="line" stroke-width="3"/></g>`).join('')}`,
    // Websites: a wall of browser windows. One window per site.
    `<path d="M-30 141l5-26h50l5 26Z" fill="url(#steel)"/><path d="M-44 141h88" stroke="#46545f" stroke-width="2"/>
     <rect x="-61" y="32" width="122" height="87" rx="4" fill="#070b0e" stroke="#46545f" stroke-width="1.5"/>
     ${range(12).map(i => { const x = -55 + (i%4)*28, y = 38 + Math.floor(i/4)*26; return `
       <path d="M${x} ${y}h26v23h-26Z" fill="#0c1318"/><path d="M${x} ${y+4.5}h26" stroke="#1f2a32" stroke-width="1"/>
       <g class="slot"><path d="M${x} ${y}h26v23h-26Z" class="fill" opacity=".2"/><path d="M${x} ${y}h26v4.5h-26Z" class="fill" opacity=".85"/>
       <path d="M${x+4} ${y+10.5}h18m-18 4.5h12" class="line" stroke-width="1.8" opacity=".9"/></g>`; }).join('')}`,
    // Code: a terminal. One line per result, typed as he reads it.
    `<path d="M-66 141l7-13H59l7 13Z" fill="url(#steel)"/>
     <path d="M-56 40q0-8 8-8h96q8 0 8 8v80q0 8-8 8h-96q-8 0-8-8Z" fill="url(#steel)" stroke="#46545f" stroke-width="1.5"/>
     <rect x="-49" y="39" width="98" height="77" rx="3" fill="#04090b"/>
     <g class="glyph" fill="none" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M-33 47l-7 7 7 7m16-14 7 7-7 7m-5-16-6 18"/></g>
     ${range(5).map(i => `<path d="M-40 ${73+i*9}h${[52,38,64,30,44][i]}" stroke="#16242a" stroke-width="3.5"/>
       <g class="slot"><path d="M-40 ${73+i*9}h${[52,38,64,30,44][i]}" class="line type" stroke-width="3.5" pathLength="1"/></g>`).join('')}
     <path class="caret" d="M22 54h9" stroke-width="3.6"/>
     <path d="M36 122h12" stroke="#ff951b" stroke-width="2"/>`,
    // Proposal: one idea on a stand, over the drawing it came from.
    `<path d="M-52 141l12-30h80l12 30Z" fill="url(#steel)" stroke="#46545f" stroke-width="1.2"/>
     <path d="M-41 136l8-20h66l8 20Z" fill="#061317"/><path d="M-37 126h74M-13 116l-3 20M13 116l3 20" stroke="#14343b" stroke-width="1"/>
     ${range(3).map(i => `<g class="slot"><path d="M${-28-i*3} ${120.5+i*5.5}h${[40,52,34][i]}" class="line" stroke-width="2.2"/></g>`).join('')}
     <g class="bulb" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
       <ellipse class="bulb-glow" cy="60" rx="46" ry="42" stroke="none"/>
       <path d="M-10 86c0-9-13-12-13-27a23 23 0 0 1 46 0c0 15-13 18-13 27Z" class="bulb-glass"/><path d="M-9 93H9M-6 100H6"/>
       <path d="M0 85V67m-9-7 9 8 9-8" class="filament"/></g>`,
    // Daily report: a press. The page rises with one line per section.
    `<g clip-path="url(#press-mouth)"><g class="sheet">
       <path d="M-34 32h54l14 14v58h-68Z" fill="#dfe5e4"/><path d="M20 32v14h14Z" fill="#9fb0b5"/>
       <path d="M-26 42h24" stroke="#0b1114" stroke-width="4"/>
       ${range(6).map(i => `<g class="slot ink"><path d="M-26 ${53+i*7}h${[46,38,50,30,44,26][i]}" class="line" stroke-width="3"/></g>`).join('')}
     </g></g>
     <path d="M-58 92h116l8 12v37H-66v-37Z" fill="url(#steel)" stroke="#46545f" stroke-width="1.5"/>
     <path d="M-46 94h92" stroke="#020405" stroke-width="5" stroke-linecap="round"/>
     <circle cx="-49" cy="121" r="8" fill="#0a0f12" stroke="#5b6a74" stroke-width="2"/><g class="roller"><path d="M-49 114v14M-56 121h14" stroke="#5b6a74" stroke-width="2"/></g>
     <path d="M-30 114h70m-70 8h70m-70 8h44" stroke="#0a0f12" stroke-width="3"/>
     <use href="#racing" transform="translate(27 124) skewX(-25) scale(.9)"/>`
  ];
  const bays = stations.map((art,i) => `<g class="station" transform="translate(${300 + 200*i} 0)">
      <path class="lamp" d="M-22 4H52L104 150H-62Z" fill="url(#lamp)"/>
      <ellipse class="pool" cx="20" cy="148" rx="92" ry="15" fill="url(#aura)"/>
      <path d="M-19 4h68" class="lamp-bar" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="20" cy="142" rx="72" ry="5" fill="#020405" opacity=".8"/>
      <g transform="translate(20 0)">${art}</g>
    </g>`).join('');

  const joint = (type,i) => `<g id="${type}${i}">
    <path class="frame" stroke="#08121d" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path class="upper" stroke="url(#shell)" stroke-width="9" stroke-linecap="round"/>
    <path class="lower" stroke="#d8dddd" stroke-width="9" stroke-linecap="round"/>
    <use href="#${type === 'arm' ? 'hand' : 'shoe'}"/>
    </g>`;
  // The same helmet as the photograph: white shell, racing stripes, one cyan slash across a black visor.
  const hermes = `<g id="walker">
    <ellipse id="shadow" cy="2" rx="36" ry="5" fill="#02060a" opacity=".85"/>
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
          <path d="M-22-56Q-28-63-24-78Q-20-92-2-93Q18-95 26-83L31-69Q32-58 27-52L18-46Q8-45-4-48Q-14-47-22-56Z" fill="url(#shell)" stroke="#09131e" stroke-width="2.5"/>
          <path d="M-19-80q8-14 32-9" fill="none" stroke="#fff" stroke-width="2"/>
          <use href="#racing" transform="translate(-23 -76) rotate(-9) scale(.89)"/>
          <path d="M-4-75Q3-81 25-80Q32-79 32-68Q31-58 24-55L6-54Q-5-55-7-66Z" fill="url(#glass)" stroke="#667781" stroke-width="2"/>
          <path d="M-2-73q5-5 24-5" stroke="#95c8db" stroke-width="1.4" fill="none" opacity=".7"/>
          <g id="eyes">
            <ellipse cx="17" cy="-66" rx="21" ry="9" fill="url(#aura)"/>
            <path d="M30.5-61.5Q14-62.5 1-71Q13-66.5 30.5-66.5Z" fill="#24f4ff" stroke="#24f4ff" stroke-width="1.2" stroke-linejoin="round"/>
          </g>
          <path d="M8-50l12-1" stroke="#45596a" stroke-width="2"/>
          <circle cx="-14" cy="-62" r="9" fill="url(#steel)" stroke="#101923" stroke-width="1.5"/>
          <circle cx="-14" cy="-62" r="5" fill="#141f29" stroke="#bac4ce" stroke-width="2"/>
          <path d="M-16-62h5" stroke="#31f9f8" stroke-width="2"/>
        </g>
      </g>
      ${joint('arm',1)}
      <g id="parcel" visibility="hidden">
        <path d="M-10-13H6l5 5V13H-10Z" fill="#dfe5e4" stroke="#0a111c" stroke-width="1.5"/>
        <path d="M-6-5H6M-6 0H6M-6 5H2" stroke="#0b7d84" stroke-width="2"/>
      </g>
    </g>
  </g>`;
  const hours = range(18).map(h => `<path d="M${33.33 + h*66.667} 0v${(h+2)%3 === 0 ? 0 : 7}" stroke="#4d5a63" stroke-width="1.2"/>`).join('');
  document.getElementById('floor-art').innerHTML = `<svg viewBox="0 0 1200 172" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs>${defs}</defs>
    <path d="M-1200 0H2400V143H-1200Z" fill="url(#wall)"/>
    <path d="M200 14V141M400 14V141M600 14V141M800 14V141M1000 14V141" stroke="#1a2329" stroke-width="1"/>
    <path d="M-1200 141H2400V172H-1200Z" fill="url(#ground)"/>
    <path d="M-1200 141.5H2400" stroke="#3b4a54" stroke-width="1.2"/>
    <g id="dock"><path d="M52 141V50l16-18h64l16 18v91" fill="#070b0e" stroke="#46545f" stroke-width="4"/>
      <path d="M59 141V53l12-14h58l12 14v88" fill="none" stroke="#0f7f86" stroke-width="1.6"/>
      <use href="#racing" transform="translate(84 52) skewX(-25) scale(1.65 1.4)"/>
      <ellipse cx="100" cy="150" rx="66" ry="10" fill="#050b0f" stroke="#46545f" stroke-width="2"/><ellipse cx="100" cy="150" rx="55" ry="6.5" fill="none" stroke="#06b3bb" stroke-width="1.6"/></g>
    ${bays}
    <path d="M-1200 1.5H2400" stroke="#232c33" stroke-width="3"/>
    ${hours}
    <path id="day-rail" d="M-1200 1.5H1200" stroke="url(#day)" stroke-width="3"/>
    ${hermes}
  </svg>`;
})();
