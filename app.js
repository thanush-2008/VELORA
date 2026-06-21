/* =========================================================
   VELORA — app.js
   ========================================================= */

const STORAGE_KEY = 'velora_state_v1';

const COLOR_OPTIONS = [
  '#E11D48','#F97316','#D97706','#65A30D','#15803D','#0D9488',
  '#0284C7','#4F46E5','#8B5CF6','#C026D3','#DB2777','#475569'
];

const BADGES = [
  { id:'first_step',  icon:'🌱', name:'First Step',    test: s => s.totalCompletions >= 1 },
  { id:'streak_3',    icon:'🔥', name:'3-Day Streak',  test: s => s.bestStreak >= 3 },
  { id:'streak_7',    icon:'⚡', name:'7-Day Streak',  test: s => s.bestStreak >= 7 },
  { id:'streak_30',   icon:'👑', name:'30-Day Streak', test: s => s.bestStreak >= 30 },
  { id:'perfect_day', icon:'💯', name:'Perfect Day',   test: s => s.hadPerfectDay },
  { id:'ten_habits',  icon:'📚', name:'10 Routines',   test: s => s.totalHabitsCreated >= 10 },
];

const MOOD_OPTIONS = [
  { id:'great', emoji:'😄', label:'Great' },
  { id:'good',  emoji:'🙂', label:'Good' },
  { id:'okay',  emoji:'😐', label:'Okay' },
  { id:'low',   emoji:'😔', label:'Low' },
  { id:'bad',   emoji:'😢', label:'Bad' },
];

/* Weekly reward tiers — assigned to a completed Mon-Sun week based on its average % */
const WEEK_TIERS = [
  { min:90, icon:'💎', name:'Flawless Week' },
  { min:75, icon:'🥇', name:'Elite Week' },
  { min:50, icon:'🥈', name:'Strong Week' },
  { min:0,  icon:'🥉', name:'Building Week' },
];

let state = loadState();
let activeColor = state.profile ? state.profile.color : COLOR_OPTIONS[0];
let activeCalYear = 2026;
let pendingHabitIdForSub = null;
let pendingWeekKey = null;

/* ---------------- State helpers ---------------- */
function defaultState(){
  return {
    profile: null,              // { name, dob, color }
    theme: 'rose',
    habits: [],                  // { id, title, subs:[{id,title,done}] } — TODAY's live, editable list
    history: {},                  // { 'YYYY-MM-DD': { pct, habits, totalSub, doneSub, mood } } — locked past days
    currentDay: null,             // 'YYYY-MM-DD' of the day currently being edited live
    todayMood: null,              // mood id for today, resets each new day
    bestStreak: 0,
    totalHabitsCreated: 0,
    totalCompletions: 0,
    hadPerfectDay: false,
  };
}

function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(raw) return Object.assign(defaultState(), JSON.parse(raw));
  }catch(e){ console.warn('Velora: could not load state', e); }
  return defaultState();
}

function saveState(){
  try{
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }catch(e){ console.warn('Velora: could not save state', e); }
}

function todayKey(d){
  d = d || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}

function parseKey(key){
  const [y,m,d] = key.split('-').map(Number);
  return new Date(y, m-1, d);
}

/* Monday-Sunday week bounds for a given date */
function weekBoundsFor(date){
  const d = new Date(date);
  const dow = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);
  monday.setHours(0,0,0,0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { monday, sunday };
}

function fmtShort(date){
  return date.toLocaleDateString('en-US', { month:'short', day:'numeric' });
}

/* ---------------- Day rollover: lock yesterday, start fresh today ---------------- */
function ensureCurrentDay(){
  const todStr = todayKey();
  if(state.currentDay === null){
    // very first run for this profile
    state.currentDay = todStr;
    saveState();
    return;
  }
  if(state.currentDay === todStr) return; // same day, nothing to do

  // A different (later) day has begun — archive the previous working day, then reset
  archiveDay(state.currentDay);
  state.habits = [];
  state.todayMood = null;
  state.currentDay = todStr;
  saveState();
}

function archiveDay(dayKey){
  const habitsSnapshot = state.habits.map(h => ({
    id: h.id,
    title: h.title,
    subs: h.subs.map(s => ({ id:s.id, title:s.title, done:s.done }))
  }));
  const totalSub = habitsSnapshot.reduce((acc,h) => acc + h.subs.length, 0);
  const doneSub = habitsSnapshot.reduce((acc,h) => acc + h.subs.filter(s=>s.done).length, 0);
  const pct = overallPct();

  state.history[dayKey] = {
    pct: pct,
    habits: habitsSnapshot,
    totalSub: totalSub,
    doneSub: doneSub,
    mood: state.todayMood
  };
}

/* ---------------- Screen navigation ---------------- */
function showScreen(id){
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

/* ============================================================
   SPLASH
   ============================================================ */
function initSplash(){
  setTimeout(() => {
    if(state.profile){
      applyTheme(state.theme, false);
      enterMainApp();
    }else{
      showScreen('onboarding');
    }
  }, 3000);
}

/* ============================================================
   ONBOARDING
   ============================================================ */
function initOnboarding(){
  const colorGrid = document.getElementById('colorGrid');
  COLOR_OPTIONS.forEach((c, i) => {
    const sw = document.createElement('button');
    sw.className = 'color-swatch' + (i===0 ? ' selected' : '');
    sw.style.background = c;
    sw.dataset.color = c;
    sw.addEventListener('click', () => {
      document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
      sw.classList.add('selected');
      activeColor = c;
      updateProfilePreview();
    });
    colorGrid.appendChild(sw);
  });
  activeColor = COLOR_OPTIONS[0];
  updateProfilePreview();

  document.querySelectorAll('.onboard-next').forEach(btn => {
    btn.addEventListener('click', () => {
      const current = btn.closest('.onboard-step');
      if(current.dataset.step === '1' && !document.getElementById('inputName').value.trim()){
        shake(document.getElementById('inputName'));
        return;
      }
      if(current.dataset.step === '2' && !document.getElementById('inputDob').value){
        shake(document.getElementById('inputDob'));
        return;
      }
      goToStep(btn.dataset.next);
    });
  });
  document.querySelectorAll('.onboard-back').forEach(btn => {
    btn.addEventListener('click', () => goToStep(btn.dataset.back));
  });

  document.getElementById('inputName').addEventListener('input', updateProfilePreview);

  document.getElementById('finishOnboarding').addEventListener('click', () => {
    const name = document.getElementById('inputName').value.trim();
    const dob = document.getElementById('inputDob').value;
    if(!name){ goToStep('1'); return; }
    state.profile = { name: name, dob: dob, color: activeColor };
    state.currentDay = todayKey();
    saveState();
    enterMainApp();
  });
}

function goToStep(stepNum){
  document.querySelectorAll('.onboard-step').forEach(s => s.classList.remove('active'));
  document.querySelector('.onboard-step[data-step="' + stepNum + '"]').classList.add('active');
  document.getElementById('stepNum').textContent = stepNum;
  document.getElementById('onboardProgressBar').style.width = (stepNum * 33.33) + '%';
}

function updateProfilePreview(){
  const name = document.getElementById('inputName').value.trim();
  const initial = name ? name[0].toUpperCase() : '?';
  const pill = document.getElementById('profilePreview');
  pill.textContent = initial;
  pill.style.background = activeColor;
  document.getElementById('profilePreviewName').textContent = name || 'Your mark';
}

function shake(el){
  el.animate(
    [{transform:'translateX(0)'},{transform:'translateX(-6px)'},{transform:'translateX(6px)'},{transform:'translateX(0)'}],
    {duration:300}
  );
}

/* ============================================================
   MAIN APP
   ============================================================ */
function enterMainApp(){
  ensureCurrentDay();
  showScreen('mainApp');
  renderProfileMark();
  renderDate();
  renderHabits();
  recalcOverall(true);
}

function renderProfileMark(){
  const mark = document.getElementById('profileMark');
  if(state.todayMood){
    const mood = MOOD_OPTIONS.find(m => m.id === state.todayMood);
    mark.textContent = mood ? mood.emoji : state.profile.name[0].toUpperCase();
  }else{
    mark.textContent = state.profile.name[0].toUpperCase();
  }
  mark.style.background = state.profile.color;
}

function renderDate(){
  const now = new Date();
  const opts = { weekday:'long', month:'long', day:'numeric', year:'numeric' };
  document.getElementById('dateToday').textContent = now.toLocaleDateString('en-US', opts);
}

/* ---------------- Habit CRUD ---------------- */
function genId(){ return 'id_' + Date.now() + '_' + Math.random().toString(36).slice(2,7); }

function addHabit(title){
  state.habits.push({ id: genId(), title: title, subs: [] });
  state.totalHabitsCreated++;
  saveState();
  renderHabits();
  recalcOverall(true);
}

function deleteSub(habitId, subId){
  const h = state.habits.find(h => h.id === habitId);
  if(!h) return;
  h.subs = h.subs.filter(s => s.id !== subId);
  saveState();
  renderHabits();
  recalcOverall(true);
}

function addSub(habitId, title){
  const h = state.habits.find(h => h.id === habitId);
  if(!h) return;
  h.subs.push({ id: genId(), title: title, done: false });
  saveState();
  renderHabits();
  recalcOverall(true);
}

function toggleSub(habitId, subId){
  const h = state.habits.find(h => h.id === habitId);
  if(!h) return;
  const s = h.subs.find(s => s.id === subId);
  if(!s) return;
  s.done = !s.done;
  if(s.done) state.totalCompletions++;
  saveState();
  renderHabits();
  recalcOverall(true);
}

/* ---------------- Percentage math ---------------- */
function habitPct(h){
  if(!h.subs.length) return 0;
  const done = h.subs.filter(s => s.done).length;
  return Math.round((done / h.subs.length) * 100);
}

function overallPct(){
  const habitsWithSubs = state.habits.filter(h => h.subs.length > 0);
  if(!habitsWithSubs.length) return 0;
  const sum = habitsWithSubs.reduce((acc, h) => acc + habitPct(h), 0);
  return Math.round(sum / habitsWithSubs.length);
}

function pctClass(pct){
  if(pct < 50) return 'red';
  if(pct < 75) return 'yellow';
  return 'green'; // covers the >=90 "green" zone and the 75-89 mid zone alike on cards; ring below refines further
}

/* For the big ring we honor the exact spec: <50 red, <75 yellow, >=90 green.
   75-89 sits between yellow's upper bound and green's lower bound in the brief —
   we treat that band as yellow since it has not yet crossed the green (>=90) threshold. */
function ringColorVar(pct){
  if(pct < 50) return 'var(--c-red)';
  if(pct < 90) return 'var(--c-yellow)';
  return 'var(--c-green)';
}
function cardColorVar(pct){
  if(pct < 50) return 'var(--c-red)';
  if(pct < 90) return 'var(--c-yellow)';
  return 'var(--c-green)';
}
function cardColorClass(pct){
  if(pct < 50) return 'pct-red';
  if(pct < 90) return 'pct-yellow';
  return 'pct-green';
}

function recalcOverall(snapshot){
  const pct = overallPct();
  const pctEl = document.getElementById('overallPct');
  const ringFg = document.getElementById('ringFg');
  pctEl.textContent = pct + '%';

  const circumference = 326.7;
  const offset = circumference - (circumference * pct / 100);
  ringFg.style.strokeDashoffset = offset;
  ringFg.style.stroke = ringColorVar(pct);

  if(pct >= 100 && state.habits.length){
    state.hadPerfectDay = true;
  }

  if(snapshot){
    updateStreak();
    saveState();
  }
}

/* ---------------- Render habit cards ---------------- */
function renderHabits(){
  const list = document.getElementById('habitsList');
  const empty = document.getElementById('emptyState');
  list.innerHTML = '';

  if(!state.habits.length){
    empty.classList.add('show');
    return;
  }
  empty.classList.remove('show');

  state.habits.forEach(h => {
    const pct = habitPct(h);
    const card = document.createElement('div');
    card.className = 'habit-card';

    const top = document.createElement('div');
    top.className = 'habit-card-top';
    const title = document.createElement('span');
    title.className = 'habit-title';
    title.textContent = h.title;
    const pctBox = document.createElement('span');
    pctBox.className = 'habit-pct ' + cardColorClass(pct);
    pctBox.textContent = pct + '%';
    top.appendChild(title);
    top.appendChild(pctBox);

    const track = document.createElement('div');
    track.className = 'habit-track';
    const fill = document.createElement('div');
    fill.className = 'habit-track-fill';
    fill.style.width = pct + '%';
    fill.style.background = cardColorVar(pct);
    track.appendChild(fill);

    const subList = document.createElement('div');
    subList.className = 'sub-list';
    h.subs.forEach(s => {
      const row = document.createElement('div');
      row.className = 'sub-item';

      const check = document.createElement('button');
      check.className = 'sub-check' + (s.done ? ' checked' : '');
      check.textContent = s.done ? '✓' : '';
      check.addEventListener('click', () => toggleSub(h.id, s.id));

      const label = document.createElement('span');
      label.className = 'sub-label' + (s.done ? ' checked' : '');
      label.textContent = s.title;

      const del = document.createElement('button');
      del.className = 'sub-del';
      del.textContent = '✕';
      del.title = 'Remove task';
      del.addEventListener('click', () => deleteSub(h.id, s.id));

      row.appendChild(check);
      row.appendChild(label);
      row.appendChild(del);
      subList.appendChild(row);
    });

    const addSubBtn = document.createElement('button');
    addSubBtn.className = 'add-sub-btn';
    addSubBtn.textContent = '+ Add task';
    addSubBtn.addEventListener('click', () => openSubSheet(h.id));

    card.appendChild(top);
    card.appendChild(track);
    if(h.subs.length) card.appendChild(subList);
    card.appendChild(addSubBtn);

    list.appendChild(card);
  });
}

/* ---------------- Mood ---------------- */
function setTodayMood(moodId){
  state.todayMood = moodId;
  saveState();
  renderProfileMark();
}

/* Get a read-only snapshot for any date — live data for today, locked record for past days */
function getDayData(key){
  const todStr = todayKey();
  if(key === todStr){
    const habitsSnapshot = state.habits.map(h => ({
      id: h.id, title: h.title,
      subs: h.subs.map(s => ({ id:s.id, title:s.title, done:s.done }))
    }));
    const totalSub = habitsSnapshot.reduce((acc,h)=> acc+h.subs.length, 0);
    const doneSub = habitsSnapshot.reduce((acc,h)=> acc+h.subs.filter(s=>s.done).length, 0);
    return {
      pct: overallPct(),
      habits: habitsSnapshot,
      totalSub: totalSub,
      doneSub: doneSub,
      mood: state.todayMood,
      isToday: true
    };
  }
  const entry = state.history[key];
  if(!entry) return null;
  return Object.assign({}, entry, { isToday:false });
}

/* ============================================================
   STREAKS
   ============================================================ */
function updateStreak(){
  // Walk backwards day-by-day through locked history. Today (still live/unlocked)
  // counts toward the streak too, using its current live percentage.
  let streak = 0;
  let cursor = new Date();
  let first = true;
  while(true){
    const key = todayKey(cursor);
    let pct;
    if(first){
      pct = overallPct(); // today's live, in-progress percentage
      first = false;
    }else{
      const entry = state.history[key];
      pct = entry ? entry.pct : undefined;
    }
    if(pct !== undefined && pct >= 75){
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }else{
      break;
    }
  }
  if(streak > state.bestStreak) state.bestStreak = streak;
  state.currentStreak = streak;
}

/* ============================================================
   CALENDAR PAGE
   ============================================================ */
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DOW = ['S','M','T','W','T','F','S'];

function renderCalendar(){
  const grid = document.getElementById('yearGrid');
  grid.innerHTML = '';

  for(let m = 0; m < 12; m++){
    grid.appendChild(buildMonthBlock(activeCalYear, m));
  }
}

function buildMonthBlock(year, monthIdx){
  const block = document.createElement('div');
  block.className = 'month-block';

  const name = document.createElement('p');
  name.className = 'month-name';
  name.textContent = MONTH_NAMES[monthIdx] + ' ' + year;
  block.appendChild(name);

  const dow = document.createElement('div');
  dow.className = 'month-dow';
  DOW.forEach(d => {
    const s = document.createElement('span');
    s.textContent = d;
    dow.appendChild(s);
  });
  block.appendChild(dow);

  const days = document.createElement('div');
  days.className = 'month-days';

  const firstDay = new Date(year, monthIdx, 1).getDay();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const todayStr = todayKey();

  for(let i = 0; i < firstDay; i++){
    const blank = document.createElement('div');
    blank.className = 'day-cell blank';
    days.appendChild(blank);
  }

  for(let d = 1; d <= daysInMonth; d++){
    const cell = document.createElement('div');
    cell.className = 'day-cell';
    cell.textContent = d;

    const key = year + '-' + String(monthIdx+1).padStart(2,'0') + '-' + String(d).padStart(2,'0');
    const dayData = getDayData(key);
    const pct = dayData ? dayData.pct : undefined;

    if(pct !== undefined){
      cell.classList.add('has-data');
      if(pct < 50) cell.classList.add('cell-red');
      else if(pct < 90) cell.classList.add('cell-yellow');
      else cell.classList.add('cell-green');
      cell.addEventListener('click', () => openDayDetail(key));
      cell.style.cursor = 'pointer';
    }
    if(key === todayStr) cell.classList.add('is-today');

    days.appendChild(cell);
  }

  block.appendChild(days);
  return block;
}

/* ============================================================
   REWARDS PAGE
   ============================================================ */
function renderRewards(){
  document.getElementById('streakCount').textContent = state.currentStreak || 0;
  renderStreakStrip();
  renderWeeklyStreaks();
  renderBadges();
  renderWeeklyBadges();
}

function renderStreakStrip(){
  const strip = document.getElementById('streakStrip');
  strip.innerHTML = '';

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  for(let d = 1; d <= daysInMonth; d++){
    const key = year + '-' + String(month+1).padStart(2,'0') + '-' + String(d).padStart(2,'0');
    const dayData = getDayData(key);
    const pct = dayData ? dayData.pct : undefined;
    const cell = document.createElement('div');
    cell.className = 'streak-day';

    const glyph = document.createElement('span');
    glyph.className = 'glyph';
    if(pct !== undefined){
      glyph.textContent = pct >= 75 ? '🔥' : '🧊';
      if(pct >= 75) cell.classList.add('linked');
    }else{
      glyph.textContent = '·';
    }

    const num = document.createElement('span');
    num.textContent = d;

    cell.appendChild(glyph);
    cell.appendChild(num);
    strip.appendChild(cell);
  }
}

function renderBadges(){
  const grid = document.getElementById('badgeGrid');
  grid.innerHTML = '';
  BADGES.forEach(b => {
    const unlocked = b.test(state);
    const el = document.createElement('div');
    el.className = 'badge' + (unlocked ? ' unlocked' : '');
    el.innerHTML = '<div class="badge-icon">' + b.icon + '</div><div class="badge-name">' + b.name + '</div>';
    grid.appendChild(el);
  });
}

/* ============================================================
   WEEKLY REWARDS
   ============================================================ */
function weekTierFor(avgPct){
  for(const t of WEEK_TIERS){
    if(avgPct >= t.min) return t;
  }
  return WEEK_TIERS[WEEK_TIERS.length - 1];
}

/* Build all Monday-Sunday weeks from the user's first recorded day through today */
function computeWeeks(){
  const allKeys = Object.keys(state.history).concat([todayKey()]);
  if(!allKeys.length) return [];

  const earliest = allKeys.reduce((min,k) => k < min ? k : min, allKeys[0]);
  const earliestDate = parseKey(earliest);
  const { monday: firstMonday } = weekBoundsFor(earliestDate);

  const weeks = [];
  let cursor = new Date(firstMonday);
  const todayDate = new Date();
  todayDate.setHours(0,0,0,0);

  while(cursor <= todayDate){
    const { monday, sunday } = weekBoundsFor(cursor);
    const weekKey = todayKey(monday);

    let sumPct = 0, daysWithData = 0;
    let d = new Date(monday);
    let weekComplete = true;
    for(let i=0; i<7; i++){
      const key = todayKey(d);
      const dayData = getDayData(key);
      if(dayData){
        sumPct += dayData.pct;
        daysWithData++;
      }
      if(d > todayDate) weekComplete = false; // week extends into the future
      d.setDate(d.getDate()+1);
    }

    weeks.push({
      key: weekKey,
      monday: new Date(monday),
      sunday: new Date(sunday),
      avgPct: daysWithData ? Math.round(sumPct / daysWithData) : 0,
      daysWithData: daysWithData,
      isComplete: weekComplete && sunday <= todayDate
    });

    cursor.setDate(cursor.getDate() + 7);
  }
  return weeks.reverse(); // most recent first
}

function renderWeeklyStreaks(){
  const wrap = document.getElementById('weeklyStreakWrap');
  wrap.innerHTML = '';

  const totalTrackedDays = Object.keys(state.history).length + 1; // +1 for today live
  if((state.bestStreak || 0) < 7 && totalTrackedDays < 7){
    wrap.innerHTML = '<p class="locked-msg">🔒 It will unlock after 7-day streaks</p>';
    return;
  }

  const weeks = computeWeeks().filter(w => w.daysWithData > 0);
  if(!weeks.length){
    wrap.innerHTML = '<p class="locked-msg">🔒 It will unlock after 7-day streaks</p>';
    return;
  }

  weeks.forEach(w => {
    const tier = weekTierFor(w.avgPct);
    const block = document.createElement('button');
    block.className = 'week-block ' + (w.avgPct < 50 ? 'week-red' : w.avgPct < 90 ? 'week-yellow' : 'week-green');
    block.innerHTML =
      '<span class="week-tier-icon">' + tier.icon + '</span>' +
      '<span class="week-range">' + fmtShort(w.monday) + ' – ' + fmtShort(w.sunday) + '</span>' +
      '<span class="week-pct">' + w.avgPct + '%</span>' +
      '<span class="week-tier-name">' + tier.name + '</span>';
    block.addEventListener('click', () => openWeekDetail(w.key));
    wrap.appendChild(block);
  });
}

function renderWeeklyBadges(){
  const grid = document.getElementById('weeklyBadgeGrid');
  grid.innerHTML = '';
  const weeks = computeWeeks().filter(w => w.daysWithData > 0 && w.isComplete);
  if(!weeks.length){
    grid.innerHTML = '<p class="locked-msg">🔒 Complete a full week to earn weekly badges</p>';
    return;
  }
  weeks.forEach(w => {
    const tier = weekTierFor(w.avgPct);
    const el = document.createElement('div');
    el.className = 'badge unlocked';
    el.innerHTML =
      '<div class="badge-icon">' + tier.icon + '</div>' +
      '<div class="badge-name">' + tier.name + '</div>' +
      '<div class="badge-sub">' + fmtShort(w.monday) + ' – ' + fmtShort(w.sunday) + '</div>';
    grid.appendChild(el);
  });
}

/* ---------------- Week detail page ---------------- */
function openWeekDetail(weekKey){
  pendingWeekKey = weekKey;
  const weeks = computeWeeks();
  const w = weeks.find(w => w.key === weekKey);
  if(!w) return;

  let totalSub = 0, doneSub = 0;
  let d = new Date(w.monday);
  for(let i=0;i<7;i++){
    const dd = getDayData(todayKey(d));
    if(dd){ totalSub += dd.totalSub; doneSub += dd.doneSub; }
    d.setDate(d.getDate()+1);
  }
  const tier = weekTierFor(w.avgPct);

  document.getElementById('weekDetailRange').textContent = fmtShort(w.monday) + ' – ' + fmtShort(w.sunday);
  document.getElementById('weekDetailTier').textContent = tier.icon + ' ' + tier.name;
  document.getElementById('weekDetailPct').textContent = w.avgPct + '%';
  document.getElementById('weekDetailTotal').textContent = totalSub;
  document.getElementById('weekDetailDone').textContent = doneSub;
  document.getElementById('weekDetailUndone').textContent = Math.max(totalSub - doneSub, 0);

  showScreen('weekDetailPage');
}

/* ---------------- Day detail page (from calendar) ---------------- */
function openDayDetail(dayKey){
  const dd = getDayData(dayKey);
  if(!dd) return;

  const dateObj = parseKey(dayKey);
  document.getElementById('dayDetailDate').textContent = dateObj.toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric', year:'numeric' });
  document.getElementById('dayDetailPct').textContent = dd.pct + '%';
  document.getElementById('dayDetailPct').className = 'day-detail-pct ' + (dd.pct < 50 ? 'pct-red' : dd.pct < 90 ? 'pct-yellow' : 'pct-green');

  const moodEl = document.getElementById('dayDetailMood');
  if(dd.mood){
    const mood = MOOD_OPTIONS.find(m => m.id === dd.mood);
    moodEl.textContent = mood ? (mood.emoji + ' ' + mood.label) : '';
    moodEl.style.display = mood ? 'inline-flex' : 'none';
  }else{
    moodEl.style.display = 'none';
  }

  const list = document.getElementById('dayDetailList');
  list.innerHTML = '';
  if(!dd.habits.length){
    list.innerHTML = '<p class="empty-sub">No routines were recorded this day.</p>';
  }else{
    dd.habits.forEach(h => {
      const hPct = h.subs.length ? Math.round((h.subs.filter(s=>s.done).length / h.subs.length) * 100) : 0;
      const card = document.createElement('div');
      card.className = 'habit-card';
      const top = document.createElement('div');
      top.className = 'habit-card-top';
      top.innerHTML =
        '<span class="habit-title">' + escapeHtml(h.title) + '</span>' +
        '<span class="habit-pct ' + cardColorClass(hPct) + '">' + hPct + '%</span>';
      card.appendChild(top);

      const subList = document.createElement('div');
      subList.className = 'sub-list';
      h.subs.forEach(s => {
        const row = document.createElement('div');
        row.className = 'sub-item';
        row.innerHTML =
          '<span class="sub-check' + (s.done ? ' checked' : '') + '">' + (s.done ? '✓' : '') + '</span>' +
          '<span class="sub-label' + (s.done ? ' checked' : '') + '">' + escapeHtml(s.title) + '</span>';
        subList.appendChild(row);
      });
      if(h.subs.length) card.appendChild(subList);
      list.appendChild(card);
    });
  }

  showScreen('dayDetailPage');
}

function escapeHtml(str){
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/* ============================================================
   THEME
   ============================================================ */
function applyTheme(theme, persist){
  document.body.classList.remove('theme-rose', 'theme-dark');
  document.body.classList.add('theme-' + theme);
  document.querySelectorAll('.theme-option').forEach(opt => {
    opt.classList.toggle('active', opt.dataset.theme === theme);
  });
  if(persist){
    state.theme = theme;
    saveState();
  }
  // re-render visuals that depend on CSS vars pulled into JS (ring color etc.)
  if(document.getElementById('mainApp').classList.contains('active')){
    recalcOverall(false);
    renderHabits();
  }
}

/* ============================================================
   SHEET CONTROLS (theme / add habit / add sub)
   ============================================================ */
function openSheet(sheetId, backdropId){
  document.getElementById(backdropId).classList.add('show');
  document.getElementById(sheetId).classList.add('show');
}
function closeSheet(sheetId, backdropId){
  document.getElementById(backdropId).classList.remove('show');
  document.getElementById(sheetId).classList.remove('show');
}

function openSubSheet(habitId){
  pendingHabitIdForSub = habitId;
  document.getElementById('subTitleInput').value = '';
  openSheet('subSheet', 'subBackdrop');
  setTimeout(() => document.getElementById('subTitleInput').focus(), 300);
}

/* ============================================================
   WIRE UP EVENTS
   ============================================================ */
function initEvents(){
  // Profile mark -> mood sheet
  document.getElementById('profileMark').addEventListener('click', () => {
    document.querySelectorAll('.mood-option').forEach(opt => {
      opt.classList.toggle('active', opt.dataset.mood === state.todayMood);
    });
    openSheet('moodSheet', 'moodBackdrop');
  });
  document.getElementById('moodBackdrop').addEventListener('click', (e) => {
    if(e.target.id === 'moodBackdrop') closeSheet('moodSheet', 'moodBackdrop');
  });
  document.querySelectorAll('.mood-option').forEach(opt => {
    opt.addEventListener('click', () => {
      setTodayMood(opt.dataset.mood);
      closeSheet('moodSheet', 'moodBackdrop');
    });
  });

  // Day detail back
  document.getElementById('dayDetailBackBtn').addEventListener('click', () => showScreen('calendarPage'));

  // Week detail back
  document.getElementById('weekDetailBackBtn').addEventListener('click', () => showScreen('rewardsPage'));

  // Calendar nav
  document.getElementById('calendarBtn').addEventListener('click', () => {
    activeCalYear = 2026;
    document.querySelectorAll('.year-chip').forEach(c => c.classList.toggle('active', c.dataset.year === '2026'));
    renderCalendar();
    showScreen('calendarPage');
  });
  document.getElementById('calBackBtn').addEventListener('click', () => showScreen('mainApp'));
  document.querySelectorAll('.year-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.year-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      activeCalYear = parseInt(chip.dataset.year, 10);
      renderCalendar();
    });
  });

  // Rewards nav
  document.getElementById('rewardBtn').addEventListener('click', () => {
    renderRewards();
    showScreen('rewardsPage');
  });
  document.getElementById('rewardBackBtn').addEventListener('click', () => showScreen('mainApp'));
  document.getElementById('streakPill').addEventListener('click', () => {
    renderRewards();
    showScreen('rewardsPage');
  });

  // Theme sheet
  document.getElementById('themeBtn').addEventListener('click', () => openSheet('themeSheet', 'themeBackdrop'));
  document.getElementById('themeBackdrop').addEventListener('click', (e) => {
    if(e.target.id === 'themeBackdrop') closeSheet('themeSheet', 'themeBackdrop');
  });
  document.querySelectorAll('.theme-option').forEach(opt => {
    opt.addEventListener('click', () => {
      applyTheme(opt.dataset.theme, true);
      closeSheet('themeSheet', 'themeBackdrop');
    });
  });

  // Add habit sheet
  document.getElementById('addHabitBtn').addEventListener('click', () => {
    document.getElementById('habitTitleInput').value = '';
    openSheet('habitSheet', 'habitBackdrop');
    setTimeout(() => document.getElementById('habitTitleInput').focus(), 300);
  });
  document.getElementById('habitBackdrop').addEventListener('click', (e) => {
    if(e.target.id === 'habitBackdrop') closeSheet('habitSheet', 'habitBackdrop');
  });
  document.getElementById('habitCancelBtn').addEventListener('click', () => closeSheet('habitSheet', 'habitBackdrop'));
  document.getElementById('habitSaveBtn').addEventListener('click', () => {
    const val = document.getElementById('habitTitleInput').value.trim();
    if(!val){ shake(document.getElementById('habitTitleInput')); return; }
    addHabit(val);
    closeSheet('habitSheet', 'habitBackdrop');
  });
  document.getElementById('habitTitleInput').addEventListener('keydown', e => {
    if(e.key === 'Enter') document.getElementById('habitSaveBtn').click();
  });

  // Add sub sheet
  document.getElementById('subBackdrop').addEventListener('click', (e) => {
    if(e.target.id === 'subBackdrop') closeSheet('subSheet', 'subBackdrop');
  });
  document.getElementById('subCancelBtn').addEventListener('click', () => closeSheet('subSheet', 'subBackdrop'));
  document.getElementById('subSaveBtn').addEventListener('click', () => {
    const val = document.getElementById('subTitleInput').value.trim();
    if(!val){ shake(document.getElementById('subTitleInput')); return; }
    addSub(pendingHabitIdForSub, val);
    closeSheet('subSheet', 'subBackdrop');
  });
  document.getElementById('subTitleInput').addEventListener('keydown', e => {
    if(e.key === 'Enter') document.getElementById('subSaveBtn').click();
  });
}

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  initOnboarding();
  initEvents();
  initSplash();
});

if('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Service worker registration is optional — app still works without it
    });
  });
}
