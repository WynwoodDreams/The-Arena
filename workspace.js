// Knox at work. A replay walks him to a station, reads the actual report line by line, then drops
// the page into that day's slot in the record. Nothing here starts a job or claims one is running.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const P = window.Pilot, jobs = P.jobs;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${name}"></use></svg>`;
  const draw = (id,values) => Object.entries(values).forEach(([k,v]) => $(id).setAttribute(k,v));
  const move = (id,t) => draw(id,{transform:t});
  const clamp = (x,a=0,b=1) => Math.min(b,Math.max(a,x));
  const smooth = x => x*x*(3-2*x);

  // Every timing on the floor lives here.
  const T = { patrol:6500, inspect:2400, crouch:130, line:270, read:520, hold:620, preview:1700, toss:560, between:420, top:430, accel:1150 };
  const OUT = 'cubic-bezier(.16,1,.3,1)', ARC = 'cubic-bezier(.45,0,.75,.6)';

  const stage = $('workspace'), view = $('floor-scroll'), scene = $('floor-art');
  const bays = [...scene.querySelectorAll('.station')];
  const HOME = 100, stand = i => 300 + 200*i - 62;
  const symbols = { failed:'circle-x', missing:'circle-help', approval:'clipboard-check', review:'triangle-alert', passed:'circle-check', reported:'check' };
  const found = { failed:'Failed', missing:'Missing data', approval:'Needs approval', review:'Check result' };

  const dock = document.createElement('div');
  dock.id = 'today-label';
  $('stations').append(dock);
  const weeks = [], nodes = [], names = [];
  const buttons = jobs.map((job,index) => {
    const choose = () => { queue = []; play(index,results[job.id]); };
    // On the floor each station is only named. Its result and its week live in the pipeline.
    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'floor-btn';
    name.textContent = job.title;
    name.onclick = choose;
    // Pointing at a station makes him look that way.
    name.onpointerenter = () => { if (!act) glance = Math.sign(stand(index) - body.x); };
    name.onpointerleave = () => { glance = 0; };
    names.push(name);
    $('stations').append(name);
    const node = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'station-btn';
    btn.innerHTML = `<strong>${job.title}</strong><span class="station-state"></span>${icon(job.icon)}`;
    btn.onclick = choose;
    const week = document.createElement('div');
    week.className = 'week';
    weeks.push(week);
    const mark = document.createElement('i');
    mark.className = 'node-mark';
    const card = document.createElement('div');
    card.className = 'node-card';
    card.append(btn,week);
    node.append(mark,card);
    nodes.push(node);
    $('rail').append(node);
    return btn;
  });

  let results = {}, last = null, ready = false, act = null, focus = null, onRaw, onShow, queue = [], today = [];
  let frame = 0, lastFrame = 0, glance = 0, clocked = false, idle = 0, beat = 0;
  let previewRequested = location.hash === '#preview-code';
  const body = { x:HOME, v:0, dir:1, face:1, phase:0, lean:0, leanV:0, head:0, headV:0, reach:0, squash:0, t:0, carrying:false };

  const clock = row => new Date(row.created_at).toLocaleString('en-US',{
    timeZone:P.zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'
  }) + ' ET';
  const indexOf = row => row ? jobs.findIndex(j => j.id === P.jobId(row)) : -1;

  /* ---------- The report, as lines ---------- */
  const priority = ['failed','missing','approval','review'];
  function tone(text) {
    const kind = P.severity(text);
    return kind === 'reported' && /\bHTTP 2\d\d\b|\bpassed\b|\bsuccess\b/i.test(text) ? 'passed' : kind;
  }
  function linesOf(row) {
    const parts = P.details(row);
    if (P.jobId(row) === 'daily') return parts.filter(p => p.id !== 'notes').map(p => {
      const kinds = p.items.map(tone);
      const worst = priority.find(k => kinds.includes(k));
      return { kind: worst || (kinds.includes('passed') ? 'passed' : 'reported'), name:p.title,
        value: worst ? found[worst] : p.items.length > 1 ? p.items.length + ' results' : p.items[0] };
    });
    const asks = P.issues(row);
    const lines = parts.flatMap(p => p.items).map(text => {
      const pair = text.match(/^([^:]{1,38}):\s+(.+)$/);
      const kind = asks.some(a => a.kind === 'approval' && a.text === text) ? 'approval' : tone(text);
      return pair ? { kind, name:pair[1], value:pair[2] } : { kind, name:text, value:'' };
    });
    // Three or more results that say the same thing read as one line. Anything different keeps its own.
    const groups = [];
    for (const line of lines) {
      const same = line.value && groups.find(g => g.value && g.kind === line.kind && g.value === line.value);
      if (same) same.names.push(line.name); else groups.push({ ...line, names:[line.name] });
    }
    const noun = P.jobId(row) === 'web' ? 'sites' : 'results';
    return groups.flatMap(g => g.names.length > 2 ? [{ kind:g.kind, value:g.value, n:g.names.length, hint:g.names.join(', '),
      name:(g.names.length === lines.length ? 'All ' : '') + g.names.length + ' ' + noun }] : g.names.map(name => ({ kind:g.kind, name, value:g.value })));
  }
  const perSlot = lines => lines.flatMap(l => Array(l.n || 1).fill(l));
  function showLines(lines,done) {
    const room = 9;
    const shown = lines.length > room ? lines.slice(0,room-1) : lines;
    $('readout-lines').innerHTML = shown.map(l => `<li class="${l.kind} ${l.name.length > 44 ? 'long' : ''} ${done ? 'on' : ''}" >${icon(symbols[l.kind])}<b>${esc(l.name)}</b>${l.value ? `<span>${esc(l.value)}</span>` : ''}${l.hint ? `<small>${esc(l.hint)}</small>` : ''}</li>`).join('') +
      (lines.length > room ? `<li class="more ${done ? 'on' : ''}">${lines.length - shown.length} more in the report</li>` : '');
    return [...$('readout-lines').children];
  }
  function fillSlots(index,lines) {
    const slots = [...bays[index].querySelectorAll('.slot')];
    const each = perSlot(lines);
    slots.forEach((s,i) => { s.classList.remove('on','failed','missing','approval','review','passed','reported'); if (each[i]) s.classList.add(each[i].kind); });
    return slots.slice(0,each.length);
  }
  function say(index,when,row) {
    $('floor-job').textContent = index < 0 ? '' : jobs[index].title;
    $('floor-when').textContent = when;
    const tokens = Number(row?.token_usage);
    $('terminal-source').textContent = !row ? '' : `Reported as ${row.agent}` + (row.model === 'none' ? ', no AI used' : row.model ? `, model ${row.model}` : '') + (tokens > 0 ? `, ${tokens.toLocaleString('en-US')} tokens` : '');
    onShow?.(row || null);
  }
  function setAction(name,label) { $('floor-play').innerHTML = icon(name) + label; }

  /* ---------- Hermes' body ---------- */
  const joints = Object.fromEntries(['leg0','leg1','arm0','arm1'].map(id => [id,[...$(id).children]]));
  function limb(id,x,y,kx,ky,ex,ey,handY=0) {
    const [outline,upper,lower,tip] = joints[id];
    outline.setAttribute('d',`M${x} ${y}L${kx} ${ky} ${ex} ${ey}`);
    upper.setAttribute('d',`M${x} ${y}L${x+(kx-x)*.76} ${y+(ky-y)*.76}`);
    lower.setAttribute('d',`M${ex+(kx-ex)*.69} ${ey+(ky-ey)*.69}L${ex} ${ey}`);
    tip.setAttribute('transform',`translate(${ex} ${ey+handY})`);
  }
  function pose() {
    const { x,face,phase,v,lean,head,reach,squash,t,carrying } = body;
    const speed = Math.abs(v), motion = clamp(speed/110), run = clamp((speed-150)/280);
    const S = 55 + 34*run;
    const rise = motion*(2.6+2.6*run)*Math.abs(Math.sin(phase*2*Math.PI)) - squash*7 + (1-motion)*Math.sin(t*.0021)*.7;
    const tap = Math.sin(t*.024)*reach;
    move('walker',`translate(${x.toFixed(2)} 158) scale(1.06)`);
    // He turns through a three-quarter view, never edge-on.
    move('pose',`scale(${((face < 0 ? -1 : 1)*(.66+.34*Math.abs(face))).toFixed(3)} 1)`);
    move('torso',`translate(0 ${-rise}) rotate(${lean+reach*5} 0 -28)`);
    move('helmet',`rotate(${head+reach*(3+2*tap)} 0 -49)`);
    const blink = t%3100 < 110 && t > 300 ? .1 : 1;
    move('eyes',`translate(0 -66) scale(1 ${blink}) translate(0 66)`);
    draw('shadow',{rx:36-rise*1.2});
    for (let i=0;i<2;i++) {
      const side = i ? -1 : 1;
      const u = (((phase+i*.5)%1)+1)%1;
      // A planted foot moves back exactly as fast as he moves forward, then swings to the next foothold.
      const stride = u<.5 ? .25-u : -.25+.5*smooth((u-.5)*2);
      const lift = u<.5 ? 0 : Math.sin((u-.5)*Math.PI*2)*(9+5*run);
      const foot = side*6 + motion*S*stride;
      const ankle = -8-motion*lift;
      const hip = -26-rise;
      limb('leg'+i,side*5,hip,(foot+side*5)/2+4+lift*motion*.5+squash*3,(hip+ankle)/2-2,foot,ankle,8);
      const swing = -motion*stride*(65+20*run);
      let handX = 5+side*12+swing, handY=-21-rise-Math.abs(swing)*.34;
      if (i) {
        const pull = carrying ? 1 : reach;
        handX += ((carrying ? 25 : 40+tap*4)-handX)*pull;
        handY += ((carrying ? -36-rise : -52-rise+5*tap)-handY)*pull;
        move('parcel',`translate(${handX+4} ${handY-9}) rotate(-6)`);
      }
      limb('arm'+i,side*9,-42-rise,(side*9+handX)*.5-3,(handY-42-rise)*.5+7,handX,handY);
    }
    draw('parcel',{visibility:carrying?'visible':'hidden'});
  }
  function spring(name,target,dt,k,c) {
    body[name+'V'] += (k*(target-body[name]) - c*body[name+'V'])*dt;
    body[name] += body[name+'V']*dt;
  }
  // Accelerate, cruise, and brake to land exactly on the target. Lean and head follow late, so stops settle.
  function travel(dt) {
    const before = body.v;
    if (act?.mode === 'walk') {
      const gap = act.x - body.x, way = Math.sign(gap) || body.dir;
      if (act.ms > T.crouch) {
        const brake = Math.sqrt(2*T.accel*Math.abs(gap));
        let v = body.v*way;
        v = Math.min(v + T.accel*dt, T.top, brake);
        const dx = Math.min(Math.abs(gap), Math.max(0,v*dt));
        body.x += dx*way; body.v = v*way;
        body.phase += dx/(55 + 34*clamp((v-150)/280));
        if (Math.abs(act.x-body.x) < .4) { body.x = act.x; body.v = 0; }
      }
      body.dir = way;
    } else {
      body.v = 0;
      if (!act && glance) body.dir = glance;
      else if (act || focus) body.dir = 1;
    }
    const a = (Math.abs(body.v)-Math.abs(before))/dt/T.accel;
    const speed = Math.abs(body.v)/T.top;
    const crouching = act?.mode === 'walk' && act.ms < T.crouch;
    spring('lean', crouching ? -4 : speed*9 + clamp(a,-1.2,1.2)*7, dt, 300, 17);
    spring('head', crouching ? 3 : -speed*6 - clamp(a,-1.2,1.2)*6, dt, 210, 12);
    body.squash += ((crouching ? 1 : 0) - body.squash)*(1-Math.exp(-dt*24));
    body.face += (body.dir-body.face)*(1-Math.exp(-dt*20));
    body.reach += ((act?.mode === 'work' || act?.mode === 'inspect' ? 1 : 0) - body.reach)*(1-Math.exp(-dt*13));
  }
  function follow() {
    if (view.scrollWidth > view.clientWidth+2) view.scrollLeft = body.x/1200*view.scrollWidth - view.clientWidth*.42;
  }

  /* ---------- One replay ---------- */
  const visible = () => {
    const r = view.getBoundingClientRect();
    return !document.hidden && !$('drawer').open && r.bottom > 60 && r.top < innerHeight;
  };
  // A replay keeps writing to the terminal when the floor is scrolled away. The rounds wait.
  const running = () => visible() || (act && !act.quiet && !document.hidden && !$('drawer').open);
  function start() {
    if (frame || (reduced.matches && !act) || !running()) return;
    lastFrame = 0;
    frame = requestAnimationFrame(step);
  }
  function step(now) {
    frame = 0;
    if (!running()) return;
    const ms = lastFrame ? Math.min(50,now-lastFrame) : 16;
    lastFrame = now;
    body.t += ms;
    if (act) { act.ms += ms; idle = 0; advance(); }
    else if (ready && !reduced.matches && (idle += ms) > T.patrol) patrol();
    // Two half steps keep the springs steady when frames are slow.
    if (ms > 0) { travel(ms/2000); travel(ms/2000); }
    pose();
    if (act?.mode === 'walk' && !act.patrol) follow();
    frame = requestAnimationFrame(step);
  }
  const enter = mode => { act.mode = mode; act.ms = 0; };
  function advance() {
    if (act.mode === 'walk' && body.x === act.x) {
      if (act.patrol) { enter('inspect'); if (act.index >= 0) bays[act.index].classList.add('working'); return; }
      enter('work');
      if (!act.quiet) { bays[act.index].classList.add('working'); stage.classList.add('reading'); }
      if (act.quiet) finish();
    } else if (act.mode === 'inspect') {
      if (act.ms > (act.index < 0 ? 900 : T.inspect)) { bays[act.index]?.classList.remove('working'); act = null; idle = 0; }
    } else if (act.mode === 'work') {
      while (act.shown < act.items.length && act.ms > 180 + act.shown*T.line) reveal(act.shown++);
      const end = act.row ? 180 + act.items.length*T.line + T.read : T.preview;
      if (act.ms > end) {
        stage.classList.remove('reading');
        bays[act.index].classList.remove('working');
        if (!act.row) return finish();
        body.carrying = true;
        enter('hold');
      }
    } else if (act.mode === 'hold' && act.ms > T.hold) {
      body.carrying = false;
      enter('toss');
      deliver(act.row,act.index,act);
    } else if (act.mode === 'toss' && act.ms > T.toss + T.between) finish();
  }
  // Between replays he makes the rounds of the stations that reported today. It is ambience: the
  // report on screen does not change, and nothing here says a job is running.
  function patrol() {
    idle = 0;
    const stops = today.map((c,i) => c.row ? i : -2).filter(i => i > -2);
    if (!stops.length) return;
    const here = stops.findIndex(i => Math.abs(stand(i) - body.x) < 2);
    const index = stops.length === 1 ? (here < 0 ? stops[0] : -1) : stops[(Math.max(here,0) + 1 + (beat++ % (stops.length - 1))) % stops.length];
    act = { index, row:null, quiet:true, patrol:true, mode:'walk', x:index < 0 ? HOME : stand(index), ms:0, shown:0, items:[], slots:[] };
  }
  function reveal(i) {
    act.items[i]?.classList.add('on');
    act.slots.slice(act.cuts[i], i === act.items.length - 1 ? act.slots.length : act.cuts[i+1]).forEach(s => s.classList.add('on'));
    if (!reduced.matches) $('slash').animate([{filter:'brightness(2)',opacity:1},{filter:'brightness(1)',opacity:.8}],{duration:T.line*1.1,easing:OUT});
  }
  // The finished page falls into the slot it belongs to: today's cell, or an older day in the record.
  function slotFor(row,index) {
    const cell = [...document.querySelectorAll('#rail .day[data-row]')].find(el => el.dataset.row === row.id);
    return cell || buttons[index];
  }
  function deliver(row,index,owner) {
    const target = slotFor(row,index);
    const from = $('parcel').getBoundingClientRect(), to = target.getBoundingClientRect();
    const page = document.createElement('i');
    page.className = 'flying-page';
    document.body.append(page);
    const x0 = from.left+scrollX, y0 = from.top+scrollY;
    const x1 = to.left+scrollX+22, y1 = Math.min(to.top+to.height/2, innerHeight+40)+scrollY-12;
    const at = (x,y,r,s) => `translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`;
    const flight = page.animate([
      { transform:at(x0,y0,-6,1), easing:'cubic-bezier(.2,.7,.4,1)' },
      { transform:at(x0+(x1-x0)*.4,y0-34,10,1.12), offset:.38, easing:ARC },
      { transform:at(x1,y1,0,.62), opacity:1, offset:.94 },
      { transform:at(x1,y1+4,0,.5), opacity:0 }
    ],{duration:T.toss,fill:'forwards'});
    flight.onfinish = () => { page.remove(); if (act === owner) land(target,index); };
  }
  function land(target,index) {
    buttons[index].classList.remove('pending');
    target.classList.remove('landed'); void target.offsetWidth; target.classList.add('landed');
  }

  function play(index,row,automatic=false) {
    if (index < 0) return;
    clearWork();
    stage.classList.add('playing');
    focus = row || null;
    glance = 0;
    const lines = row ? linesOf(row) : [{ kind:'reported', name:jobs[index].description, value:'' }];
    say(index, row ? (automatic ? 'New report, ' : 'Replay, ') + clock(row) : 'Preview, animation only',row);
    setAction('chevron-right','Skip');
    $('floor-day').hidden = true;
    $('floor-result').hidden = !row;
    mark(index);
    const cuts = [0];
    lines.forEach(l => cuts.push(cuts.at(-1) + (l.n || 1)));
    act = { index, row, automatic, mode:'walk', x:stand(index), ms:0, shown:0, cuts, items:showLines(lines,false), slots:row ? fillSlots(index,lines) : [] };
    if (automatic) buttons[index].classList.add('pending');
    if (reduced.matches) { body.x = act.x; finish(); return; }
    // Nobody is watching him walk, so he starts at the station.
    if (!visible()) { body.x = act.x; body.v = 0; }
    start();
  }
  function mark(index) { [buttons,names,nodes].forEach(set => set.forEach((b,i) => b.classList.toggle('selected',i === index))); }
  function clearWork() {
    act = null;
    body.carrying = false;
    stage.classList.remove('playing','reading');
    bays.forEach(b => b.classList.remove('working'));
    buttons.forEach(b => b.classList.remove('pending'));
    document.querySelectorAll('.flying-page').forEach(el => el.remove());
    bays.forEach((_,i) => light(today[i],i));
  }
  function finish() {
    const done = act;
    if (queue.length) { const next = queue.shift(); return play(indexOf(next),next); }
    if (done && !done.quiet) body.x = done.x;
    rest(focus || last, !!done?.row);
  }
  // At rest he stands at the station whose report is on screen.
  function rest(row = last, replayed = false) {
    queue = [];
    clearWork();
    body.v = 0;
    const index = indexOf(row);
    focus = index >= 0 ? row : null;
    if (focus) {
      say(index,(replayed && focus !== last ? 'Replayed, ' : 'Latest, ') + clock(focus),focus);
      const lines = linesOf(focus);
      showLines(lines,true);
      fillSlots(index,lines).forEach(s => s.classList.add('on'));
    } else {
      say(-1,'');
      $('readout-lines').innerHTML = `<li class="on long reported"><b>${ready ? 'No reports yet. The first one appears here when it arrives.' : $('access').hidden ? 'Reading Knox’s reports.' : 'Locked. Knox’s reports print here once you unlock the Arena.'}</b></li>`;
    }
    mark(index);
    setAction(focus ? 'refresh-cw' : 'eye',focus ? 'Replay' : 'Preview the floor');
    $('floor-result').hidden = !focus;
    $('floor-day').hidden = today.filter(c => c.row).length < 2;
    pose();
    start();
  }

  /* ---------- Station lights: lit means today's report arrived ---------- */
  function light(cell,index) {
    const bay = bays[index];
    bay.classList.remove('done','late','missed','upcoming','due','next');
    if (!cell) { fillSlots(index,[]); return; }
    bay.classList.add(cell.row ? 'done' : cell.state);
    if (cell.next) bay.classList.add('next');
    fillSlots(index,cell.row ? linesOf(cell.row) : []).forEach(s => s.classList.add('on'));
  }
  function shift(cells) {
    today = cells;
    if (!act) {
      bays.forEach((_,i) => light(cells[i],i));
      const i = indexOf(focus);
      if (i >= 0) fillSlots(i,linesOf(focus)).forEach(s => s.classList.add('on'));
      $('floor-day').hidden = cells.filter(c => c.row).length < 2;
    }
  }
  function setClock(minutes) {
    const x = 100 + (minutes/60-3)*200/3;
    $('day-rail').setAttribute('d',`M${x < 0 ? 0 : -1200} 1.5H${Math.max(0,x)}`);
    $('now-tab').style.left = clamp(x,72,1128)/12 + '%';
  }

  $('floor-play').onclick = () => {
    if (act && !act.quiet) {
      queue = [];
      const { index,row } = act;
      if (row) { focus = row; body.x = stand(index); }
      rest(row || last,!!row);
      if (row) land(slotFor(row,index),index);
    } else { queue = []; play(focus ? indexOf(focus) : 2,focus); }
  };
  $('floor-day').onclick = () => {
    const rows = today.map(c => c.row).filter(Boolean);
    clearWork();
    play(indexOf(rows[0]),rows[0]);
    queue = rows.slice(1);
  };
  $('floor-result').onclick = () => { if (focus) onRaw(focus); };
  document.addEventListener('visibilitychange',start);
  $('drawer').addEventListener('close',start);
  new IntersectionObserver(start,{rootMargin:'-60px 0px 0px'}).observe(view);
  reduced.addEventListener('change',() => rest(last));

  // The photograph shifts a few pixels against the pointer. The rack lights and visor are registered to it.
  if (matchMedia('(hover:hover) and (pointer:fine)').matches) stage.addEventListener('pointermove',e => {
    if (reduced.matches) return;
    $('photo').style.translate = `${(.5-e.clientX/innerWidth)*14}px ${(.5-e.clientY/innerHeight)*6}px`;
  });

  function update(rows,unlocked,openRow,shown) {
    onRaw = openRow; onShow = shown;
    results = Object.fromEntries(jobs.map(job => [job.id,rows.find(r => P.jobId(r) === job.id)]));
    buttons.forEach((b,i) => {
      b.title = (results[jobs[i].id] ? 'Replay ' : 'Preview ') + jobs[i].title.toLowerCase();
    });
    const recent = rows.find(r => P.jobId(r) !== 'other') || null;
    const age = recent ? Date.now()-Date.parse(recent.created_at) : Infinity;
    // Only an actual new record can trigger an automatic replay. A schedule alone never animates.
    const arrived = unlocked && recent && recent.id !== last?.id && age >= -30000 && age <= 120000;
    const changed = unlocked !== ready || recent?.id !== last?.id;
    last = recent;
    ready = unlocked;
    if (!unlocked) { clocked = false; body.x = HOME; focus = null; }
    if (arrived) {
      previewRequested = false;
      queue = [];
      play(indexOf(recent),recent,true);
    } else if (changed || !unlocked) {
      const from = body.x;
      rest();
      // On unlock he walks from the dock to the station he reported from last.
      if (unlocked && recent && !clocked && !reduced.matches && !previewRequested) {
        body.x = from;
        act = { index:indexOf(recent), row:null, quiet:true, mode:'walk', x:stand(indexOf(recent)), ms:0, shown:0, items:[], slots:[] };
        start();
      } else if (recent) { body.x = stand(indexOf(recent)); pose(); follow(); }
      clocked = unlocked;
    }
  }
  function previewCode() {
    previewRequested = false;
    if (!act || act.quiet) {
      play(2,results.code || null);
      stage.scrollIntoView({block:'end'});
    }
  }
  addEventListener('hashchange',() => { if (location.hash === '#preview-code') previewCode(); });
  window.HermesFloor = { update, shift, setClock, buttons, weeks, nodes, dock,
    offerPreview() { if (previewRequested) previewCode(); },
    replay(row) { queue = []; view.scrollIntoView({block:'center',behavior:'instant'}); play(indexOf(row),row); }
  };
  rest();
})();
