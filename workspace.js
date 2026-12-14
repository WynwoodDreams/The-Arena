(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const P = window.Pilot, jobs = P.jobs;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const draw = (id,values) => Object.entries(values).forEach(([k,v]) => $(id).setAttribute(k,v));
  const move = (id,t) => draw(id,{transform:t});
  const icons = {
    play:'M7 4l13 8-13 8Z', pause:'M7 5h3v14H7zM14 5h3v14h-3z',
    replay:'M4 11a8 8 0 1 1 2 7M4 4v7h7'
  };
  function setAction(kind,label) {
    $('floor-play').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" class="icon"><path d="${icons[kind]}"/></svg>${label}`;
  }
  const view = $('floor-scroll'), scene = $('floor-art');
  const bays = [...scene.querySelectorAll('.console-bay')];
  const labels = ['Systems','Websites','Code','Proposals','Reports'];
  const deskX = index => 270 + 180 * index;
  const notes = $('floor-when');
  let results = {}, last = null, ready = false, animation = null, focus = null, frame = 0, onRaw;
  let previewRequested = location.hash === '#preview-code';
  const buttons = jobs.map((job,index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = labels[index];
    btn.onclick = () => play(index,results[job.id]);
    $('stations').append(btn);
    return btn;
  });
  const dock = document.createElement('span');
  dock.textContent = 'Hermes';
  $('stations').prepend(dock);
  const clock = row => new Date(row.created_at).toLocaleString('en-US',{
    timeZone:P.zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'
  }) + ' ET';
  const label = i => jobs[i].id === 'proposal' ? 'Proposal' : jobs[i].title;
  const clamp = x => Math.min(1,Math.max(0,x));
  const smooth = x => x*x*(3-2*x);
  const joints = Object.fromEntries(['leg0','leg1','arm0','arm1'].map(id => [id,[...$(id).children]]));
  function limb(id,x,y,kx,ky,ex,ey,handY=0) {
    const [frame,upper,lower,tip] = joints[id];
    frame.setAttribute('d',`M${x} ${y}L${kx} ${ky} ${ex} ${ey}`);
    upper.setAttribute('d',`M${x} ${y}L${x+(kx-x)*.76} ${y+(ky-y)*.76}`);
    lower.setAttribute('d',`M${ex+(kx-ex)*.69} ${ey+(ky-ey)*.69}L${ex} ${ey}`);
    tip.setAttribute('transform',`translate(${ex} ${ey+handY})`);
  }
  function pose(x,dir,distance,motion,touch,carrying,time) {
    const phase = distance / 55;
    const tap = Math.sin(time*.011);
    const rise = motion * 2.6 * Math.abs(Math.sin(phase*2*Math.PI));
    move('walker',`translate(${x} 146)`);
    move('pose',`scale(${dir} 1)`);
    move('torso',`translate(0 ${-rise}) rotate(${motion*4+touch*7} 0 -28)`);
    move('helmet',`rotate(${-motion*3+touch*(4+2*tap)} 0 -49)`);
    const blink = time%2350 < 100 && time>120 ? .12 : 1;
    move('eyes',`translate(0 -67) scale(1 ${blink}) translate(0 67)`);
    for (let i=0;i<2;i++) {
      const side = i ? -1 : 1;
      const u = (phase+i*.5)%1;
      // Stationary planted foot, then a raised swing to the next foothold.
      const stride = u<.5 ? .25-u : -.25+.5*smooth((u-.5)*2);
      const lift = u<.5 ? 0 : Math.sin((u-.5)*Math.PI*2)*9;
      const foot = side*6 + motion*55*stride;
      const ankle = -8-motion*lift;
      const hip = -26-rise;
      limb('leg'+i,side*5,hip,(foot+side*5)/2+4+lift*motion*.5,(hip+ankle)/2-2,foot,ankle,8);
      const swing = -motion*stride*65;
      let handX = 5+side*12+swing, handY=-21-rise-Math.abs(swing)*.34;
      if (i) {
        const reach = carrying ? 1 : touch;
        handX += ((carrying ? 26 : 41+tap*3)-handX)*reach;
        handY += ((carrying ? -33-rise : -54+5*tap)-handY)*reach;
        move('parcel',`translate(${handX+3} ${handY-9}) rotate(-8)`);
      }
      limb('arm'+i,side*9,-42-rise,(side*9+handX)*.5-3,(handY-42-rise)*.5+7,handX,handY);
    }
    draw('parcel',{visibility:carrying?'visible':'hidden'});
  }

  function shine(index,lit) {
    if (index>=0) {
      bays[index].classList.toggle('scanning',lit);
      draw('reflection',{cx:deskX(index),opacity:lit ? .75 : 0});
    }
  }
  function center(x) {
    if (view.scrollWidth>view.clientWidth) view.scrollLeft=x/1080*view.scrollWidth-view.clientWidth*.45;
  }
  function rest(row = last) {
    cancelAnimationFrame(frame);
    animation = null;
    $('workspace').classList.remove('paused','playing');
    $('floor-stop').hidden=true;
    const index = row ? jobs.findIndex(j=>j.id===P.jobId(row)) : -1;
    focus = index>=0 ? row : null;
    $('floor-mode').textContent = focus ? 'Hermes · Last replay' : 'Hermes · Workspace';
    if (focus === last && focus) $('floor-mode').textContent = 'Hermes · Latest report';
    $('floor-job').textContent = focus ? label(index) : 'Station preview';
    notes.textContent = focus ? clock(focus) : ready ? 'No reports yet' : 'Unlock for report replays';
    setAction(focus ? 'replay' : 'play',focus ? 'Replay' : 'Preview motion');
    $('floor-result').hidden = !focus;
    bays.forEach((el,i) => {
      el.classList.remove('scanning');
      buttons[i].classList.toggle('selected',index===i);
    });
    draw('reflection',{opacity:0});
    pose(90,1,0,0,0,false,0);
    center(90);
  }
  function play(index,row,automatic=false) {
    if (index<0) return;
    if (automatic && reduced.matches) { rest(row); return; }
    cancelAnimationFrame(frame);
    focus = row || null;
    const travel = deskX(index)-44-90;
    const duration = 720 + travel*4.4;
    animation = { index, travel, duration, lastFrame:0, elapsed:0, paused:false };
    $('workspace').classList.remove('paused');
    $('workspace').classList.add('playing');
    $('floor-mode').textContent = row ? (automatic ? 'New report · Replay' : 'Hermes · Replay') : 'Hermes · Preview';
    $('floor-job').textContent = label(index);
    notes.textContent = row ? clock(row) : 'Animation only';
    setAction('pause','Pause');
    $('floor-result').hidden=true;
    $('floor-stop').hidden=false;
    buttons.forEach((b,i) => b.classList.toggle('selected',i===index));
    bays.forEach(el => el.classList.remove('scanning'));
    frame=requestAnimationFrame(step);
  }
  function step(t) {
    const a=animation;
    if (!a || a.paused) return;
    const {index,travel,duration} = a;
    const visible = view.getBoundingClientRect();
    if (document.hidden || visible.bottom<60 || visible.top>innerHeight || $('drawer').open) {
      a.lastFrame=0;
      a.waiting=true;
      return;
    }
    a.waiting=false;
    if (a.lastFrame) a.elapsed += Math.min(75,t-a.lastFrame);
    a.lastFrame=t;
    const ms=a.elapsed, outbound=ms<duration, returning=ms>duration+4100;
    const moving=outbound||returning;
    const progress=clamp((returning ? ms-duration-4100 : ms)/duration);
    const distance=travel*progress;
    const x=90+(returning ? travel-distance : distance);
    const motion=moving ? clamp(Math.min(distance,travel-distance)/18) : 0;
    const touch=moving ? 0 : clamp(Math.min(ms-duration,duration+4100-ms)/460);
    const carrying=returning && ms<2*duration+4450;
    if (ms>2*duration+4820) { rest(focus || last);return; }
    pose(x,returning ? -1 : 1,distance,motion,touch,carrying,ms);
    shine(index,!moving);
    center(x);
    frame=requestAnimationFrame(step);
  }

  function resumeVisible() {
    if (!animation?.waiting || animation.paused || document.hidden || $('drawer').open) return;
    animation.waiting=false;
    frame=requestAnimationFrame(step);
  }
  document.addEventListener('visibilitychange',resumeVisible);
  $('drawer').addEventListener('close',resumeVisible);
  const observer = new IntersectionObserver(resumeVisible,{rootMargin:'-60px 0px 0px'});
  observer.observe(view);

  $('floor-play').onclick = () => {
    if (!animation) {
      play(focus ? jobs.findIndex(j=>j.id===P.jobId(focus)) : 2,focus);return;
    }
    animation.paused = !animation.paused;
    $('workspace').classList.toggle('paused',animation.paused);
    if (animation.paused) { cancelAnimationFrame(frame); setAction('play','Resume'); }
    else { animation.lastFrame=0; frame=requestAnimationFrame(step);setAction('pause','Pause'); }
  };
  $('floor-result').onclick=()=>{ if (focus) onRaw(focus); };
  const stop = () => rest(last);
  $('floor-stop').onclick=stop;
  reduced.addEventListener('change',stop);
  function update(rows,unlocked,openRaw) {
    onRaw=openRaw;
    results=Object.fromEntries(jobs.map(job=>[job.id,rows.find(r=>P.jobId(r)===job.id)]));
    buttons.forEach((b,i)=>{
      b.title=(results[jobs[i].id] ? 'Replay ' : 'Preview ') + jobs[i].title.toLowerCase();
      b.setAttribute('aria-label',b.title);
    });
    const recent = rows.find(r=>P.jobId(r)!=='other') || null;
    const age = recent ? Date.now()-Date.parse(recent.created_at) : Infinity;
    // Only an actual new record can trigger an automatic replay. A schedule alone never animates.
    const arrived = unlocked && recent && recent.id!==last?.id && age>=-30000 && age<=120000;
    const changed = unlocked !== ready || recent?.id !== last?.id;
    last=recent;
    ready=unlocked;
    if (arrived) {
      previewRequested=false;
      play(jobs.findIndex(j=>j.id===P.jobId(recent)),recent,true);
    } else if (changed || !unlocked) rest();
  }
  function previewCode() {
    previewRequested=false;
    if (!reduced.matches && !animation) {
      play(2,null);
      $('workspace').scrollIntoView({block:'center'});
    }
  }
  addEventListener('hashchange',()=>{ if (location.hash === '#preview-code') previewCode(); });
  window.HermesFloor = { update, offerPreview() {
    if (previewRequested) previewCode();
  }, replay(row) {
    play(jobs.findIndex(j=>j.id===P.jobId(row)),row);
    $('workspace').scrollIntoView({block:'center'});
  }};
  rest();
})();
