(() => {
  'use strict';
  const get = id => document.getElementById(id);
  const app = window.smartTVApp;
  const root=document.documentElement;
  const idle=()=>root.dataset.power==='idle';
  const aurora=[...document.querySelectorAll('.phone-aurora > span')];
  let auroraIndex=0, palette='02', presentation={};
  let idleTimer, idleDelay=30, lastInput=-Infinity, wakingPointer=null, wakingKey=null;
  let battery;
  function tier(){
    const manual=new URLSearchParams(location.search).get('tier');
    root.dataset.tier=navigator.connection?.saveData||(!battery?.charging&&battery?.level<=.15)?'low':
      ['low','balanced','high'].includes(manual)?manual:'balanced';
  }
  navigator.getBattery?.().then(value=>{battery=value; tier(); for(const event of ['levelchange','chargingchange'])value.addEventListener(event,tier);}).catch(()=>{});
  navigator.connection?.addEventListener('change',tier);
  tier();
  const theme = value => {
    if (typeof value==='string' && /^[a-z]+$/.test(value)) document.documentElement.dataset.theme=value;
  };
  const present = (value,initial=false) => {
    if(initial)presentation={};
    for(const key of ['theme','oledBlack','focusedItem'])if(value?.[key]!==undefined)presentation[key]=value[key];
    if(idle())return;
    value=presentation;
    theme(value?.theme);
    root.dataset.blackLevel=value?.oledBlack===true?'oled':'standard';
    const next=CouchDeckPalette.id(value?.focusedItem);
    if(next!==palette){
      root.dataset.vividPalette=palette=next;
      document.body.dataset.vividPalette=next;
      aurora[auroraIndex].classList.remove('is-backdrop-current');
      auroraIndex=1-auroraIndex;
      aurora[auroraIndex].dataset.vividPalette=next;
      aurora[auroraIndex].classList.add('is-backdrop-current');
    }else root.dataset.vividPalette=next;
  };
  const more = get('more-sheet'), toast = get('notice');
  get('open-more').onclick = () => { more.append(toast); more.showModal(); };
  more.addEventListener('close', () => { if (!more.open) document.body.append(toast); });
  const dim=get('idle-dim');
  const idleTap=get('idle-tap');
  try { idleTap.value=localStorage.getItem('couchdeck-idle-tap')==='send'?'send':'wake'; } catch {}
  root.dataset.idleTap=idleTap.value;
  idleTap.onchange=()=>{root.dataset.idleTap=idleTap.value;try{localStorage.setItem('couchdeck-idle-tap',idleTap.value);}catch{} activity();};
  try { const saved=localStorage.getItem('couchdeck-idle-dim'); if(['0','15','30','60'].includes(saved))idleDelay=Number(saved); } catch {}
  dim.value=String(idleDelay);
  dim.onchange=()=>{idleDelay=Number(dim.value);try{localStorage.setItem('couchdeck-idle-dim',dim.value);}catch{} activity();};
  function armIdle(){
    clearTimeout(idleTimer);idleTimer=undefined;
    if(document.hidden||!idleDelay||idle())return;
    idleTimer=setTimeout(()=>{
      if(performance.now()-lastInput<idleDelay*1000){armIdle();return;}
      idleTimer=undefined;
      stopStick();stopArrow();cancelHome();void closeCursor();touchpad.suspend();
      clearTimeout(noticeTimer);toast.hidden=true;
      root.dataset.power='idle';
    },Math.max(0,idleDelay*1000-(performance.now()-lastInput)));
  }
  function activity(){
    const now=performance.now(), previous=lastInput;
    lastInput=now;
    if(idle()){
      delete root.dataset.power;
      present();drawConnection();render();
      if(sitesDirty)void refreshSites();
    }
    if(!idleTimer||now-previous>=250||!idleDelay)armIdle();
  }
  const cancelEvent=event=>{event.preventDefault();event.stopImmediatePropagation();};
  document.addEventListener('pointerdown',event=>{
    const wasIdle=idle()&&idleTap.value!=='send';
    if(wakingPointer!==null && !event.isPrimary){cancelEvent(event);return;}
    wakingPointer=wasIdle?event.pointerId:null;
    activity();
    if(wasIdle)cancelEvent(event);
  },true);
  for(const name of ['pointerup','pointercancel','click','contextmenu'])document.addEventListener(name,event=>{
    if(wakingPointer!==null){cancelEvent(event);if(name==='click'||name==='pointercancel')wakingPointer=null;}
  },true);
  document.addEventListener('keydown',event=>{
    if(idle())wakingKey=event.key;
    activity();
    if(wakingKey===event.key)cancelEvent(event);
  },true);
  document.addEventListener('keyup',event=>{if(wakingKey===event.key){wakingKey=null;cancelEvent(event);}},true);
  for(const name of ['touchstart','wheel','scroll'])document.addEventListener(name,()=>{if(name!=='touchstart'||!idle())activity();},{capture:true,passive:true});
  document.addEventListener('visibilitychange',()=>{
    root.toggleAttribute('data-page-hidden',document.hidden);
    if(document.hidden){clearTimeout(idleTimer);idleTimer=undefined;wakingPointer=wakingKey=null;}
    else activity();
  });
  const compact=matchMedia('(height < 640px) and (orientation:portrait), (height < 550px) and (orientation:landscape)');
  const launchers=document.querySelector('.quick-launch');
  const placeLaunchers=()=>compact.matches?more.querySelector('.sheet-header').after(launchers):get('remote-panel').prepend(launchers);
  compact.addEventListener('change',placeLaunchers);
  placeLaunchers();
  const client = Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-');
  let sequence = 0, csrf = '', state = {}, noticeTimer, keyboardUntil = 0;
  let connection, seeking = false, ringVisible = true, beatTimer = 0;
  const linkDialog = get('link-dialog');
  const zoomDialog = get('zoom-dialog'), zoomButton = get('open-zoom');
  const zoomIn = get('zoom-in'), zoomOut = get('zoom-out'), zoomReset = get('zoom-reset');
  const onWebsite = () => state.mode === 'website' && !state.websiteBackground;
  const websiteZoom = () => onWebsite() && state.browser_epoch != null;
  const canSearchChannels = () => onWebsite() && state.m3uSearch === true;
  const field = () => onWebsite() && state.keyboard ? state.field : '';
  let websiteSearch;
  const typing=get('typing'), typingStatus=get('typing-status');
  const typingSend=typing.querySelector('.primary');
  function searchStatus(text, ready=false) {
    typingStatus.textContent=text;
    typingStatus.hidden=!text;
    typingSend.disabled=!ready;
  }
  typing.addEventListener('close',()=>{
    if (typing.open) return;
    clearTimeout(websiteSearch?.timer);
    websiteSearch=null;
    searchStatus('',true);
  });
  const cursorButton=get('cursor-mode');
  let cursorEpoch=null, cursorLease, cursorSwitching=false, cursorOpeningSeq=0;
  const cursorAvailable=()=>onWebsite() && state.cursorAvailable===true && state.browser_epoch!=null;
  const cursorActive=()=>cursorEpoch!==null;
  const status = get('remote-status');
  const latency = get('remote-latency');
  let beatSequence = 0, latencyUpdated = 0;
  const restartButton = get('restart-service');
  let restartTimer, restartPending = false;
  let connectionLabel='Connecting', connected=false;
  const haptic=()=>{if(connected&&!idle()&&root.dataset.tier!=='low')navigator.vibrate?.(10);};
  function clearLatency() {
    ++beatSequence;
    if(!idle())latency.hidden = true;
  }
  function drawConnection(){
    status.textContent = connectionLabel;
    status.dataset.state = connected ? 'connected' : 'idle';
    restartButton.disabled = !connected || restartPending;
  }
  function setConnection(label, ready=false) {
    connectionLabel=label;connected=ready;
    if(!ready)clearLatency();
    if(!idle())drawConnection();
  }
  function notice(message) {
    if(idle())return;
    clearTimeout(noticeTimer);
    get('notice').textContent = message;
    get('notice').hidden = false;
    noticeTimer = setTimeout(() => { get('notice').hidden = true; }, 3500);
  }
  async function request(url, body, keepalive=false, signal) {
    const response = app ? await app.fetch(url, body, keepalive, signal) : await fetch(url, body === undefined ? {} : {
      method:'POST', keepalive, signal, headers:{'Content-Type':'application/json','X-CSRFToken':csrf}, body:JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(Error(data.error || 'The TV could not complete this command.'), {status: response.status});
    return data;
  }
  const packet = (name,payload,epoch) => ({name,payload,epoch,client,seq:++sequence});
  const post = (data,keepalive,signal) => request('/api/command',data,keepalive,signal);
  function send(name,payload={}) {
    if(idle())return Promise.resolve();
    haptic();
    return post(packet(name,payload,(state.mode === 'website' ? state.browser_epoch : null))).catch(error => notice(error.message));
  }
  let navigationQueue=Promise.resolve();
  function sendNavigation(name) {
    const epoch=state.mode==='website'?state.browser_epoch:null;
    const background=Boolean(state.websiteBackground||state.localBackground);
    const queued=performance.now();
    return navigationQueue=navigationQueue.then(()=>{
      if (idle() || performance.now()-queued>350 || (state.mode==='website'?state.browser_epoch:null)!==epoch ||
          Boolean(state.websiteBackground||state.localBackground)!==background) return;
      haptic();
      return post(packet(name,{},epoch),false,AbortSignal.timeout?.(600));
    }).catch(error=>notice(error.message));
  }
  const touchpad = CouchDeckPhoneTouchpad({
    get, packet, post, notice, settings:{touchpadTap:true,get touchpadHaptics(){return connected&&!idle()&&root.dataset.tier!=='low';}},
    context:() => state.browser_epoch, edge:() => false,
    reason:() => onWebsite() ? '' : 'Open or resume a website to use the touchpad.'
  });
  get('open-buttons').onclick=()=>{
    if (cursorSwitching) return;
    if (cursorActive()) void cursorButton.onclick();
    else touchpad.close();
  };
  get('open-touchpad').onclick=async()=>{
    if (cursorSwitching) return;
    if (cursorActive()) {
      cursorSwitching=true;
      try { await closeCursor(); } finally { cursorSwitching=false; drawCursor(); }
    }
    touchpad.activate();
  };
  function typeHere() {
    if (!get('typing').open) {
      get('text').value = '';
      get('typing').showModal();
    }
    get('text').focus();
  }
  function ok() {
    if (cursorSwitching) return;
    if (cursorActive()) { stopArrow(); void cursorAction('click'); return; }
    keyboardUntil = Date.now() + 2200;
    if (field()) { keyboardUntil = 0; typeHere(); }
    else sendNavigation('ok');
  }
  function adjacency() {
    if (state.mode === 'playing') {
      const at = Number(state.episode_index || 1);
      const count = Number(state.episode_count || 0);
      return {previous: at > 1, next: !count || at < count};
    }
    if (state.mode === 'website') {
      return {previous: state.previousAvailable !== false, next: state.nextAvailable !== false};
    }
    return {previous: false, next: false};
  }
  function render() {
    if(idle())return;
    const player = state;
    const home = document.querySelector('[data-cmd="home"]');
    const resume=Boolean(state.websiteBackground || state.localBackground);
    home.setAttribute('aria-label',resume?'Hold to resume':'Hold for Home');
    home.title=home.getAttribute('aria-label');
    const duration = Number(player.duration);
    get('seek').disabled = !(duration > 0 && Number.isFinite(duration)) || player.seekable === false;
    for (const button of document.querySelectorAll('[data-skip]')) button.disabled = get('seek').disabled;
    if (!seeking) get('seek').value = duration > 0 ? 1000 * (player.position || 0) / duration : 0;
    const play = get('play');
    play.querySelector('.phone-face > span').textContent = state.playing ? 'Pause' : 'Play';
    play.setAttribute('aria-label',state.playing?'Pause':'Play');
    play.querySelector('use').setAttribute('href', state.playing ? '#i-pause' : '#i-play');
    get('reload-page').disabled = !onWebsite();
    get('bookmark-page').disabled = !onWebsite();
    get('open-discover').hidden = !onWebsite();
    get('open-discover').disabled = !onWebsite() || state.browser_epoch==null;
    const zoom = state.zoom ?? 1;
    zoomButton.hidden = !websiteZoom();
    get('zoom-level').value = `${Math.round(zoom * 100)}%`;
    zoomIn.disabled = !websiteZoom() || zoom >= 2;
    zoomOut.disabled = !websiteZoom() || zoom <= .5;
    zoomReset.disabled = !websiteZoom() || zoom === 1;
    if (!websiteZoom() && zoomDialog.open) zoomDialog.close();
    const mute = get('mute');
    const canMute = state.mode === 'playing' || state.mode === 'website' && state.browser_epoch != null;
    const muted = canMute && state.muted === true;
    mute.disabled = !canMute;
    mute.setAttribute('aria-pressed', String(muted));
    mute.title = muted ? 'Unmute' : 'Mute';
    mute.setAttribute('aria-label',mute.title);
    mute.querySelector('use').setAttribute('href', muted ? '#i-muted' : '#i-volume');
    get('m3u-search').hidden = !canSearchChannels();
    if (!canSearchChannels() && get('m3u-search-dialog').open) get('m3u-search-dialog').close();
    const autoSkip = get('auto-skip');
    autoSkip.hidden = !onWebsite() || typeof state.autoSkip !== 'boolean';
    autoSkip.setAttribute('aria-pressed', String(state.autoSkip === true));
    const adblock = get('adblock');
    adblock.hidden = !onWebsite() || !state.adblock;
    adblock.setAttribute('aria-pressed', String(state.adblock?.enabled === false));
    adblock.title = state.adblock?.failed ? 'Stands could not load. Tap to retry and reopen the page.' : 'Reopens the current page';
    const adjacent = adjacency();
    for (const name of ['previous', 'next']) {
      document.querySelector(`[data-cmd="${name}"]`).disabled = !adjacent[name];
    }
    if (!linkDialog.open && keyboardUntil > Date.now() && field()) { keyboardUntil = 0; typeHere(); }
    if (cursorActive() && (!cursorAvailable()||cursorEpoch!==state.browser_epoch)) void closeCursor();
    drawCursor();
  }
  const featured=['cinema','tv','youtube','sports'], artCache=new Map();
  function sitePalette(site){
    const category=(site.category||site.name||'').toLowerCase().trim();
    return featured.includes(category)?category:null;
  }
  function siteMark(site,colors) {
    const host=new URL(site.url,location.href).hostname;
    const hue=sitePalette(site)||CouchDeckPalette.id(CouchDeckPalette.site(host,site.name||''));
    const initial=Array.from(site.name||host||'?')[0].toUpperCase().replace(/[<>&"']/g,'');
    const key=hue+':'+initial;
    if(!artCache.has(key)){
      const [a,b]=CouchDeckPalette.pairs[hue].map(token=>colors.getPropertyValue(token).trim());
      const darken=color=>'#'+color.slice(1).match(/../g).map(hex=>Math.round(parseInt(hex,16)*.55).toString(16).padStart(2,'0')).join('');
      const xml=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="a" x2=".8" y2="1"><stop stop-color="${darken(b)}"/><stop offset="1" stop-color="${darken(a)}"/></linearGradient></defs><path fill="url(#a)" d="M0 0h64v64H0z"/><text x="32" y="43" text-anchor="middle" fill="#fff7ee" font-family="serif" font-size="34">${initial}</text></svg>`;
      if(artCache.size>=96)artCache.delete(artCache.keys().next().value);
      artCache.set(key,'data:image/svg+xml,'+encodeURIComponent(xml));
    }
    const art=new Image(64,64);art.alt='';art.loading='lazy';art.decoding='async';art.src=artCache.get(key);
    return art;
  }
  function face(button){
    button.setAttribute('aria-label',button.getAttribute('aria-label')||button.textContent.trim());
    const wrapper=document.createElement('span');wrapper.className='phone-face';
    wrapper.append(...button.childNodes);button.append(wrapper);
  }
  for(const button of document.querySelectorAll('button:not(.site-tile)'))face(button);
  let sitesDirty=false;
  async function refreshSites() {
    if(idle()){sitesDirty=true;return;}
    sitesDirty=false;
    try {
      const {sites} = await request('/api/sites');
      if(idle()){sitesDirty=true;return;}
      const colors=getComputedStyle(root);
      const rank=site=>{const i=featured.indexOf(sitePalette(site));return i<0?4:i;};
      sites.sort((a,b)=>rank(a)-rank(b));
      const strip=get('sites'), addButton=get('add-site');
      const position=strip.scrollLeft;
      strip.replaceChildren(...sites.map(site => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'site-tile';
        const icon = document.createElement('span'), label = document.createElement('span');
        icon.className = 'site-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.append(siteMark(site,colors));
        const initial=document.createElement('span'); initial.className='site-initial';
        initial.textContent=Array.from(site.name||site.url)[0].toUpperCase();icon.append(initial);
        label.className = 'site-name';
        label.textContent = site.name || site.url;
        button.setAttribute('aria-label',label.textContent);
        button.append(icon, label);
        button.title = `${label.textContent} — press and hold to edit`;
        let holdTimer = 0, held = false;
        const stopHold = () => clearTimeout(holdTimer);
        button.onpointerdown = () => {
          held = false;
          holdTimer = setTimeout(() => { held = true; editSite(site); }, 500);
        };
        button.onpointerup = stopHold;
        button.onpointerleave = stopHold;
        button.onpointercancel = stopHold;
        button.oncontextmenu = event => { event.preventDefault(); editSite(site); };
        button.onclick = async () => {
          if (held) { held = false; return; }
          await send('open_site',{id:site.id});
        };
        return button;
      }),addButton);
      strip.scrollLeft=position;
    } catch(error) { notice(error.message); }
  }
  const addSiteDialog=get('add-site-dialog');
  const addSiteForm=get('add-site-form');
  let editingSite=null;
  function siteField(name) { return addSiteForm.elements.namedItem(name); }
  function siteDialog(site) {
    editingSite = site || null;
    addSiteDialog.querySelector('h2').textContent = site ? 'Edit site' : 'Add site';
    const submit=addSiteDialog.querySelector('button[type="submit"]');
    submit.querySelector('.phone-face').textContent = site ? 'Save changes' : 'Add site';
    submit.setAttribute('aria-label',submit.textContent.trim());
    siteField('name').value = site ? site.name || '' : '';
    siteField('url').value = site ? site.url || '' : '';
    get('remove-site').hidden = !site;
    get('remove-site').querySelector('.phone-face').textContent = 'Remove site';
    get('remove-site').setAttribute('aria-label','Remove site');
    addSiteDialog.showModal();
  }
  function editSite(site) {
    if (addSiteDialog.open) return;
    siteDialog(site);
  }
  get('add-site').onclick = () => siteDialog(null);
  get('cancel-add-site').onclick = () => addSiteDialog.close();
  get('remove-site').onclick = async () => {
    const site = editingSite, button = get('remove-site');
    if (!site) return;
    if (button.textContent !== 'Confirm remove') { button.querySelector('.phone-face').textContent = 'Confirm remove'; button.setAttribute('aria-label','Confirm remove'); return; }
    try{
      await request(`/api/sites/${site.id}/delete`,{});
      editingSite = null;
      addSiteForm.reset();
      addSiteDialog.close();
      await refreshSites();
      notice('Site removed.');
    }catch(error){notice(error.message);}
  };
  addSiteForm.onsubmit = async event=>{
    event.preventDefault();
    const values=new FormData(addSiteForm);
    const site = editingSite;
    const payload = {name:values.get('name'), url:values.get('url'), row:site ? site.row : 'streaming'};
    if (site) payload.favicon = /^https?:\/\//i.test(site.favicon) ? site.favicon : '';
    try{
      await request(site ? `/api/sites/${site.id}` : '/api/sites/add', payload);
      editingSite = null;
      addSiteForm.reset();
      addSiteDialog.close();
      await refreshSites();
      notice(site ? 'Site updated.' : 'Site added.');
    }catch(error){notice(error.message);}
  };

  let arrowHold;
  function drawCursor() {
    touchpad.refresh();
    cursorButton.hidden=!cursorAvailable();
    cursorButton.disabled=cursorSwitching;
    cursorButton.setAttribute('aria-pressed',String(cursorActive()));
    if (cursorActive()) get('open-buttons').setAttribute('aria-pressed','false');
    get('ring').disabled=cursorActive();
  }
  function cursorAction(action,dir,epoch=cursorEpoch) {
    return post(packet('cursor_action',dir?{action,dir}:{action},epoch),false,AbortSignal.timeout?.(600)).catch(error=>{
      if (cursorEpoch===epoch) { void closeCursor(); notice(error.message); }
    });
  }
  async function closeCursor(send=true) {
    if (!cursorActive()) return;
    const epoch=cursorEpoch;
    stopArrow();
    stopStick();
    clearInterval(cursorLease);
    cursorOpeningSeq=0;
    cursorEpoch=null;
    if(!idle())drawCursor();
    if (send) await post(packet('cursor_state',{open:false},epoch),true,AbortSignal.timeout?.(800)).catch(()=>{});
  }
  cursorButton.onclick=async()=>{
    if (cursorSwitching||!cursorAvailable()) return;
    const epoch=state.browser_epoch;
    cursorSwitching=true;
    drawCursor();
    try {
      if (cursorActive()) { await closeCursor(); return; }
      if (touchpad.open) await touchpad.close();
      if (!cursorAvailable()||state.browser_epoch!==epoch||document.hidden) return;
      stopArrow();
      stopStick();
      keyboardUntil=0;
      cursorEpoch=epoch;
      drawCursor();
      let pending=false;
      const renew=async(renewal=true)=>{
        if (pending||cursorEpoch!==epoch) return;
        const data=packet('cursor_state',renewal?{open:true,renew:true}:{open:true},epoch);
        if (!renewal) cursorOpeningSeq=data.seq;
        pending=true;
        try { await post(data,false,AbortSignal.timeout?.(650)); }
        catch(error) { if (cursorEpoch===epoch) { await closeCursor(); notice(error.message); } }
        finally { pending=false; }
      };
      cursorLease=setInterval(renew,1200);
      await renew(false);
    } finally { cursorSwitching=false; drawCursor(); }
  };
  function stopArrow(event) {
    if (!arrowHold || (event?.pointerId !== undefined && event.pointerId !== arrowHold.id)) return;
    const hold=arrowHold;
    arrowHold = null;
    clearTimeout(hold.timer);
    if (hold.started) {
      const data=packet('cursor_action',{action:'stop'},hold.epoch);
      void hold.started.then(()=>post(data,true)).catch(()=>{});
    }
  }
  for (const key of document.querySelectorAll('[data-key]')) {
    const direction = key.dataset.key;
    let repeated = false, cursorPress=false;
    key.onpointerdown = event => {
      if (event.button !== 0 || !event.isPrimary) return;
      repeated = false;
      cursorPress=cursorActive()||cursorSwitching;
      if (cursorSwitching) return;
      stopArrow();
      key.setPointerCapture(event.pointerId);
      const hold = arrowHold = {id:event.pointerId};
      if (cursorActive()) {
        hold.epoch=cursorEpoch;
        hold.started=cursorAction('start',direction,hold.epoch);
        const repeat=async()=>{
          if (hold!==arrowHold) return;
          await cursorAction('hold',direction,hold.epoch);
          if (hold===arrowHold) hold.timer=setTimeout(repeat,105);
        };
        void hold.started.then(()=>{if (hold===arrowHold) hold.timer=setTimeout(repeat,105);});
        return;
      }
      const repeat = async () => {
        if (hold !== arrowHold || touchpad.open) return;
        repeated = true;
        await sendNavigation(direction);
        if (hold === arrowHold) hold.timer = setTimeout(repeat, 125);
      };
      hold.timer = setTimeout(repeat, 300);
    };
    key.onpointerup = key.onpointercancel = key.onlostpointercapture = stopArrow;
    key.oncontextmenu = event => event.preventDefault();
    key.onclick = event => {
      if (cursorSwitching || (event.detail!==0 && cursorPress)) return;
      if (cursorActive()) {
        if (event.detail===0) void cursorAction('step',direction);
        return;
      }
      if (event.detail === 0 || !repeated) sendNavigation(direction);
    };
  }
  for (const key of document.querySelectorAll('[data-cmd]:not([data-cmd="home"])')) key.onclick = () => send(key.dataset.cmd);
  const homeKey=document.querySelector('[data-cmd="home"]');
  let homeTimer,homeOwner=null;
  function cancelHome(){clearTimeout(homeTimer);homeOwner=null;homeKey.querySelector('.home-progress')?.remove();}
  function holdHome(owner){
    if(homeOwner!==null)return;
    homeOwner=owner;
    homeKey.insertAdjacentHTML('beforeend','<span class="home-progress" aria-hidden="true"><i></i><i></i></span>');
    homeTimer=setTimeout(()=>send('home'),600);
  }
  homeKey.onpointerdown=e=>{if(e.isPrimary&&e.button===0)holdHome(e.pointerId);};
  homeKey.onpointermove=e=>{
    if(homeOwner===e.pointerId&&!homeKey.contains(document.elementFromPoint(e.clientX,e.clientY)))cancelHome();
  };
  for(const type of ['pointerup','pointercancel','pointerleave','lostpointercapture'])
    homeKey.addEventListener(type,e=>{if(e.pointerId===homeOwner)cancelHome();});
  homeKey.oncontextmenu=e=>e.preventDefault();
  homeKey.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)holdHome(e.key);}};
  homeKey.onkeyup=e=>{if(e.key===homeOwner){e.preventDefault();cancelHome();}};
  homeKey.onblur=cancelHome;
  addEventListener('blur',cancelHome);
  addEventListener('pagehide',cancelHome);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelHome();});
  for (const key of document.querySelectorAll('[data-skip]')) key.onclick = () => {
    const seconds=Number(key.dataset.skip);
    void send('skip',{seconds});
    if(root.dataset.tier!=='low'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const pop=document.createElement('span'); pop.textContent=seconds>0?'+10':'−10';
      pop.setAttribute('aria-hidden','true');pop.className='seek-confirmation';key.append(pop);
      pop.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-18px)'}],380).finished.finally(()=>pop.remove());
    }
  };
  for (const key of document.querySelectorAll('[data-volume]')) {
    key.onclick = () => send('volume',{step:Number(key.dataset.volume)});
  }
  const stick = document.querySelector('.ok-key');
  let drag, scrollTimer, suppressClick = false;
  function scrollSignal(gesture, dir, phase) {
    if (phase==='hold' && gesture.pending) return;
    const data=packet('scroll',{dir,phase},gesture.epoch);
    if (phase==='hold') gesture.pending=true;
    void post(data,phase==='stop').catch(error=>{
      if (phase==='hold' && drag===gesture && gesture.dir===dir) {
        stopStick();
        notice(error.message);
      }
    }).finally(()=>{
      if (phase!=='hold') return;
      gesture.pending=false;
      if (drag===gesture && gesture.dir && gesture.dir!==dir) scrollSignal(gesture,gesture.dir,'hold');
    });
  }
  function stopStick(event) {
    if (event?.pointerId!==undefined && event.pointerId!==drag?.id) return;
    if(!drag)return;
    clearInterval(scrollTimer);
    if (drag?.dir) scrollSignal(drag,drag.dir,'stop');
    drag = null;
  }
  stick.onpointerdown = event => {
    if (cursorSwitching||drag||event.button!==0) return;
    suppressClick = false;
    drag = {x:event.clientX,y:event.clientY,id:event.pointerId,dir:'',started:performance.now(),
      epoch:state.mode==='website'?state.browser_epoch:null};
    stick.setPointerCapture(event.pointerId);
  };
  stick.onpointermove = event => {
    if (!drag || drag.id !== event.pointerId) return;
    const x = event.clientX-drag.x, y = event.clientY-drag.y, distance = Math.hypot(x,y);
    const horizontal=Math.abs(x), vertical=Math.abs(y);
    const previous=drag.dir;
    const wasHorizontal=previous==='left'||previous==='right';
    const along=({right:x,left:-x,down:y,up:-y})[previous]||0;
    // Hold a direction through small finger movements near a diagonal or the dead zone.
    const dir=distance<(previous?7:12) ? '' : along>=7 &&
      (wasHorizontal?vertical:horizontal)<along*1.25 ? previous :
      horizontal>vertical ? (x>0?'right':'left') : (y>0?'down':'up');
    if (dir === drag.dir) return;
    clearInterval(scrollTimer);
    drag.dir = dir;
    if (dir) {
      stopArrow();
      suppressClick = true;
      const gesture=drag;
      scrollSignal(gesture,dir,'hold');
      scrollTimer = setInterval(() => scrollSignal(gesture,dir,'hold'),150);
    } else if (previous) scrollSignal(drag,previous,'stop');
  };
  stick.onpointerup = event=>{
    if(drag?.id===event.pointerId&&!suppressClick&&!cursorActive()&&!onWebsite()&&performance.now()-drag.started>=550){
      suppressClick=true;void send('ok_hold');
    }
    stopStick(event);
  };
  stick.onlostpointercapture = stopStick;
  stick.oncontextmenu=event=>event.preventDefault();
  stick.onpointercancel = event => { suppressClick = true; stopStick(event); };
  window.addEventListener('blur',stopStick);
  window.addEventListener('blur',stopArrow);
  window.addEventListener('pagehide',stopStick);
  window.addEventListener('pagehide',stopArrow);
  window.addEventListener('pagehide',()=>void closeCursor());
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) {stopStick();stopArrow();void closeCursor();} });
  stick.onclick = event => { if (!suppressClick || event.detail === 0) ok(); suppressClick = false; };
  get('seek').oninput = () => { seeking = true; };
  get('seek').onchange = () => { seeking = false; send('seek',{position:Number(get('seek').value)*state.duration/1000}); };
  get('seek').onpointercancel = () => { seeking = false; render(); };
  get('back').onclick = () => send('back');
  zoomButton.onclick = () => { if (websiteZoom() && !zoomDialog.open) zoomDialog.showModal(); };
  let zoomQueue = Promise.resolve();
  function changeZoom(payload) {
    if (!websiteZoom()) return;
    const data = packet('zoom', payload, state.browser_epoch);
    zoomQueue = zoomQueue.then(() => {
      if (websiteZoom() && data.epoch === state.browser_epoch) {
        return post(data, false, AbortSignal.timeout?.(1500));
      }
    }).catch(error => notice(error.message));
  }
  zoomOut.onclick = () => changeZoom({step:-1});
  zoomIn.onclick = () => changeZoom({step:1});
  zoomReset.onclick = () => changeZoom({value:1});
  const linkInput = get('link-url'), linkError = get('link-error');
  const linkForm = get('link-form'), linkSubmit = linkForm.querySelector('[type="submit"]');
  get('open-link').onclick = () => {
    if (linkDialog.open || linkSubmit.disabled) return;
    keyboardUntil = 0;
    linkError.hidden = true;
    linkDialog.showModal();
    linkInput.focus();
  };
  linkInput.oninput = () => { linkError.hidden = true; };
  linkForm.onsubmit = async event => {
    event.preventDefault();
    if (linkSubmit.disabled) return;
    const url = linkInput.value.trim();
    linkError.hidden = true;
    linkSubmit.disabled = linkInput.readOnly = true;
    try {
      await post(packet('open_url',{url},state.mode === 'website' ? state.browser_epoch : null));
      linkInput.value = '';
      linkDialog.close();
    } catch (error) {
      linkError.textContent = error.message;
      linkError.hidden = false;
      if (!linkDialog.open) notice(error.message);
    } finally {
      linkSubmit.disabled = linkInput.readOnly = false;
    }
  };
  const channelDialog = get('m3u-search-dialog');
  get('open-discover').onclick=()=>{
    if(!onWebsite() || state.browser_epoch==null || typing.open)return;
    keyboardUntil=0;
    more.close();
    const data=packet('focus_search',{},state.browser_epoch);
    const pending=websiteSearch={seq:data.seq,epoch:data.epoch,field:''};
    const fail=message=>{
      if (websiteSearch!==pending || !typing.open || pending.field) return;
      clearTimeout(pending.timer);
      pending.failed=true;
      searchStatus(message);
    };
    typeHere(); // Focus during the original tap so mobile browsers open the keyboard.
    searchStatus('Finding the website’s search…');
    pending.timer=setTimeout(()=>fail('The TV did not confirm a search field. Use the D-pad and OK instead.'),3000);
    void post(data).catch(()=>fail('Website search is unavailable. Use the D-pad and OK instead.'));
  };
  get('m3u-search').onclick = () => {
    if (!canSearchChannels() || channelDialog.open) return;
    get('m3u-query').value = '';
    channelDialog.showModal();
  };
  channelDialog.querySelector('form').onsubmit = event => {
    if (canSearchChannels()) {
      const query = event.submitter?.value === 'clear' ? '' : get('m3u-query').value.trim();
      send('m3u_search',{query});
    }
  };
  typing.querySelector('form').onsubmit = event => {
    const text = get('text').value;
    if (websiteSearch && (!websiteSearch.field || field()!==websiteSearch.field || state.browser_epoch!==websiteSearch.epoch)) {
      event.preventDefault();
      if (websiteSearch.field) searchStatus('The search field lost focus. Close this keyboard and try again.');
      return;
    }
    if (field()) send('enter',{text,field:field()});
    else notice('Select a text field on the TV.');
  };
  get('ring').onclick = () => {
    ringVisible = !ringVisible;
    get('ring').setAttribute('aria-pressed',String(ringVisible));
    send('focus_ring',{visible:ringVisible});
  };
  get('auto-skip').onclick = () => send('auto_skip',{enabled:!state.autoSkip});
  get('adblock').onclick = async () => {
    const button = get('adblock');
    if (!state.adblock || button.disabled) return;
    button.disabled = true;
    try { await send('adblock',{enabled:!state.adblock.enabled}); }
    finally { button.disabled = false; }
  };
  const installDialog = get('install-dialog');
  let offerInstall;
  if (installDialog) {
    const installButtons = [get('install-app'), get('install-unpaired')];
    const standalone = matchMedia('(display-mode: standalone)');
    const secureButton = get('install-open');
    const confirmInstall = get('install-confirm');
    const httpsPort = Number(installDialog.dataset.httpsPort);
    const appLink = installDialog.dataset.appLink;
    let installPrompt = null, justInstalled = false;
    const refreshInstall = () => {
      for (const button of installButtons) {
        button.hidden = justInstalled || standalone.matches || navigator.standalone === true;
      }
    };
    function describeInstall() {
      const copy = get('install-copy');
      let steps;
      secureButton.hidden = isSecureContext || !httpsPort;
      if (isSecureContext) {
        copy.textContent = 'Install smartTV from Chrome to open the remote without the address bar.';
        steps = ['Open Chrome’s ⋮ menu.', 'Select Add to Home screen, then choose Install if offered.'];
      } else if (httpsPort) {
        copy.textContent = 'Chrome needs a trusted HTTPS address to install the remote.';
        steps = ['Copy browser-runtime/tls/ca.crt directly from your TV computer using a trusted transfer, such as USB.',
                 'In Android Settings, install it as a CA certificate only if you trust this TV.',
                 'Open the secure remote. If Chrome shows a certificate warning, stop and check the setup.'];
      } else {
        copy.textContent = 'Plain HTTP still works for control, but Chrome needs HTTPS to install the app.';
        steps = ['On the TV computer, run ./run.sh --enable-https and restart smartTV.',
                 'Reload this page and tap Install app again.'];
      }
      get('install-steps').replaceChildren(...steps.map(text => {
        const item = document.createElement('li');
        item.textContent = text;
        return item;
      }));
      if (!installDialog.open) installDialog.showModal();
    }
    const openInstall = async event => {
      if (appLink && !isSecureContext) {
        const button = event.currentTarget;
        button.disabled = true;
        try { location.assign((await request(appLink, {})).url); }
        catch(error) { notice(error.message); }
        finally { button.disabled = false; }
        return;
      }
      if (installPrompt) {
        const prompt = installPrompt;
        installPrompt = null;
        confirmInstall.hidden = true;
        try {
          await prompt.prompt();
          return;
        } catch { /* Chrome's menu remains available if its prompt fails. */ }
      }
      describeInstall();
    };
    for (const button of installButtons) button.onclick = openInstall;
    confirmInstall.onclick = openInstall;
    if (app?.fresh && !standalone.matches && navigator.standalone !== true) {
      offerInstall = () => { offerInstall = undefined; if (!justInstalled) describeInstall(); };
    }
    secureButton.onclick = () => {
      const url = new URL('/remote', location.href);
      url.protocol = 'https:';
      url.port = httpsPort;
      location.assign(url);
    };
    addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      installPrompt = event;
      confirmInstall.hidden = false;
    });
    addEventListener('appinstalled', () => {
      installPrompt = null;
      justInstalled = true;
      if (installDialog.open) installDialog.close();
      refreshInstall();
      notice('smartTV installed.');
    });
    standalone.addEventListener('change', refreshInstall);
    refreshInstall();
  }
  for (const dialog of document.querySelectorAll('dialog')) dialog.onclick = event => {
    if (event.target === dialog || event.target.closest('[data-close-dialog]')) dialog.close();
  };
  restartButton.onclick = () => {
    // The restart prompt replaces More instead of stacking two transparent dialogs.
    if (more.open) more.close();
    get('restart-dialog').showModal();
  };
  const restartProgress=get('restart-progress');
  function finishRestart(){
    clearTimeout(restartTimer);
    restartPending=false;
    restartProgress.close();
  }
  get('restart-form').onsubmit = async event => {
    event.preventDefault();
    get('restart-dialog').close();
    if (restartButton.disabled) return;
    restartPending = true;
    setConnection('Restarting');
    restartProgress.showModal();
    restartTimer = setTimeout(() => {
      finishRestart();
      const connected = connection?.readyState === EventSource.OPEN;
      setConnection(connected ? 'Connected' : 'Reconnecting', connected);
      notice('The update or restart may still be running. Check the TV if it does not reconnect.');
    }, 180000);
    try {
      await request('/api/remote/restart', {});
    } catch(error) {
      if(!restartPending)return;
      finishRestart();
      const connected = connection?.readyState === EventSource.OPEN;
      setConnection(connected ? 'Connected' : 'Reconnecting', connected);
      notice(error.message);
    }
  };
  function presence(action) {
    if (app) return app.fetch('/api/remote/'+action, {client}, true).catch(() => {});
    return fetch('/api/remote/'+action, {method:'POST', keepalive:true,
      headers:{'Content-Type':'application/json','X-CSRFToken':csrf},
      body:JSON.stringify({client})}).catch(() => {});
  }
  async function beat() {
    if(!connected)return;
    const started = performance.now();
    if (!idle()&&started - latencyUpdated >= 10000) latency.hidden = true;
    const sample = ++beatSequence;
    const response = await presence('alive');
    if (idle()||sample !== beatSequence || !connected) return;
    if (!response?.ok) { latency.hidden = true; return; }
    latencyUpdated = performance.now();
    const label = `${Math.round(latencyUpdated - started)} ms`;
    if (latency.textContent !== label) latency.textContent = label;
    latency.hidden = false;
  }
  function startBeats() {
    clearInterval(beatTimer);
    beatTimer = setInterval(beat, 5000);
    beat();
  }
  function connect() {
    connection?.close();
    setConnection(connection?'Reconnecting':'Connecting');
    if(!idle())showControls();
    render();
    const streamUrl = '/api/events/remote?'+new URLSearchParams({client,pointer_client:client});
    connection = app ? app.stream(streamUrl) : new EventSource(streamUrl);
    connection.onopen = () => {
      if (restartPending) {
        finishRestart();
        notice('Service is back online.');
      }
      setConnection('Connected', true);
      beat();
      void refreshSites();
    };
    connection.onerror = () => { stopArrow(); void closeCursor(false); setConnection(restartPending ? 'Restarting' : 'Reconnecting'); };
    if (app) connection.onunauthorized = () => { clearInterval(beatTimer); app.forget(); showPairing(); };
    connection.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.type === 'theme') present(message);
      if (message.type === 'state') {
        present(message.state);
        if (state.mode!==message.state.mode || state.browser_epoch!==message.state.browser_epoch ||
            state.websiteBackground!==message.state.websiteBackground || state.localBackground!==message.state.localBackground) {
          stopStick();
          stopArrow();
          if(!idle())for (const id of ['typing','m3u-search-dialog','zoom-dialog']) if (get(id).open) get(id).close();
        }
        const failed = message.state.adblock?.failed && !state.adblock?.failed;
        const lostCursor=state.cursorOwner===client && message.state.cursorOwner!==client;
        state = message.state;
        if (lostCursor) void closeCursor(false);
        render();
        if (failed) notice('Stands could not load. The site opened without it.');
      }
      if (message.type === 'sites') void refreshSites();
      if (message.type === 'browser_ack' && message.client === client) {
        if (typing.open && websiteSearch && message.seq===websiteSearch.seq && message.epoch===websiteSearch.epoch) {
          clearTimeout(websiteSearch.timer);
          if (websiteSearch.failed) return;
          if (!message.error && typeof message.searchField==='string' && message.searchField) {
            websiteSearch.field=message.searchField;
            searchStatus('',true);
          } else searchStatus(message.error || 'The TV did not confirm a search field.');
          return;
        }
        if (message.error) {
          if (message.seq===cursorOpeningSeq) void closeCursor(false);
          notice(message.error);
        } else if (message.notice) notice(message.notice);
      }
    };
    startBeats();
  }
  function showControls(){
    get('pair-panel').inert=true;
    get('pair-panel').classList.add('hidden');
    get('remote-panel').inert=false;
    get('remote-panel').classList.remove('hidden');
  }
  addEventListener('pagehide', event => {
    if (!connection) return;
    clearInterval(beatTimer);
    clearLatency();
    // Locking the phone or backgrounding the tab is not a departure.
    if (!event.persisted) presence('leave');
    connection.close();
  });
  addEventListener('offline', () => { stopStick(); stopArrow(); void closeCursor(false); if(connection) setConnection('Reconnecting'); });
  addEventListener('online', () => {
    if(connection&&!connected)connect();
    else if(!connection&&connectionLabel==='Offline')void bootstrap();
  });
  addEventListener('pageshow', event => {
    if (event.persisted && connection) connect();
  });
  function showPairing() {
    setConnection('Not connected');
    get('remote-panel').inert = true;
    get('remote-panel').classList.add('hidden');
    get('pair-panel').inert = false;
    get('pair-panel').classList.remove('hidden');
    if (app) {
      scanQRButton.hidden = scanning;
      manualTVForm.hidden = false;
      if (!app.canConnect()) {
        get('pair-copy').textContent = 'Scan the QR code on your TV to connect, or enter its address below.';
        get('pair-form').hidden = true;
      }
    }
  }
  get('pair-form').onsubmit = async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    setConnection('Connecting');
    try {
      const result = app ? await app.connect(request) : await request('/api/pair', {});
      state = result.state;
      present(state,true);
      get('service-actions').hidden = !result.restart_available;
      connect();
      offerInstall?.();
    } catch(error) {
      setConnection('Not connected');
      if (app && error.status === 403) { app.forget(); showPairing(); }
      notice(error.message);
    } finally { button.disabled = false; }
  };
  // In-app QR reconnect for the installed remote: when the TV's address
  // changes, the stored session is bound to the old host and cannot follow,
  // so scan the code the TV shows and pair again without leaving the app.
  const scanQRButton = get('scan-qr'), qrVideo = get('qr-video'),
    scanCancel = get('scan-cancel'), scanStatus = get('scan-status'),
    manualTVForm = get('manual-tv-form');
  let scanStream = null, scanTimer = 0, scanning = false, scanDetector = null;
  function scanMessage(text) {
    scanStatus.textContent = text;
    scanStatus.hidden = !text;
  }
  async function stopScan() {
    scanning = false;
    clearTimeout(scanTimer);
    scanStream?.getTracks().forEach(track => track.stop());
    scanStream = null;
    qrVideo.hidden = true;
    scanCancel.hidden = true;
    scanQRButton.hidden = !app;
  }
  async function connectScanned(value) {
    scanMessage('Connecting to TV…');
    await app.reconnect(value);
    const result = await app.connect(request);
    state = result.state;
    present(state, true);
    get('service-actions').hidden = !result.restart_available;
    connect();
    offerInstall?.();
  }
  async function loadQRDecoder() {
    const url = scanQRButton.dataset.qrDecoder;
    if (!url || window.jsQR) return;
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url; script.onload = resolve; script.onerror = reject;
      document.head.append(script);
    });
  }
  async function scanLoop() {
    if (!scanning) return;
    try {
      let text = '';
      if (scanDetector) {
        const codes = await scanDetector.detect(qrVideo).catch(() => []);
        text = codes[0]?.rawValue || '';
      } else if (window.jsQR && qrVideo.readyState >= 2 && qrVideo.videoWidth) {
        const canvas = document.createElement('canvas');
        canvas.width = qrVideo.videoWidth; canvas.height = qrVideo.videoHeight;
        const context = canvas.getContext('2d', {willReadFrequently: true});
        context.drawImage(qrVideo, 0, 0);
        text = window.jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data,
                           canvas.width, canvas.height)?.data || '';
      }
      if (text) {
        await stopScan();
        try { await connectScanned(text); }
        catch (error) { scanMessage(error.message || 'Could not connect to that TV. Try again.'); }
        return;
      }
    } catch { /* Keep scanning through transient frame errors. */ }
    if (scanning) scanTimer = setTimeout(scanLoop, 250);
  }
  scanQRButton.onclick = async () => {
    if (!app || scanning) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      scanMessage('Camera scanning needs a secure (HTTPS) connection. Enter the TV address below instead.');
      return;
    }
    try {
      scanDetector = null;
      try { scanDetector = window.BarcodeDetector ? new BarcodeDetector({formats: ['qr_code']}) : null; }
      catch { scanDetector = null; }
      if (!scanDetector && !window.jsQR) await loadQRDecoder();
      scanStream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}, audio: false});
    } catch {
      scanMessage('Camera unavailable. Allow camera access, or enter the TV address below.');
      return;
    }
    scanning = true;
    scanQRButton.hidden = true;
    scanCancel.hidden = false;
    qrVideo.hidden = false;
    scanMessage('Point the camera at the QR code on your TV.');
    qrVideo.srcObject = scanStream;
    await qrVideo.play().catch(() => {});
    void scanLoop();
  };
  scanCancel.onclick = async () => { await stopScan(); scanMessage(''); };
  addEventListener('pagehide', () => void stopScan());
  document.addEventListener('visibilitychange', () => { if (document.hidden) void stopScan(); });
  manualTVForm.onsubmit = async event => {
    event.preventDefault();
    if (!app) return;
    let value = get('manual-tv').value.trim();
    if (!value) return;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `http://${value}`;
    try {
      const url = new URL(value);
      const path = url.pathname.replace(/\/+$/, '');
      url.pathname = !path || path === '/' ? '/remote' : path;
      url.search = ''; url.hash = '';
      value = url.href;
    } catch { scanMessage('Enter the TV address like 192.168.1.50:8000.'); return; }
    try { await connectScanned(value); }
    catch (error) { scanMessage(error.message || 'Could not connect to that TV.'); }
  };
  if (isSecureContext && 'serviceWorker' in navigator) navigator.serviceWorker.register(app ? './sw.js' : '/sw.js').catch(()=>{});
  if (app) get('remote-url').textContent = app.tv || '';
  function bootstrap(){
  return (app ? (app.canConnect() ? app.connect(request) : Promise.resolve({})) : request('/api/bootstrap')).then(result => {
    csrf = result.csrf; state = result.state || {};
    present(state,true);
    get('service-actions').hidden = !result.restart_available;
    if (result.paired) { connect(); offerInstall?.(); }
    else showPairing();
  }).catch(error => {
    if (app) { if (error.status === 403) app.forget(); showPairing(); }
    else setConnection('Offline');
    notice(error.message);
  });
  }
  void bootstrap();
  activity();
})();
