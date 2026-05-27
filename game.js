// ── Constants ─────────────────────────────────────────────
const BLITZ_TIME = 5 * 60;   // 5 min
const SEC_PER_FLAG = 1200 / 197; // ~6.09 seg por bandera (197 países = 20 mins)
const STATS_KEY = 'flags_game_stats';

// ── State ─────────────────────────────────────────────────
const filterState = {
  continents: new Set(["europa","africa","asia","america_norte","america_sur","oceania"]),
  groups: new Set(["caribe","atlantico","pacifico","indico","otros"]),
  individualTer: null,
};
let gameMode = 'normal';
let activePool=[], queue=[], skipped=[], answered=[];
let currentCountry=null, timerInterval=null;
let timeLeft=0, initialTime=0, elapsed=0;
let totalCorrect=0, totalFailed=0;
let failedPerFlag = new Map(); // code -> failed attempts this round
let studyFilter='all', statsSort='all', individualOpen=false;

const $=id=>document.getElementById(id);
const shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b};
const fmt=s=>`${String(Math.floor(Math.abs(s)/60)).padStart(2,'0')}:${String(Math.abs(s)%60).padStart(2,'0')}`;

// ── Tabs ──────────────────────────────────────────────────
function switchTab(tab){
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(t=>t.classList.remove('active'));
  const screenMap={play:'home',study:'study',stats:'stats'};
  $(`screen-${screenMap[tab]||tab}`).classList.add('active');
  $(`tab-${tab}`).classList.add('active');
  if(tab==='study') renderStudy();
  if(tab==='stats') renderStats();
}
function goHome(){stopTimer();switchTab('play');updateFilterCount();}

// ── Filter ────────────────────────────────────────────────
function getFilteredCountries(){
  return COUNTRIES.filter(c=>{
    if(c.type==='country') return filterState.continents.has(c.continent);
    if(filterState.individualTer!==null) return filterState.individualTer.has(c.code);
    return filterState.groups.has(c.group);
  });
}
function updateFilterCount(){
  const n=getFilteredCountries().length;
  $('filter-count').textContent=n;
  $('btn-start').disabled=n===0;
  updateTimeEstimate(n);
}
function updateTimeEstimate(n){
  const el=$('mode-time-desc');if(!el)return;
  if(gameMode==='blitz') el.textContent='5 min fijos';
  else if(gameMode==='free') el.textContent='Tiempo libre';
  else{
    const s=Math.max(300,n*SEC_PER_FLAG);
    const m=Math.round(s/60);
    el.textContent=`~${m} min para ${n} banderas`;
  }
}
function applyPreset(preset){
  document.querySelectorAll('.preset-btn').forEach(b=>b.classList.remove('active'));
  document.querySelector(`[data-preset="${preset}"]`).classList.add('active');
  const aC=["europa","africa","asia","america_norte","america_sur","oceania"];
  const aG=["caribe","atlantico","pacifico","indico","otros"];
  if(preset==='all'){filterState.continents=new Set(aC);filterState.groups=new Set(aG);}
  else if(preset==='countries'){filterState.continents=new Set(aC);filterState.groups=new Set();}
  else{filterState.continents=new Set();filterState.groups=new Set(aG);}
  filterState.individualTer=null;
  syncToggleUI();updateFilterCount();
}
function syncToggleUI(){
  document.querySelectorAll('[data-continent]').forEach(b=>b.classList.toggle('active',filterState.continents.has(b.dataset.continent)));
  document.querySelectorAll('[data-group]').forEach(b=>b.classList.toggle('active',filterState.groups.has(b.dataset.group)));
}
function toggleContinent(btn){
  const c=btn.dataset.continent;
  filterState.continents.has(c)?filterState.continents.delete(c):filterState.continents.add(c);
  btn.classList.toggle('active');updatePresetFromState();updateFilterCount();
}
function toggleGroup(btn){
  if(filterState.individualTer!==null)filterState.individualTer=null;
  const g=btn.dataset.group;
  filterState.groups.has(g)?filterState.groups.delete(g):filterState.groups.add(g);
  btn.classList.toggle('active');updatePresetFromState();updateFilterCount();
}
function updatePresetFromState(){
  const aC=["europa","africa","asia","america_norte","america_sur","oceania"];
  const aG=["caribe","atlantico","pacifico","indico","otros"];
  document.querySelectorAll('.preset-btn').forEach(b=>b.classList.remove('active'));
  if(aC.every(c=>filterState.continents.has(c))&&aG.every(g=>filterState.groups.has(g)))
    document.querySelector('[data-preset="all"]').classList.add('active');
  else if(aC.every(c=>filterState.continents.has(c))&&filterState.groups.size===0)
    document.querySelector('[data-preset="countries"]').classList.add('active');
  else if(filterState.continents.size===0&&aG.every(g=>filterState.groups.has(g)))
    document.querySelector('[data-preset="territories"]').classList.add('active');
}
function setMode(btn,mode){
  gameMode=mode;
  document.querySelectorAll('.mode-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  updateTimeEstimate(getFilteredCountries().length);
}
function toggleIndividualTer(){
  individualOpen=!individualOpen;
  const wrap=$('ter-individual-wrap'),btn=$('ter-toggle-individual');
  if(individualOpen){
    wrap.classList.remove('hidden');
    btn.innerHTML='<i class="ph ph-list-checks"></i> Ocultar selección individual';
    buildIndividualList();
  } else {
    wrap.classList.add('hidden');
    btn.innerHTML='<i class="ph ph-list-checks"></i> Selección individual de territorios';
    filterState.individualTer=null;syncToggleUI();updateFilterCount();
  }
}
function buildIndividualList(){
  const list=$('ter-individual-list');list.innerHTML='';
  const ters=COUNTRIES.filter(c=>c.type==='territory');
  if(filterState.individualTer===null)
    filterState.individualTer=new Set(ters.filter(c=>filterState.groups.has(c.group)).map(c=>c.code));
  const grouped={};
  ters.forEach(c=>{if(!grouped[c.group])grouped[c.group]=[];grouped[c.group].push(c);});
  Object.entries(GROUP_LABELS).forEach(([gk,gl])=>{
    if(!grouped[gk])return;
    const hdr=document.createElement('div');
    hdr.style.cssText='width:100%;font-size:.68rem;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.07em;margin-top:.5rem;margin-bottom:.2rem';
    hdr.textContent=`${GROUP_EMOJIS[gk]} ${gl}`;list.appendChild(hdr);
    grouped[gk].forEach(c=>{
      const lbl=document.createElement('label');
      lbl.className=filterState.individualTer.has(c.code)?'checked':'';
      lbl.innerHTML=`<input type="checkbox" ${filterState.individualTer.has(c.code)?'checked':''}/>
        <img src="${FLAG_CDN(c.code)}" alt=""/> ${c.name}`;
      lbl.querySelector('input').addEventListener('change',e=>{
        if(e.target.checked){filterState.individualTer.add(c.code);lbl.classList.add('checked');}
        else{filterState.individualTer.delete(c.code);lbl.classList.remove('checked');}
        updateFilterCount();
      });
      list.appendChild(lbl);
    });
  });
}

// ── Game ──────────────────────────────────────────────────
function startGame(){
  activePool=shuffle(getFilteredCountries());
  if(!activePool.length)return;

  queue=[...activePool];skipped=[];answered=[];
  failedPerFlag=new Map();
  totalCorrect=0;totalFailed=0;elapsed=0;

  // Reset skipped panel
  $('skipped-section').classList.add('hidden');
  $('skipped-list').innerHTML='';

  // Timer setup
  if(gameMode==='blitz'){initialTime=BLITZ_TIME;timeLeft=BLITZ_TIME;}
  else if(gameMode==='free'){initialTime=0;timeLeft=999999;}
  else{initialTime=Math.max(300,Math.round(activePool.length*SEC_PER_FLAG));timeLeft=initialTime;}

  $('hdr-correct').textContent='0';$('hdr-errors').textContent='0';
  $('prog-total').textContent=activePool.length;
  const td=$('timer-display');
  if(gameMode==='free'){td.textContent='00:00';td.className='game-timer free';}
  else{td.textContent=fmt(timeLeft);td.className='game-timer';}

  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(t=>t.classList.remove('active'));
  $('screen-game').classList.add('active');
  startTimer();loadNext();
}

function startTimer(){
  timerInterval=setInterval(()=>{
    elapsed++;
    if(gameMode==='free'){
      $('timer-display').textContent=fmt(elapsed);
    } else {
      timeLeft--;
      $('timer-display').textContent=fmt(timeLeft);
      const td=$('timer-display');
      if(timeLeft<=60) td.className='game-timer danger';
      else if(timeLeft<=initialTime*0.15) td.className='game-timer warning';
      else td.className='game-timer';
      if(timeLeft<=0) endGame();
    }
  },1000);
}
function stopTimer(){clearInterval(timerInterval);}

function loadNext(){
  if(!queue.length){
    if(skipped.length){queue=[...skipped];skipped=[];updateSkippedPanel();}
    else{endGame();return;}
  }
  currentCountry=queue.shift();
  const inp=$('answer-input');
  inp.value='';inp.disabled=false;inp.className='';
  $('hint-msg').textContent='';$('hint-msg').className='hint-msg';
  $('flag-feedback').className='flag-overlay hidden';
  $('btn-skip').classList.remove('hidden');
  $('btn-skip-answered').classList.add('hidden');
  const img=$('flag-img');
  img.style.opacity='.4';img.src=FLAG_CDN(currentCountry.code);
  img.onload=()=>{img.style.opacity='1';};
  updateProgress();inp.focus();
}

function updateProgress(){
  const done=answered.length,total=activePool.length;
  $('progress-bar').style.width=(done/total*100)+'%';
  const rem=queue.length+skipped.length;
  $('prog-current').textContent=Math.max(1,total-rem);
  $('prog-total').textContent=total;
}

function checkAnswer(){
  const inp=$('answer-input');
  if(!inp.value.trim()||inp.disabled)return;
  const input=inp.value;
  const correct=COUNTRIES.find(c=>c.code===currentCountry.code);
  const ok=normalize(input)===normalize(correct.name)||correct.aliases.some(a=>normalize(input)===normalize(a));
  if(ok){
    totalCorrect++;answered.push(currentCountry);
    $('hdr-correct').textContent=totalCorrect;
    inp.className='correct-input';inp.disabled=true;
    $('hint-msg').innerHTML=`<i class="ph-bold ph-check-circle"></i> ¡Correcto! ${currentCountry.name}`;
    $('hint-msg').className='hint-msg success';
    const fb=$('flag-feedback');fb.className='flag-overlay correct';
    fb.innerHTML='<i class="ph-bold ph-check-circle"></i>';
    $('btn-skip').classList.add('hidden');$('btn-skip-answered').classList.remove('hidden');
    setTimeout(loadNext,1100);
  } else {
    totalFailed++;$('hdr-errors').textContent=totalFailed;
    failedPerFlag.set(currentCountry.code,(failedPerFlag.get(currentCountry.code)||0)+1);
    inp.classList.add('shake');
    const fb=$('flag-feedback');fb.className='flag-overlay wrong';
    fb.innerHTML='<i class="ph-bold ph-x-circle"></i>';
    setTimeout(()=>{inp.classList.remove('shake');fb.className='flag-overlay hidden';},550);
    $('hint-msg').innerHTML='<i class="ph ph-x-circle"></i> Incorrecto. Inténtalo de nuevo o pasa.';
    $('hint-msg').className='hint-msg error';
    inp.value='';inp.focus();
  }
}

function skipCurrent(){
  if(!currentCountry)return;
  skipped.push(currentCountry);updateSkippedPanel();loadNext();
}
function updateSkippedPanel(){
  const panel=$('skipped-section');
  if(!skipped.length){panel.classList.add('hidden');return;}
  panel.classList.remove('hidden');
  $('skipped-count').textContent=skipped.length;
  const list=$('skipped-list');list.innerHTML='';
  skipped.forEach(c=>{
    const chip=document.createElement('div');chip.className='skipped-chip';
    chip.title='Saltar a esta bandera';
    chip.innerHTML=`<img src="${FLAG_CDN(c.code)}" alt="Bandera pendiente"/>`;
    chip.addEventListener('click',()=>jumpTo(c));list.appendChild(chip);
  });
}
function jumpTo(country){
  if(currentCountry&&!answered.find(c=>c.code===currentCountry.code)) skipped.push(currentCountry);
  skipped=skipped.filter(c=>c.code!==country.code);
  currentCountry=country;
  const inp=$('answer-input');
  inp.value='';inp.disabled=false;inp.className='';
  $('hint-msg').textContent='';$('hint-msg').className='hint-msg';
  $('flag-feedback').className='flag-overlay hidden';
  $('btn-skip').classList.remove('hidden');$('btn-skip-answered').classList.add('hidden');
  const img=$('flag-img');img.style.opacity='.4';img.src=FLAG_CDN(country.code);
  img.onload=()=>{img.style.opacity='1';};
  updateSkippedPanel();inp.focus();
}
function confirmSurrender(){
  const ov=document.createElement('div');ov.className='modal-overlay';
  ov.innerHTML=`<div class="modal-box">
    <h3>¿Rendirse?</h3>
    <p>Terminarás la ronda y verás los resultados.</p>
    <div class="modal-actions">
      <button class="btn-outline" id="mc">Seguir jugando</button>
      <button class="action-btn danger" id="ms"><i class="ph ph-flag"></i> Rendirse</button>
    </div></div>`;
  document.body.appendChild(ov);
  ov.querySelector('#mc').onclick=()=>ov.remove();
  ov.querySelector('#ms').onclick=()=>{ov.remove();endGame();};
}

function endGame(){
  stopTimer();
  const missed=[...queue,...skipped];
  if(currentCountry&&!answered.find(c=>c.code===currentCountry.code)) missed.push(currentCountry);

  // Save stats
  const st=loadStats();
  if(!st._meta) st._meta={sessions:0};
  st._meta.sessions++;
  answered.forEach(c=>{
    if(!st[c.code]) st[c.code]={shown:0,correct:0,failed:0};
    st[c.code].shown++;st[c.code].correct++;
    st[c.code].failed+=(failedPerFlag.get(c.code)||0);
  });
  missed.forEach(c=>{
    if(!st[c.code]) st[c.code]={shown:0,correct:0,failed:0};
    st[c.code].shown++;
    st[c.code].failed+=(failedPerFlag.get(c.code)||0);
  });
  saveStats(st);

  // Show results
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  $('screen-results').classList.add('active');

  const total=activePool.length,wrong=total-totalCorrect;
  const pct=totalCorrect/total*100;
  const accuracy=(totalCorrect+totalFailed)===0?0:Math.round(totalCorrect/(totalCorrect+totalFailed)*100);
  const timeUsed=gameMode==='free'?elapsed:(initialTime-timeLeft);

  $('res-correct').textContent=totalCorrect;
  $('res-wrong').textContent=wrong;
  $('res-attempts').textContent=totalFailed;
  $('res-time').textContent=fmt(timeUsed);
  $('results-subtitle').innerHTML=`Acertaste <strong>${totalCorrect}</strong> de <strong>${total}</strong> banderas (<strong>${Math.round(pct)}%</strong>)`;

  setTimeout(()=>{$('accuracy-bar').style.width=accuracy+'%';$('accuracy-pct').textContent=accuracy+'%';},300);

  const ring=$('results-icon-ring'),icon=$('results-icon');
  if(pct>=90){ring.className='results-icon-ring gold';icon.className='ph-bold ph-trophy';$('results-title').textContent='¡Increíble!';}
  else if(pct>=70){ring.className='results-icon-ring gold';icon.className='ph-bold ph-star';$('results-title').textContent='¡Muy bien!';}
  else if(pct>=50){ring.className='results-icon-ring silver';icon.className='ph-bold ph-thumbs-up';$('results-title').textContent='Buen intento';}
  else if(pct>=25){ring.className='results-icon-ring bronze';icon.className='ph-bold ph-globe-hemisphere-west';$('results-title').textContent='Sigue practicando';}
  else{ring.className='results-icon-ring bronze';icon.className='ph-bold ph-book-open';$('results-title').textContent='A estudiar se ha dicho';}

  const ml=$('missed-list');ml.innerHTML='';
  missed.forEach(c=>{
    const el=document.createElement('div');el.className='missed-item';
    el.innerHTML=`<img src="${FLAG_CDN(c.code)}" alt="${c.name}"/><span>${c.name}</span>`;
    ml.appendChild(el);
  });
  if(!missed.length) ml.innerHTML='<p style="color:var(--green);font-weight:700;grid-column:1/-1">¡Acertaste todas!</p>';
}

// ── Stats ─────────────────────────────────────────────────
function loadStats(){try{return JSON.parse(localStorage.getItem(STATS_KEY)||'{}');}catch{return {};}}
function saveStats(st){localStorage.setItem(STATS_KEY,JSON.stringify(st));}

function renderStats(){
  const st=loadStats();
  const meta=st._meta||{sessions:0};

  // Compute global totals
  let totalShown=0,totalCorrGlobal=0,totalFailedGlobal=0;
  COUNTRIES.forEach(c=>{
    const d=st[c.code];if(!d)return;
    totalShown+=d.shown;totalCorrGlobal+=d.correct;totalFailedGlobal+=d.failed;
  });
  const globalAcc=totalShown===0?0:Math.round(totalCorrGlobal/totalShown*100);

  $('stat-sessions').textContent=meta.sessions;
  $('stat-total-correct').textContent=totalCorrGlobal;
  $('stat-flags-seen').textContent=totalShown;
  $('stat-accuracy').textContent=globalAcc+'%';

  // Build flag grid
  let list=[...COUNTRIES];
  if(statsSort==='unseen') list=list.filter(c=>!st[c.code]||st[c.code].shown===0);
  else if(['europa','africa','asia','america_norte','america_sur','oceania'].includes(statsSort))
    list=list.filter(c=>c.continent===statsSort||c.group===statsSort);

  // Sort
  list.sort((a,b)=>{
    const da=st[a.code],db=st[b.code];
    const pa=da&&da.shown?da.correct/da.shown:null;
    const pb=db&&db.shown?db.correct/db.shown:null;
    if(statsSort==='hardest'){
      if(pa===null&&pb===null) return a.name.localeCompare(b.name,'es');
      if(pa===null) return 1;if(pb===null) return -1;
      return pa-pb;
    }
    if(statsSort==='easiest'){
      if(pa===null&&pb===null) return a.name.localeCompare(b.name,'es');
      if(pa===null) return 1;if(pb===null) return -1;
      return pb-pa;
    }
    return a.name.localeCompare(b.name,'es');
  });

  const grid=$('stats-grid');grid.innerHTML='';
  list.forEach(c=>{
    const d=st[c.code];
    const shown=d?d.shown:0,correct=d?d.correct:0,failed=d?d.failed:0;
    const pct=shown===0?null:Math.round(correct/shown*100);
    const colorClass=shown===0?'unseen':pct>=70?'good':pct>=40?'mid':'bad';
    const barW=pct===null?0:pct;
    const card=document.createElement('div');
    card.className=`sfcard ${colorClass}`;
    card.innerHTML=`<img src="${FLAG_CDN(c.code)}" alt="${c.name}" loading="lazy"/>
      <div class="sfcard-name">${c.name}</div>
      <div class="sfcard-pct">${pct===null?'—':pct+'%'}</div>
      <div class="sfcard-bar"><div class="sfcard-fill" style="width:${barW}%"></div></div>
      <div class="sfcard-detail">${shown===0?'No jugada':`${correct}/${shown} veces · ${failed} fallos`}</div>`;
    grid.appendChild(card);
  });
}

function setStatSort(btn,sort){
  document.querySelectorAll('.stat-filter-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');statsSort=sort;renderStats();
}

function clearStats(){
  if(!confirm('¿Borrar todo el historial de estadísticas? Esta acción no se puede deshacer.'))return;
  localStorage.removeItem(STATS_KEY);renderStats();
}

// ── Study ─────────────────────────────────────────────────
function setStudyFilter(btn,filter){
  document.querySelectorAll('.sf').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');studyFilter=filter;renderStudy();
}
function renderStudy(){
  const raw=($('study-search').value||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  let list=COUNTRIES.filter(c=>{
    if(studyFilter==='countries') return c.type==='country';
    if(studyFilter==='territories') return c.type==='territory';
    if(c.continent===studyFilter) return true;
    return studyFilter==='all';
  });
  if(raw) list=list.filter(c=>normalize(c.name).includes(raw)||c.aliases.some(a=>normalize(a).includes(raw)));
  list.sort((a,b)=>a.name.localeCompare(b.name,'es'));
  $('study-count').textContent=`${list.length} ${list.length===1?'bandera':'banderas'}`;
  const grid=$('study-grid');grid.innerHTML='';
  list.forEach(c=>{
    const card=document.createElement('div');card.className='study-card';
    const tag=c.type==='country'
      ?`<span class="study-card-tag tag-c">${CONTINENT_LABELS[c.continent]||''}</span>`
      :`<span class="study-card-tag tag-t">${GROUP_LABELS[c.group]||''}</span>`;
    card.innerHTML=`<img src="${FLAG_CDN(c.code)}" alt="${c.name}" loading="lazy"/>
      <div class="study-card-name">${c.name}</div>${tag}`;
    grid.appendChild(card);
  });
}

// ── Events ────────────────────────────────────────────────
$('btn-check').addEventListener('click',checkAnswer);
$('answer-input').addEventListener('keydown',e=>{if(e.key==='Enter')checkAnswer();});

// ── Init ──────────────────────────────────────────────────
updateFilterCount();
