// Knox at work. A replay walks him to a station, reads the actual report line by line, then drops
// the page into that day's slot in the record. Nothing here starts a job or claims one is running.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const P = window.Pilot, jobs = P.jobs;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${name}"></use></svg>`;
  const draw = (el,values) => Object.entries(values).forEach(([k,v]) => el.setAttribute(k,v));
  const move = (el,t) => el.setAttribute('transform',t);
  const clamp = (x,a=0,b=1) => Math.min(b,Math.max(a,x));
  const smooth = x => x*x*(3-2*x);

  // Every timing on the floor lives here.
  const T = { patrol:6500, inspect:2400, crouch:130, line:270, read:520, hold:620, preview:1700, toss:560, between:420, top:300, accel:950 };
  const OUT = 'cubic-bezier(.16,1,.3,1)', ARC = 'cubic-bezier(.45,0,.75,.6)';

  const stage = $('workspace'), view = $('floor-scroll'), scene = $('floor-art');
  const Art = window.FloorArt;
  const bays = jobs.map(j => scene.querySelector(`.station[data-job="${j.id}"]`));
  const lanes = jobs.map(j => [...scene.querySelectorAll('.lane.' + j.id)]);
  const symbols = { failed:'circle-x', missing:'circle-help', approval:'clipboard-check', review:'triangle-alert', passed:'circle-check', reported:'check' };
  const found = { failed:'Failed', missing:'Missing data', approval:'Needs approval', review:'Check result' };

  const weeks = [], nodes = [], names = [];
  const buttons = jobs.map((job,index) => {
    const choose = () => { queue = []; play(index,results[job.id]); };
    // On the floor each station is only named. Its result and its week live in the pipeline.
    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'floor-btn';
    name.innerHTML = `<strong>${job.title}</strong><span></span>`;
    const { label, side } = Art.stations[job.id], [lx,ly] = Art.at(...label);
    name.style.cssText = `left:${lx/Art.width*100}%;top:${ly/Art.height*100}%;--skew:${side*27}deg`;
    name.onclick = choose;
    // Pointing at a station makes him look that way.
    name.onpointerenter = () => { if (!act) glance = Math.sign(Art.at(...Art.nodes[job.id])[0] - lead.x); };
    name.onpointerleave = () => { glance = 0; };
    names.push(name);
    $('stations').append(name);
    bays[index].addEventListener('click',choose);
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
  let frame = 0, lastFrame = 0, glance = 0, clocked = false;
  let previewRequested = location.hash === '#preview-code';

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
    $('terminal-source').textContent = !row ? '' : `Reported as ${row.agent}` + (row.model ? `, model ${row.model}` : '') + (tokens > 0 ? `, ${tokens.toLocaleString('en-US')} tokens` : '');
    onShow?.(row || null);
  }
  function setAction(name,label) { $('floor-play').innerHTML = icon(name) + label; }

  /* ---------- The tracks ---------- */
  const spot = Object.fromEntries(Object.entries(Art.nodes).map(([k,p]) => [k,Art.at(...p)]));
  const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const next = {};
  for (const [a,b] of Art.edges) { (next[a] ||= []).push(b); (next[b] ||= []).push(a); }
  // Shortest way along the tracks, as a list of nodes.
  function path(from,to) {
    const best = { [from]:0 }, via = {}, open = new Set([from]);
    while (open.size) {
      const at = [...open].reduce((a,b) => best[a] <= best[b] ? a : b);
      open.delete(at);
      if (at === to) break;
      for (const n of next[at]) {
        const cost = best[at] + dist(spot[at],spot[n]);
        if (!(cost >= best[n])) { best[n] = cost; via[n] = at; open.add(n); }
      }
    }
    const list = [to];
    while (list[0] !== from) list.unshift(via[list[0]]);
    return { list, cost:best[to] };
  }

  /* ---------- An agent on the floor ---------- */
  const props = $('props'), S = 1.02;
  function walker(agent,index) {
    const el = $(index ? 'walker-' + agent.id : 'walker');
    const part = Object.fromEntries([...el.querySelectorAll('[data-part]')].map(p => [p.dataset.part,p]));
    const joints = Object.fromEntries(['leg0','leg1','arm0','arm1'].map(k => [k,[...part[k].children]]));
    const trail = $('routes').children[index];
    const home = 'bay' + Math.min(index+1,2);
    // Everyone after the lead uses the second spot at each station, so two agents can share one.
    const node = id => index ? id + '2' : id;
    const me = { agent, el, part, home, node, x:spot[home][0], y:spot[home][1], edge:[home,home], points:[], v:0, dir:-1, face:-1, phase:0,
      lean:0, leanV:0, head:0, headV:0, reach:0, squash:0, t:index*900, wait:0, crouch:0, carrying:false, up:false, working:false, depth:0, shiftX:0, shiftY:0 };
    function place(id) { [me.x,me.y] = spot[id]; me.edge = [id,id]; me.points = []; me.v = 0; el.dataset.at = id; trail.setAttribute('d',''); }
    // Set off from wherever he is, even halfway down a track.
    me.go = (id,amber) => {
      const here = [me.x,me.y], [a,b] = me.edge;
      const options = [a,b].map(n => { const p = path(n,id); return { nodes:p.list, cost:p.cost + dist(here,spot[n]) }; }).sort((p,q) => p.cost - q.cost);
      const before = me.points[0];
      me.points = options[0].nodes.map(n => ({ id:n, at:spot[n] }));
      // Already past the first corner of the best way: do not step back to it.
      if (me.points.length > 1 && dist(here,me.points[0].at) < .5) { me.edge = [me.points[0].id,me.points[1].id]; me.points.shift(); }
      if (!me.points.length || (me.points.length === 1 && dist(here,me.points[0].at) < .5)) return place(id);
      const turned = !before || before.id !== me.points[0].id;
      if (turned) { me.v = 0; me.crouch = T.crouch; }
      delete el.dataset.at;
      trail.classList.toggle('amber',!!amber);
    };
    me.place = place;
    Object.defineProperty(me,'moving',{ get:() => me.points.length > 0 });
    const left = () => me.points.reduce((sum,p,i) => sum + dist(i ? me.points[i-1].at : [me.x,me.y],p.at),0);
    function spring(name,target,dt,k,c) {
      me[name+'V'] += (k*(target-me[name]) - c*me[name+'V'])*dt;
      me[name] += me[name+'V']*dt;
    }
    // Accelerate, cruise, ease through corners and brake to land on the spot. Lean and head follow late, so stops settle.
    me.update = dt => {
      const before = me.v;
      if (me.points.length) {
        if (me.crouch > 0) me.crouch -= dt*1000;
        else {
          me.v = Math.min(me.v + T.accel*dt, T.top, Math.sqrt(2*T.accel*left()) + 1);
          let step = me.v*dt;
          me.phase += step/(S*(55 + 34*clamp((me.v-150)/280)));
          while (step > 0 && me.points.length) {
            const goal = me.points[0], gap = dist([me.x,me.y],goal.at);
            if (gap <= step + .3) {
              [me.x,me.y] = goal.at; step -= gap; me.points.shift();
              me.edge = me.points.length ? [goal.id,me.points[0].id] : [goal.id,goal.id];
              if (me.points.length) me.v *= .78; else { me.v = 0; el.dataset.at = goal.id; trail.setAttribute('d',''); }
            } else { me.x += (goal.at[0]-me.x)/gap*step; me.y += (goal.at[1]-me.y)/gap*step; step = 0; }
          }
        }
        if (me.points.length) { me.dir = Math.sign(me.points[0].at[0]-me.x) || me.dir; me.up = me.points[0].at[1] < me.y - .5; }
      }
      const a = (me.v-before)/dt/T.accel, speed = me.v/T.top, crouching = me.points.length && me.crouch > 0;
      spring('lean', crouching ? -4 : speed*8 + clamp(a,-1.2,1.2)*6, dt, 300, 17);
      spring('head', crouching ? 3 : -speed*5 - clamp(a,-1.2,1.2)*5, dt, 210, 12);
      me.squash += ((crouching ? 1 : 0) - me.squash)*(1-Math.exp(-dt*24));
      me.face += (me.dir-me.face)*(1-Math.exp(-dt*20));
      // Keep right when a colleague is close, so two agents pass each other.
      let sx = 0, sy = 0;
      if (me.points.length && crew.some(o => o !== me && dist([o.x,o.y],[me.x,me.y]) < 120)) {
        const to = me.points[0].at, gap = dist([me.x,me.y],to) || 1;
        sx = -(to[1]-me.y)/gap*17; sy = (to[0]-me.x)/gap*17;
      }
      me.shiftX += (sx-me.shiftX)*(1-Math.exp(-dt*6)); me.shiftY += (sy-me.shiftY)*(1-Math.exp(-dt*6));
      me.reach += ((me.working ? 1 : 0) - me.reach)*(1-Math.exp(-dt*13));
    };
    function limb(id,x,y,kx,ky,ex,ey,handY=0) {
      const [outline,upper,lower,tip] = joints[id];
      outline.setAttribute('d',`M${x} ${y}L${kx} ${ky} ${ex} ${ey}`);
      upper.setAttribute('d',`M${x} ${y}L${x+(kx-x)*.76} ${y+(ky-y)*.76}`);
      lower.setAttribute('d',`M${ex+(kx-ex)*.69} ${ey+(ky-ey)*.69}L${ex} ${ey}`);
      tip.setAttribute('transform',`translate(${ex} ${ey+handY})`);
    }
    me.pose = () => {
      const { face,phase,v,lean,head,reach,squash,t,carrying } = me;
      const motion = clamp(v/110), run = clamp((v-150)/280);
      const stepLength = 55 + 34*run;
      const rise = motion*(2.6+2.6*run)*Math.abs(Math.sin(phase*2*Math.PI)) - squash*7 + (1-motion)*Math.sin(t*.0021)*.7;
      const tap = Math.sin(t*.024)*reach;
      el.classList.toggle('back',me.points.length ? me.up : me.working);
      el.classList.toggle('busy',me.working);
      move(el,`translate(${(me.x+me.shiftX).toFixed(2)} ${(me.y+me.shiftY).toFixed(2)}) scale(${S})`);
      // He turns through a three-quarter view, never edge-on.
      move(part.pose,`scale(${((face < 0 ? -1 : 1)*(.66+.34*Math.abs(face))).toFixed(3)} 1)`);
      move(part.torso,`translate(0 ${-rise}) rotate(${lean+reach*5} 0 -28)`);
      move(part.helmet,`rotate(${head+reach*(3+2*tap)} 0 -49)`);
      const blink = t%3100 < 110 && t > 300 ? .1 : 1;
      move(part.eyes,`translate(0 -66) scale(1 ${blink}) translate(0 66)`);
      draw(part.shadow,{rx:30-rise});
      for (let i=0;i<2;i++) {
        const side = i ? -1 : 1;
        const u = (((phase+i*.5)%1)+1)%1;
        // A planted foot moves back exactly as fast as he moves forward, then swings to the next foothold.
        const stride = u<.5 ? .25-u : -.25+.5*smooth((u-.5)*2);
        const lift = u<.5 ? 0 : Math.sin((u-.5)*Math.PI*2)*(9+5*run);
        const foot = side*6 + motion*stepLength*stride;
        const ankle = -8-motion*lift;
        const hip = -26-rise;
        limb('leg'+i,side*5,hip,(foot+side*5)/2+4+lift*motion*.5+squash*3,(hip+ankle)/2-2,foot,ankle,8);
        const swing = -motion*stride*(65+20*run);
        let handX = 5+side*12+swing, handY=-21-rise-Math.abs(swing)*.34;
        if (i) {
          const pull = carrying ? 1 : reach;
          handX += ((carrying ? 25 : 34+tap*4)-handX)*pull;
          handY += ((carrying ? -36-rise : -46-rise+5*tap)-handY)*pull;
          move(part.parcel,`translate(${handX+4} ${handY-9}) rotate(-6)`);
        }
        limb('arm'+i,side*9,-42-rise,(side*9+handX)*.5-3,(handY-42-rise)*.5+7,handX,handY);
      }
      draw(part.parcel,{visibility:carrying?'visible':'hidden'});
      if (me.points.length) trail.setAttribute('d',`M${me.x.toFixed(1)} ${me.y.toFixed(1)}` + me.points.map(p => `L${p.at[0].toFixed(1)} ${p.at[1].toFixed(1)}`).join(''));
      // Nearer things are drawn later. Depth on the floor grows straight down the screen.
      me.depth = (me.y + me.shiftY - Art.at(0,0)[1])/(Art.at(1,0)[1] - Art.at(0,0)[1]);
      const after = [...props.children].find(o => o !== el && (o.dataset.depth !== undefined ? +o.dataset.depth : crew.find(w => w.el === o)?.depth ?? 0) > me.depth) || null;
      if (el.nextElementSibling !== after) props.insertBefore(el,after);
    };
    place(home);
    return me;
  }
  const crew = [];
  P.agents.slice(0,2).forEach((a,i) => crew.push(walker(a,i)));
  const lead = crew[0];
  const pose = () => crew.forEach(w => w.pose());
  // An amber track leads to a station that is still waiting or has something to look at.
  const amber = index => bays[index]?.classList.contains('amber');
  function follow() {
    if (view.scrollWidth > view.clientWidth+2) view.scrollLeft = lead.x/Art.width*view.scrollWidth - view.clientWidth*.5;
  }
  // Who is standing at which station, shown in that agent's color.
  function presence() {
    bays.forEach((bay,i) => {
      const who = crew.find(w => !w.moving && w.el.dataset.at === w.node(jobs[i].id));
      bay.classList.toggle('manned',!!who);
      for (const el of [bay,names[i],nodes[i]]) who ? el.style.setProperty('--agent',who.agent.accent) : el.style.removeProperty('--agent');
    });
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
    if (act) { act.ms += ms; advance(); }
    if (!reduced.matches) crew.forEach(w => rounds(w,ms));
    // Two half steps keep the springs steady when frames are slow.
    if (!lead.moving && !lead.working && glance) lead.dir = glance;
    if (ms > 0) crew.forEach(w => { w.t += ms; w.update(ms/2000); w.update(ms/2000); });
    pose(); presence();
    if (act?.mode === 'walk') follow();
    frame = requestAnimationFrame(step);
  }
  const enter = mode => { act.mode = mode; act.ms = 0; };
  function advance() {
    if (act.mode === 'walk' && !lead.moving) {
      if (act.quiet) return finish();
      enter('work');
      lead.working = true;
      bays[act.index].classList.add('working'); stage.classList.add('reading');
    } else if (act.mode === 'work') {
      while (act.shown < act.items.length && act.ms > 180 + act.shown*T.line) reveal(act.shown++);
      const end = act.row ? 180 + act.items.length*T.line + T.read : T.preview;
      if (act.ms > end) {
        stage.classList.remove('reading');
        bays[act.index].classList.remove('working');
        lead.working = false;
        if (!act.row) return finish();
        lead.carrying = true;
        enter('hold');
      }
    } else if (act.mode === 'hold' && act.ms > T.hold) {
      lead.carrying = false;
      enter('toss');
      deliver(act.row,act.index,act);
    } else if (act.mode === 'toss' && act.ms > T.toss + T.between) finish();
  }
  // Between replays each agent makes rounds of the stations that reported today, looks each one over,
  // and stops by the bay. It is ambience: the report on the terminal does not change, and nothing
  // here says a job is running. The lead's rounds wait while he replays a report.
  function rounds(w,ms) {
    if (!ready || w.moving || (w === lead && act)) return;
    w.wait += ms;
    if (w.working) {
      if (w.wait > T.inspect) { w.working = false; w.wait = 0; bays[w.stop]?.classList.remove('working'); }
      return;
    }
    if (w.arriving) {
      w.arriving = false; w.wait = 0;
      if (w.stop >= 0) { w.working = true; w.dir = side(w.stop); bays[w.stop].classList.add('working'); }
      return;
    }
    if (w.wait < T.patrol + (w === lead ? 0 : 1700)) return;
    w.wait = 0;
    const stops = today.map((c,i) => c.row && (!w.agent.rounds || w.agent.rounds.includes(jobs[i].id)) ? i : -1).filter(i => i >= 0);
    if (!stops.length) return;
    const seen = stops.indexOf(w.stop ?? -1);
    // After the last station he checks in at his bay, then starts over.
    w.stop = seen === stops.length - 1 ? -1 : stops[seen + 1];
    w.arriving = true;
    w.go(w.stop < 0 ? w.home : w.node(jobs[w.stop].id),amber(w.stop));
  }
  // At a station he faces the equipment: up and to the left at the first two, up and to the right after that.
  const side = index => index < 2 ? -1 : 1;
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
    const from = lead.part.parcel.getBoundingClientRect(), to = target.getBoundingClientRect();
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
    act = { index, row, automatic, mode:'walk', ms:0, shown:0, cuts, items:showLines(lines,false), slots:row ? fillSlots(index,lines) : [] };
    if (automatic) buttons[index].classList.add('pending');
    const goal = jobs[index].id;
    // With reduced motion, or with nobody watching him walk, he is already there.
    if (reduced.matches) { lead.place(goal); lead.dir = side(index); finish(); return; }
    if (visible()) lead.go(goal,amber(index)); else lead.place(goal);
    if (!lead.moving) lead.dir = side(index);
    start();
  }
  function mark(index) { [buttons,names,nodes].forEach(set => set.forEach((b,i) => b.classList.toggle('selected',i === index))); }
  function clearWork() {
    act = null;
    lead.carrying = lead.working = lead.arriving = false;
    lead.wait = 0;
    stage.classList.remove('playing','reading');
    bays.forEach(b => b.classList.remove('working'));
    buttons.forEach(b => b.classList.remove('pending'));
    document.querySelectorAll('.flying-page').forEach(el => el.remove());
    bays.forEach((_,i) => light(today[i],i));
  }
  function finish() {
    const done = act;
    if (queue.length) { const next = queue.shift(); return play(indexOf(next),next); }
    rest(focus || last, !!done?.row);
  }
  // At rest he stands at the station whose report is on screen.
  function rest(row = last, replayed = false) {
    queue = [];
    clearWork();
    const index = indexOf(row);
    if (index >= 0) lead.stop = index;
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
    pose(); presence();
    start();
  }

  /* ---------- Station lights: lit means today's report arrived ---------- */
  function light(cell,index) {
    const bay = bays[index];
    // A track is cyan once today's report is in, amber while it is next or needs a look, and dark until then.
    const kind = cell?.row && P.result(cell.row);
    const look = !!cell && (cell.next || ['missed','due'].includes(cell.state) || priority.includes(kind));
    for (const el of [bay,names[index],...lanes[index]]) { el.classList.toggle('amber',look); el.classList.toggle('clear',!!cell?.row && !look); }
    names[index].lastElementChild.textContent = !cell ? '' : cell.row ? (kind === 'missing' ? 'Missing data' : kind === 'approval' ? 'Needs approval' : P.headline(cell.row)) :
      cell.state === 'missed' ? 'No report' : cell.state === 'due' ? 'Due now' : cell.state === 'untracked' ? 'Not loaded' : 'Due ' + P.atHour(jobs[index].hour).replace(':00','');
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
  $('floor-play').onclick = () => {
    if (act && !act.quiet) {
      queue = [];
      const { index,row } = act;
      if (row) { focus = row; lead.place(jobs[index].id); }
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
    if (!unlocked) { clocked = false; crew.forEach(w => { w.place(w.home); w.dir = -1; w.stop = undefined; w.working = w.arriving = false; }); focus = null; }
    if (arrived) {
      previewRequested = false;
      queue = [];
      play(indexOf(recent),recent,true);
    } else if (changed || !unlocked) {
      rest();
      // On unlock he walks from the dock to the station he reported from last.
      if (unlocked && recent && !clocked && !reduced.matches && !previewRequested) {
        act = { index:indexOf(recent), row:null, quiet:true, mode:'walk', ms:0, shown:0, items:[], slots:[] };
        lead.go(P.jobId(recent),amber(indexOf(recent)));
        start();
      } else if (recent) { lead.place(P.jobId(recent)); lead.dir = side(indexOf(recent)); pose(); presence(); follow(); }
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
  window.HermesFloor = { update, shift, buttons, weeks, nodes,
    offerPreview() { if (previewRequested) previewCode(); },
    replay(row) { queue = []; view.scrollIntoView({block:'center',behavior:'instant'}); play(indexOf(row),row); }
  };
  $('roster').innerHTML = crew.map(w => `<span style="--accent:${w.agent.accent}"><i></i>${esc(w.agent.name)}</span>`).join('') + (crew.length < 2 ? '<span class="open-bay"><i></i>Bay 2 is open for the next agent</span>' : '');
  rest(); follow();
})();
