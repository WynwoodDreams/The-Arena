// The office floor, drawn in one isometric projection. World units run along the two floor edges:
// x goes down to the right, y goes down to the left, z goes up. Everything local to this SVG.
(function () {
  'use strict';
  const W = 1120, H = 694, KX = 40.5, KY = 20.7, KZ = 42, SIZE = 13;
  const at = (x,y,z=0) => [W/2 + (x-y)*KX, 112 + (x+y)*KY - z*KZ];
  const d = (points,open) => 'M' + points.map(p => at(...p).map(n => n.toFixed(1)).join(' ')).join('L') + (open ? '' : 'Z');
  const shape = (points,attrs) => `<path d="${d(points)}" ${attrs}/>`;
  // Upright panels: one faces down-right (its plane is a fixed x), the other faces down-left (a fixed y).
  const onX = (x,y0,y1,z0,z1,attrs) => shape([[x,y0,z0],[x,y1,z0],[x,y1,z1],[x,y0,z1]],attrs);
  const onY = (y,x0,x1,z0,z1,attrs) => shape([[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1]],attrs);
  const onZ = (z,x0,x1,y0,y1,attrs) => shape([[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]],attrs);
  const box = (x,y,z,w,l,h,[top,left,right] = ['#33404a','#1b242b','#11181d'],edge = '#4b5a65') => `<g stroke="${edge}" stroke-width=".9" stroke-linejoin="round">
    ${onY(y+l,x,x+w,z,z+h,`fill="${left}"`)}${onX(x+w,y,y+l,z,z+h,`fill="${right}"`)}${onZ(z+h,x,x+w,y,y+l,`fill="${top}"`)}</g>`;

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
    <radialGradient id="aura">
      <stop stop-color="#00e7ff" stop-opacity=".45"/><stop offset="1" stop-color="#00ccff" stop-opacity="0"/>
    </radialGradient>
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

  const range = n => [...Array(n).keys()];

  /* ---------- Where agents can walk ---------- */
  // Each station has a spot for two agents. Bays line the front right edge, one per agent.
  const nodes = {
    infra:[3.6,9.6], infra2:[3.6,10.7], web:[3.6,5.9], web2:[3.6,7], proposal:[6.4,3.5], proposal2:[7.5,3.5],
    daily:[10.7,4.7], daily2:[11.8,4.7], code:[8.1,9.8], code2:[9.2,9.8],
    a:[5.2,5.9], a2:[5.2,7], b:[5.2,9.6], b2:[5.2,10.7], c:[6.4,5.9], c2:[7.5,5.9], d:[10.7,5.9], d2:[11.8,5.9],
    e:[10.7,7.6], e2:[10.7,9.8], f:[10.7,11.2], g:[5.2,11.2], h:[8.1,11.2], h2:[9.2,11.2], bay1:[12,7.6], bay2:[12,9.8]
  };
  // [from, to, the station this stretch belongs to]. Each spot has its own way in, so nobody walks through a colleague.
  const edges = [['a','web','web'],['a2','web2','web'],['b','infra','infra'],['b2','infra2','infra'],['c','proposal','proposal'],
    ['c2','proposal2','proposal'],['d','daily','daily'],['d2','daily2','daily'],['h','code','code'],['h2','code2','code'],
    ['a','a2'],['a2','b'],['b','b2'],['b2','g'],['g','h'],['h','h2'],['h2','f'],['f','e2'],['e2','e'],['e','d'],['d','d2'],
    ['a','c'],['c','c2'],['c2','d'],['e','bay1'],['e2','bay2']];

  /* ---------- Stations ---------- */
  // Every .slot is one line of the report at that station. workspace.js colors as many as the report has.
  const pad = (x0,x1,y0,y1) => box(x0,y0,0,x1-x0,y1-y0,.13,['#1a2228','#10161a','#0c1114'],'#33404a') +
    onZ(.14,x0+.16,x1-.16,y0+.16,y1-.16,'class="pad-edge" fill="none" stroke-width="2.2"') +
    onZ(.14,x0+.3,x1-.3,y0+.3,y1-.3,'class="pad-pool" fill="#00d9e6"');
  const rack = y => box(1,y,.13,1.25,.84,2.95) + onX(2.26,y+.08,y+.76,.3,2.95,'fill="#05080a"') +
    range(9).map(u => `<path d="${d([[2.27,y+.15,.5+u*.27],[2.27,y+.5,.5+u*.27]],true)}" stroke="#2c3942" stroke-width="2"/><path d="${d([[2.27,y+.6,.5+u*.27],[2.27,y+.67,.5+u*.27]],true)}" stroke="#2c3942" stroke-width="3"/>`).join('');
  const bar = (points,width) => `<path d="${d(points,true)}" class="line" fill="none" stroke-width="${width}" stroke-linecap="round"/>`;
  const line = (points,width,extra='') => `<path d="${d(points,true)}" class="line type" pathLength="1" fill="none" stroke-width="${width}" ${extra}/>`;
  const screen = (face,plane,a0,a1,z0,z1) => face(plane,a0,a1,z0,z1,'fill="#05090c" stroke="#52626d" stroke-width="2" stroke-linejoin="round"');
  const bulbAt = at(6.4,1.95,1.02);
  const dish = at(1,4.35,3.2);
  const racks = [8.15,9.18,10.21];
  const stations = [
    { id:'infra', depth:11.4, label:[1.6,10.2,4.35], side:-1, art: pad(.6,4.2,7.8,11.4) + racks.map(rack).join('') +
      // Coolant line and its reservoir.
      `<path d="${d([[2.7,8.3,.15],[3.3,8.3,.15]],true)}" stroke="#48565f" stroke-width="7" stroke-linecap="round"/><path d="${d([[2.7,8.3,.17],[3.3,8.3,.17]],true)}" class="pipe" stroke-width="2.5" stroke-linecap="round"/>` +
      range(9).map(i => { const y = racks[i%3], z = .5 + [7,3,5,4,6,2,1,0,7][i]*.27; return `<g class="slot">${onX(2.28,y+.08,y+.76,z-.11,z+.13,'class="fill" opacity=".3"')}${bar([[2.28,y+.15,z],[2.28,y+.5,z]],2.4)}${bar([[2.28,y+.61,z],[2.28,y+.66,z]],3)}</g>`; }).join('') },
    { id:'web', depth:7.2, label:[1.2,6.6,4.6], side:-1, art: pad(.6,4.2,3.9,7.5) +
      `<path d="M${dish[0]} ${dish[1]+78}V${dish[1]}" stroke="#52626d" stroke-width="5"/><g transform="translate(${dish[0]} ${dish[1]-14}) rotate(-28)"><ellipse rx="30" ry="21" fill="#2b3740" stroke="#7d909c" stroke-width="2"/><ellipse rx="22" ry="14" fill="#1a2329"/><path d="M0 0L13-23" stroke="#93a4ae" stroke-width="2.5"/><circle cx="13" cy="-24" r="3.5" class="beacon"/></g>` +
      box(1,4.3,.13,.16,2.9,.7) + screen(onX,1.2,4.3,7.2,1.05,3.15) +
      range(12).map(i => { const y0 = 7.12 - (i%4)*.7, y1 = y0 - .64, z1 = 3.07 - Math.floor(i/4)*.67, z0 = z1 - .6; return onX(1.21,y0,y1,z0,z1,'fill="#0e161b"') +
        `<g class="slot">${onX(1.22,y0,y1,z0,z1,'class="fill" opacity=".2"')}${onX(1.22,y0,y1,z1-.12,z1,'class="fill" opacity=".9"')}${bar([[1.23,y0-.1,z1-.27],[1.23,y1+.12,z1-.27]],1.6)}${bar([[1.23,y0-.1,z1-.42],[1.23,y1+.28,z1-.42]],1.6)}</g>`; }).join('') +
      box(1.75,4.4,.13,.75,2.7,.6,['#8b979e','#46525b','#2c363d'],'#a5b1b8') +
      onZ(.75,1.95,2.35,5.2,6.3,'fill="#0b1216"') + onZ(.76,2,2.3,5.28,6.22,'class="keys" fill="none" stroke-width="1.6"') },
    { id:'code', depth:16.3, label:[8.35,7.5,3.4], side:1, art: pad(6.2,10,7.1,10.6) +
      box(6.6,7.6,.13,.22,1,.7) + box(9.35,7.6,.13,.22,1,.7) + box(6.5,7.5,.83,3.2,1.2,.1,['#8b979e','#46525b','#2c363d'],'#a5b1b8') +
      box(7.9,7.75,.93,.4,.25,.2) + screen(onY,7.9,7.1,9.1,1.1,2.55) +
      `<g class="glyph" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${d([[7.42,7.91,2.38],[7.25,7.91,2.24],[7.42,7.91,2.1]],true)}"/><path d="${d([[7.8,7.91,2.38],[7.97,7.91,2.24],[7.8,7.91,2.1]],true)}"/><path d="${d([[7.67,7.91,2.42],[7.55,7.91,2.06]],true)}"/></g>
      <path class="caret" d="${d([[8.55,7.91,2.24],[8.85,7.91,2.24]],true)}" stroke-width="3"/>` +
      range(5).map(i => { const x1 = 7.25 + [1.1,.8,1.4,.65,.95][i], z = 1.88 - i*.16, p = [[7.25,7.91,z],[x1,7.91,z]]; return `<path d="${d(p,true)}" stroke="#16242a" stroke-width="3"/><g class="slot">${line(p,3)}</g>`; }).join('') +
      onY(8.05,6.55,7.02,1.15,2.1,'class="holo"') + onY(8.05,9.18,9.62,1.15,2.1,'class="holo"') +
      onZ(.94,7.5,8.7,8.25,8.55,'fill="#0b1216"') + onZ(.95,7.58,8.62,8.3,8.5,'class="keys" fill="none" stroke-width="1.6"') },
    { id:'proposal', depth:8.3, label:[7.6,1.3,3.9], side:1, art: pad(4.6,8.2,.6,4.1) +
      // Work in progress: the pad is marked off with hazard stripes.
      `<g class="hazard" stroke-width="9" fill="none" stroke-dasharray="11 9">${`<path d="${d([[4.76,.76,.15],[8.04,.76,.15],[8.04,3.94,.15],[4.76,3.94,.15]])}"/>`}</g>` +
      box(5.5,1.05,.13,1.8,1.8,.42) + box(5.85,1.4,.55,1.1,1.1,.42,['#46545f','#232e36','#161e23']) +
      range(3).map(i => `<g class="slot">${bar([[5.7,2.86,.25+i*.1],[5.7+[1.2,.8,1][i],2.86,.25+i*.1]],2.4)}</g>`).join('') +
      `<g transform="translate(${bulbAt[0]} ${bulbAt[1]-104}) scale(1.12)"><ellipse class="bulb-glow" cy="58" rx="64" ry="58"/>
       <g class="bulb" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M-11 84c0-10-15-14-15-31a26 26 0 0 1 52 0c0 17-15 21-15 31Z" class="bulb-glass"/><path d="M-10 90H10M-8 96H8"/><path d="M0 83V62m-10-8 10 9 10-9" class="filament"/></g></g>` +
      [[7.55,1.2],[7.85,1.75]].map(([x,y]) => { const [cx,cy] = at(x,y,.13); return `<g transform="translate(${cx} ${cy})"><path d="M-9 0V-34a9 4.5 0 0 1 18 0V0a9 4.5 0 0 1-18 0Z" fill="#161e23" stroke="#52626d"/><path d="M-5.5-3V-29a5.5 2.5 0 0 1 11 0V-3a5.5 2.5 0 0 1-11 0Z" class="cell"/></g>`; }).join('') },
    { id:'daily', depth:13.4, label:[12.7,3,3.5], side:1, art: pad(8.9,12.5,1.6,5.2) +
      box(11.2,2,.13,1,1,1,['#3a4650','#202a31','#141b20']) + box(11.2,2,1.13,1,1,.09,['#dfe5e4','#9fb0b5','#7d8f95'],'#5d6b72') + box(11.25,2.05,1.22,.9,.9,.07,['#f1f4f3','#9fb0b5','#7d8f95'],'#5d6b72') +
      `<g class="sheet">${onY(2.75,9.75,10.75,1.2,2.75,'fill="#dfe5e4" stroke="#7d8f95"')}<path d="${d([[9.88,2.76,2.58],[10.3,2.76,2.58]],true)}" stroke="#0b1114" stroke-width="3.5"/>
       ${range(6).map(i => `<g class="slot ink">${bar([[9.88,2.76,2.4-i*.16],[9.88+[.72,.56,.75,.45,.68,.4][i],2.76,2.4-i*.16]],2.4)}</g>`).join('')}</g>` +
      box(9.4,2.85,.13,1.65,.95,1.2,['#46545f','#26313a','#161e23']) + `<path d="${d([[9.62,3.05,1.34],[10.85,3.05,1.34]],true)}" stroke="#030506" stroke-width="5" stroke-linecap="round"/>` +
      onY(3.81,9.55,10.1,.75,1.15,'fill="#061317" stroke="#52626d"') + `<path d="${d([[9.63,3.82,.95],[9.98,3.82,.95]],true)}" class="glyph" stroke-width="2.5"/>` +
      range(3).map(i => `<path d="${d([[10.3,3.82,1.12-i*.13],[10.85,3.82,1.12-i*.13]],true)}" stroke="${['#04dbed','#ff991c','#fa4225'][i]}" stroke-width="3"/>`).join('') }
  ];

  /* ---------- The slab, its glass and its bays ---------- */
  const glass = points => `<path d="${d(points)}" class="glass"/><path d="${d([points[2],points[3]],true)}" class="glass-rim"/>`;
  const wallY = (y,x0,x1,h=1.1) => glass([[x0,y,0],[x1,y,0],[x1,y,h],[x0,y,h]]);
  const wallX = (x,y0,y1,h=1.1) => glass([[x,y0,0],[x,y1,0],[x,y1,h],[x,y0,h]]);
  const lane = ([a,b,station]) => `<path class="lane ${station || 'spine'}" d="${d([nodes[a],nodes[b]],true)}"/>`;
  const vent = (x,y) => range(5).map(i => `<path d="${d([[x+i*.22,y],[x+i*.22,y+.9]],true)}" stroke="#0a0e11" stroke-width="3"/>`).join('');
  const bay = (n,accent) => { const [x,y] = at(...nodes['bay'+n]); return `<g class="bay ${accent ? 'taken' : ''}" style="--accent:${accent || '#52626d'}" transform="translate(${x} ${y})">
      <ellipse rx="42" ry="21.5" fill="#10171b" stroke="#33404a" stroke-width="2"/><ellipse rx="33" ry="16.5" class="bay-ring"/><ellipse rx="19" ry="9.5" class="bay-core"/></g>`; };
  const agents = window.Pilot.agents.slice(0,2); // The floor has two bays.
  const slab = `
    <path d="${d([[0,SIZE,0],[SIZE,SIZE,0],[SIZE,SIZE,-.75],[0,SIZE,-.75]])}" fill="#0f1519"/><path d="${d([[SIZE,0,0],[SIZE,SIZE,0],[SIZE,SIZE,-.75],[SIZE,0,-.75]])}" fill="#0a0f12"/>
    <path d="${d([[0,SIZE,-.36],[SIZE,SIZE,-.36],[SIZE,0,-.36]],true)}" fill="none" stroke="#25313a" stroke-width="1.5"/>
    ${onZ(0,0,SIZE,0,SIZE,'fill="url(#deck-top)" stroke="#43525d" stroke-width="1.6" stroke-linejoin="round"')}
    <path d="${range(6).map(i => d([[(i+1)*13/7,0],[(i+1)*13/7,SIZE]],true) + d([[0,(i+1)*13/7],[SIZE,(i+1)*13/7]],true)).join('')}" stroke="#0a0e11" stroke-width="1.6"/>
    ${vent(6.6,11.5)}${vent(11.3,11.4)}
    ${wallX(0,2.9,SIZE)}${wallY(0,3.4,SIZE)}${wallX(0,0,1.6)}${wallY(0,0,2)}
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <g stroke="#0a0e11" stroke-width="11">${edges.map(([a,b]) => `<path d="${d([nodes[a],nodes[b]],true)}"/>`).join('')}</g>
      ${edges.map(lane).join('')}
    </g>
    ${bay(1,agents[0].accent)}${bay(2,agents[1]?.accent)}`;

  /* ---------- An agent ---------- */
  // The helmet of the photograph: white shell, racing stripes, one cyan slash across a black visor.
  // The crown band, ear ring and pack carry the agent's own color.
  const joint = type => i => `<g data-part="${type}${i}">
    <path class="frame" stroke="#08121d" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path class="upper" stroke="url(#shell)" stroke-width="9" stroke-linecap="round"/>
    <path class="lower" stroke="#d8dddd" stroke-width="9" stroke-linecap="round"/>
    <use href="#${type === 'arm' ? 'hand' : 'shoe'}"/></g>`;
  const leg = joint('leg'), arm = joint('arm');
  const agent = ({ id, name, accent },index) => `<g class="walker" id="${index ? 'walker-' + id : 'walker'}" style="--accent:${accent}">
    <ellipse data-part="shadow" cy="2" rx="30" ry="11" fill="#02060a" opacity=".7"/>
    <ellipse cy="2" rx="24" ry="9" class="marker"/>
    <g data-part="pose">
      <g opacity=".88">${leg(0)}${arm(0)}</g>
      ${leg(1)}
      <g data-part="torso">
        <g class="front"><rect x="-19" y="-48" width="16" height="22" rx="4" fill="#1d2d3a" stroke="#778e9d" stroke-width="1.5"/><path d="M-18-45v13" class="accent" stroke-width="3"/></g>
        <rect x="-11" y="-43" width="23" height="20" rx="7" fill="#0c1824"/>
        <path d="M-14-45l5-6h18l7 7-4 14-20 1-6-5Z" fill="url(#shell)" stroke="#09121b" stroke-width="2"/>
        <g class="front"><path d="M3-44h10l-3 8H4Z" fill="#101c22"/><path d="M6-41h5" stroke="#25f6ed" stroke-width="2.5"/></g>
        <g class="rear"><rect x="-13" y="-49" width="23" height="24" rx="5" fill="#d5d9d8" stroke="#09121b" stroke-width="2"/><rect x="-8" y="-43" width="13" height="11" rx="2" class="accent-fill"/></g>
        <g data-part="helmet">
          <path d="M-22-56Q-28-63-24-78Q-20-92-2-93Q18-95 26-83L31-69Q32-58 27-52L18-46Q8-45-4-48Q-14-47-22-56Z" fill="url(#shell)" stroke="#09131e" stroke-width="2.5"/>
          <path d="M-22-81Q-15-92-2-93Q18-95 26-83L27.500-79Q14-86-2-85Q-13-84-22-78Z" class="accent-fill"/>
          <g class="front">
            <use href="#racing" transform="translate(-23 -75) rotate(-7) scale(.8)"/>
            <path d="M-4-75Q3-81 25-80Q32-79 32-68Q31-58 24-55L6-54Q-5-55-7-66Z" fill="url(#glass)" stroke="#667781" stroke-width="2"/>
            <path d="M-2-73q5-5 24-5" stroke="#95c8db" stroke-width="1.4" fill="none" opacity=".7"/>
            <g data-part="eyes"><ellipse cx="17" cy="-66" rx="21" ry="9" fill="url(#aura)"/><path d="M30.500-61.500Q14-62.500 1-71Q13-66.500 30.500-66.500Z" fill="#24f4ff" stroke="#24f4ff" stroke-width="1.2" stroke-linejoin="round"/></g>
            <path d="M8-50l12-1" stroke="#45596a" stroke-width="2"/>
          </g>
          <g class="rear"><path d="M6-84Q12-68 7-48" fill="none" stroke="#a3adb1" stroke-width="1.6"/><path d="M29-74L24-58" stroke="#0b1218" stroke-width="5" stroke-linecap="round"/><use href="#racing" transform="translate(-21 -77) rotate(-7) scale(1.05 .8)"/></g>
          <circle cx="-13" cy="-61" r="9" fill="url(#steel)" stroke="#101923" stroke-width="1.5"/>
          <circle cx="-13" cy="-61" r="5.500" fill="#141f29" class="accent" stroke-width="2.6"/>
        </g>
      </g>
      ${arm(1)}
      <g data-part="parcel" visibility="hidden"><path d="M-10-13H6l5 5V13H-10Z" fill="#dfe5e4" stroke="#0a111c" stroke-width="1.5"/><path d="M-6-5H6M-6 0H6M-6 5H2" stroke="#0b7d84" stroke-width="2"/></g>
    </g>
    <text y="-106" text-anchor="middle" class="name">${name}</text>
  </g>`;

  document.getElementById('floor-art').innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs>${defs}
      <radialGradient id="idea"><stop stop-color="#ffb45e" stop-opacity=".75"/><stop offset="1" stop-color="#ff951b" stop-opacity="0"/></radialGradient>
      <radialGradient id="deck-top" gradientUnits="userSpaceOnUse" cx="560" cy="350" r="560"><stop stop-color="#232d34"/><stop offset="1" stop-color="#12191d"/></radialGradient></defs>
    <ellipse cx="560" cy="430" rx="600" ry="255" fill="url(#aura)" opacity=".22"/>
    ${slab}
    <g id="routes">${agents.map(() => '<path class="route"/>').join('')}</g>
    <g id="props">${[...stations].sort((a,b) => a.depth - b.depth).map(s => `<g class="station" data-job="${s.id}" data-depth="${s.depth}">${s.art}</g>`).join('')}
      ${agents.map(agent).join('')}</g>
    <g pointer-events="none">${wallY(SIZE,0,3.6,1)}${wallY(SIZE,8.6,SIZE,1)}${wallX(SIZE,11.2,SIZE,1)}${wallX(SIZE,1.2,5.4,1)}</g>
  </svg>`;
  window.FloorArt = { at, nodes, edges, width:W, height:H, stations: Object.fromEntries(stations.map(s => [s.id,s])) };
})();
