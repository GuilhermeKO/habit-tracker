import { VAPID_PUBLIC_KEY } from './config.js';

const STORAGE_KEY = 'habit-tracker:v1';
const COLORS = ['#7c5cff', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16', '#f97316'];
const MILESTONES = [
  { days: 7, text: 'One week clean. The hardest days are behind you.' },
  { days: 30, text: 'A whole month. This is becoming who you are.' },
  { days: 90, text: 'Three months. That is real, lasting change.' },
  { days: 365, text: 'One full year. Take a moment to be proud of this.' },
];
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const WEEKDAYS =['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const HEATMAP_WEEKS = 18;
const TREND_WEEKS = 12;
const TITLES = { today: 'Check-in', calendar: 'Calendar', stats: 'Insights', settings: 'Settings', habits: 'Habits', report: 'Report' };

const fullFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const monthShortFormat = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const REPORT_MONTHS = 12;
const longFormat = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const shortFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });

const icons = {
  chevronLeft: '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5V16.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="m4 4 16 16"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
};

const state = {
  data: load(),
  view: new URLSearchParams(location.search).get('view') ?? 'today',
  today: todayKey(),
  date: todayKey(),
  month: todayKey().slice(0, 7),
  focusHabit: 'all',
  editingId: null,
  subscription: null,
};
if (!TITLES[state.view]) state.view = 'today';

const viewEl = document.getElementById('view');
const titleEl = document.getElementById('title');
const dialog = document.getElementById('habit-dialog');
const form = document.getElementById('habit-form');
const toastEl = document.getElementById('toast');
const importInput = document.getElementById('import-input');
const noteDialog = document.getElementById('note-dialog');
const noteForm = document.getElementById('note-form');
const milestoneDialog = document.getElementById('milestone-dialog');

function uid() {
  return crypto.randomUUID().slice(0, 8);
}

function defaultData() {
  return { version: 1, habits: [], entries: {}, notes: {} };
}

function normalize(data) {
  return {
    version: 1,
    habits: Array.isArray(data?.habits) ? data.habits : [],
    entries: data?.entries && typeof data.entries === 'object' ? data.entries : {},
    notes: data?.notes && typeof data.notes === 'object' ? data.notes : {},
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch {}
  return defaultData();
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
  updateBadge();
}

function toKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function todayKey() {
  return toKey(new Date());
}

function addDays(key, n) {
  const date = fromKey(key);
  date.setDate(date.getDate() + n);
  return toKey(date);
}

function diffDays(from, to) {
  return Math.round((fromKey(to) - fromKey(from)) / 86400000);
}

function weekdayIndex(key) {
  return (fromKey(key).getDay() + 6) % 7;
}

function mondayOf(key) {
  return addDays(key, -weekdayIndex(key));
}

function dayLabel(key) {
  const diff = diffDays(key, todayKey());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return `${diff} days ago`;
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Hidden habits show a lock instead of their emoji and a blurred name, so they aren't readable at a glance.
function habitEmoji(habit) {
  return habit.hidden ? '🔒' : escapeHtml(habit.emoji);
}

function habitName(habit) {
  return `<span class="habit-name${habit.hidden ? ' masked' : ''}">${escapeHtml(habit.name)}</span>`;
}

function getValue(habitId, key) {
  return state.data.entries[key]?.[habitId];
}

function setValue(habitId, key, value) {
  const day = state.data.entries[key] ?? {};
  if (value === undefined) delete day[habitId];
  else day[habitId] = value;
  if (Object.keys(day).length) state.data.entries[key] = day;
  else delete state.data.entries[key];
  save();
}

function getNote(habitId, key) {
  return state.data.notes[key]?.[habitId] ?? '';
}

function setNote(habitId, key, text) {
  const day = state.data.notes[key] ?? {};
  if (text) day[habitId] = text;
  else delete day[habitId];
  if (Object.keys(day).length) state.data.notes[key] = day;
  else delete state.data.notes[key];
  save();
}

function recentNotes(habit, limit) {
  return Object.keys(state.data.notes)
    .filter((key) => state.data.notes[key][habit.id])
    .sort()
    .reverse()
    .slice(0, limit)
    .map((key) => ({ key, text: state.data.notes[key][habit.id], value: getValue(habit.id, key) }));
}

function habitStart(habit) {
  let start = habit.createdAt ?? todayKey();
  for (const key of Object.keys(state.data.entries)) {
    if (key < start && state.data.entries[key][habit.id] !== undefined) start = key;
  }
  return start;
}

function computeStats(habit) {
  const today = todayKey();
  const start = habitStart(habit);
  const isGood = habit.type === 'do' ? (v) => v === true : (v) => v !== true;
  const days = [];
  for (let key = start; key <= today; key = addDays(key, 1)) days.push({ key, value: getValue(habit.id, key) });

  const counted = days.at(-1)?.value === undefined ? days.slice(0, -1) : days;
  let run = 0;
  let best = 0;
  let goalsReached = 0;
  for (const day of counted) {
    run = isGood(day.value) ? run + 1 : 0;
    best = Math.max(best, run);
    if (habit.goal && run === habit.goal) goalsReached++;
  }

  const lastCounted = counted.at(-1)?.key;
  const recent = counted.slice(-30);
  const monday = mondayOf(today);
  return {
    start,
    days,
    current: run,
    streakStart: run && lastCounted ? addDays(lastCounted, 1 - run) : null,
    best,
    goalsReached,
    hits: days.filter((d) => d.value === true).length,
    week: days.filter((d) => d.key >= monday && d.value === true).length,
    last30: days.slice(-30).filter((d) => d.value === true).length,
    rate: recent.length ? Math.round((recent.filter((d) => isGood(d.value)).length / recent.length) * 100) : null,
  };
}

function weeklySeries(habit) {
  const monday = mondayOf(todayKey());
  const values = [];
  const labels = [];
  for (let i = TREND_WEEKS - 1; i >= 0; i--) {
    const weekStart = addDays(monday, -7 * i);
    let count = 0;
    for (let d = 0; d < 7; d++) if (getValue(habit.id, addDays(weekStart, d)) === true) count++;
    values.push(count);
    labels.push(i % 4 === 3 ? shortFormat.format(fromKey(weekStart)) : '');
  }
  return { values, labels };
}

function weekdaySeries(days) {
  const counts = Array(7).fill(0);
  for (const day of days) if (day.value === true) counts[weekdayIndex(day.key)]++;
  return counts;
}

function goalProgress(habit, stats) {
  if (!habit.goal) return null;
  const value = habit.type === 'do' ? stats.week : stats.current;
  const reached = value >= habit.goal;
  const text = habit.type === 'do'
    ? `${Math.min(value, habit.goal)} of ${habit.goal} days this week`
    : `${Math.min(value, habit.goal)} of ${plural(habit.goal, 'day')} in a row`;
  return { pct: Math.min(value / habit.goal, 1), reached, text: reached ? `Goal reached · ${text}` : text };
}

function cellStatus(habit, key, start) {
  const value = getValue(habit.id, key);
  if (key < start || value === undefined) return 'blank';
  if (habit.type === 'do') return value ? 'hit' : 'miss';
  return value ? 'slip' : 'hit';
}

function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  return toKey(new Date(y, m - 1 + n, 1)).slice(0, 7);
}

function render() {
  titleEl.textContent = TITLES[state.view];
  document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.view === state.view));
  const backBtn = document.getElementById('back-btn');
  backBtn.hidden = state.view !== 'habits' && state.view !== 'report';
  backBtn.dataset.view = state.view === 'report' ? 'settings' : 'today';
  document.getElementById('manage-btn').hidden = state.view !== 'today' || !state.data.habits.length;
  const renderers = { today: renderToday, calendar: renderCalendar, stats: renderStats, settings: renderSettings, habits: renderHabits, report: renderReport };
  viewEl.innerHTML = renderers[state.view]();
  if (state.view === 'today') setTimeout(showNextMilestone, 500);
}

// Celebrate an avoid habit's streak the first time it reaches 7, 30, 90 or 365 days.
function pendingMilestone() {
  for (const habit of state.data.habits) {
    if (habit.type !== 'avoid') continue;
    const { current, streakStart } = computeStats(habit);
    const reached = MILESTONES.filter((m) => current >= m.days).at(-1);
    if (!reached) continue;
    const seen = habit.milestone;
    if (seen?.since === streakStart && seen.days >= reached.days) continue;
    return { habit, milestone: reached, since: streakStart };
  }
  return null;
}

function showNextMilestone() {
  if (state.view !== 'today' || document.querySelector('dialog[open]') || drag.active) return;
  const next = pendingMilestone();
  if (!next) return;
  const { habit, milestone, since } = next;
  habit.milestone = { days: milestone.days, since };
  save();
  document.getElementById('milestone-title').textContent = `${milestone.days} days clean`;
  document.getElementById('milestone-text').textContent = habit.hidden ? milestone.text : `${habit.name}. ${milestone.text}`;
  const burst = document.getElementById('burst');
  burst.innerHTML = Array.from({ length: 28 }, (_, i) => {
    const angle = (i / 28) * Math.PI * 2 + Math.random() * 0.3;
    const dist = 110 + Math.random() * 90;
    const color = i % 3 ? habit.color : COLORS[i % COLORS.length];
    return `<i style="--x:${Math.cos(angle) * dist}px;--y:${Math.sin(angle) * dist}px;--r:${Math.random() * 540}deg;--d:${Math.random() * 0.15}s;background:${color}"></i>`;
  }).join('');
  milestoneDialog.showModal();
}

function emptyState() {
  return `
    <div class="empty">
      <div class="empty-emoji">🌱</div>
      <h3>No habits yet</h3>
      <p>Add something you want to do more, or something you want to avoid.</p>
      <button class="btn primary" data-action="new-habit">Add habit</button>
    </div>`;
}

function ring(pct) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return `
    <svg class="ring" viewBox="0 0 56 56">
      <circle cx="28" cy="28" r="${r}" class="ring-track"/>
      <circle cx="28" cy="28" r="${r}" class="ring-fill" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}"/>
    </svg>`;
}

function renderToday() {
  const habits = state.data.habits;
  if (!habits.length) return emptyState();
  const isToday = state.date === todayKey();
  const logged = habits.filter((h) => getValue(h.id, state.date) !== undefined).length;
  const complete = logged === habits.length;
  const caption = complete ? (isToday ? 'Nice. See you tomorrow.' : 'Day complete.') : 'Tap to record how the day went.';
  return `
    <section class="day-nav">
      <button class="icon-btn" data-action="prev-day" aria-label="Previous day">${icons.chevronLeft}</button>
      <label class="day-info day-picker">
        <strong>${dayLabel(state.date)} ${icons.chevronDown}</strong>
        <span>${longFormat.format(fromKey(state.date))}</span>
        <input type="date" class="date-picker" value="${state.date}" max="${todayKey()}" aria-label="Pick a day">
      </label>
      <button class="icon-btn" data-action="next-day" aria-label="Next day" ${isToday ? 'disabled' : ''}>${icons.chevronRight}</button>
    </section>
    <section class="progress-card ${complete ? 'complete' : ''}">
      ${ring(logged / habits.length)}
      <div>
        <strong>${complete ? 'All logged' : `${logged} of ${habits.length} logged`}</strong>
        <span>${caption}</span>
      </div>
    </section>
    <section class="cards">${habits.map(renderHabitCard).join('')}</section>`;
}

function renderHabitCard(habit) {
  const stats = computeStats(habit);
  const value = getValue(habit.id, state.date);
  const options = habit.type === 'do'
    ? [{ value: true, label: 'Done', tone: 'good' }, { value: false, label: 'Skipped', tone: 'neutral' }]
    : [{ value: false, label: 'Stayed clean', tone: 'good' }, { value: true, label: 'Slipped', tone: 'bad' }];
  const metric = habit.type === 'do'
    ? { n: stats.week, label: 'this week' }
    : { n: stats.current, label: stats.current === 1 ? 'day clean' : 'days clean' };
  const sub = habit.type === 'do'
    ? `${stats.last30} in the last 30 days`
    : `Best streak: ${plural(stats.best, 'day')}`;
  const goal = goalProgress(habit, stats);
  return `
    <article class="card habit-card" style="--c:${habit.color}">
      <div class="habit-head" data-action="open-insights" data-id="${habit.id}" role="button" tabindex="0" aria-label="Insights">
        <span class="emoji">${habitEmoji(habit)}</span>
        <div class="habit-meta">
          <div class="name-row">
            <h3>${habitName(habit)}</h3>
            <button class="eye-btn" data-action="toggle-hidden" data-id="${habit.id}" aria-label="${habit.hidden ? 'Show habit' : 'Hide habit'}">${habit.hidden ? icons.eyeOff : icons.eye}</button>
          </div>
          <p>${sub}</p>
        </div>
        <div class="metric"><strong>${metric.n}</strong><span>${metric.label}</span></div>
      </div>
      ${goal ? renderGoal(goal) : ''}
      <div class="choices">
        ${options.map((o) => `
          <button class="choice ${o.tone} ${value === o.value ? 'selected' : ''}" data-action="log" data-id="${habit.id}" data-value="${o.value}">
            ${o.label}
          </button>`).join('')}
      </div>
      ${renderNoteButton(habit, getNote(habit.id, state.date))}
    </article>`;
}

function renderNoteButton(habit, note) {
  if (!note) return `<button class="note-add" data-action="edit-note" data-id="${habit.id}">${icons.note}<span>Add note</span></button>`;
  return `
    <button class="note-row" data-action="edit-note" data-id="${habit.id}">
      ${icons.note}
      <span class="${habit.hidden ? 'masked' : ''}">${escapeHtml(note)}</span>
    </button>`;
}

function renderNotes(habit) {
  const notes = recentNotes(habit, 5);
  if (!notes.length) return '';
  const labels = habit.type === 'do' ? { true: 'Done', false: 'Skipped' } : { true: 'Slipped', false: 'Clean' };
  return `
    <h4>Recent notes</h4>
    <div class="notes">
      ${notes.map((n) => `
        <button class="note-item" data-action="open-day" data-date="${n.key}">
          <span class="note-date">${shortFormat.format(fromKey(n.key))}${n.value === undefined ? '' : ` · ${labels[n.value]}`}</span>
          <span class="${habit.hidden ? 'masked' : ''}">${escapeHtml(n.text)}</span>
        </button>`).join('')}
    </div>`;
}

function renderHeatmap(habit, start) {
  const today = todayKey();
  const first = addDays(mondayOf(today), -7 * (HEATMAP_WEEKS - 1));
  let cells = '';
  for (let i = 0; i < HEATMAP_WEEKS * 7; i++) {
    const key = addDays(first, i);
    if (key > today) {
      cells += '<i class="cell future"></i>';
      continue;
    }
    cells += `<i class="cell ${cellStatus(habit, key, start)}${key === today ? ' today' : ''}"></i>`;
  }
  return `<div class="heatmap" style="--weeks:${HEATMAP_WEEKS}">${cells}</div>`;
}

function renderGoal(goal) {
  return `
    <div class="goal ${goal.reached ? 'reached' : ''}">
      <div class="goal-track"><div class="goal-fill" style="width:${goal.pct * 100}%"></div></div>
      <span>${goal.text}</span>
    </div>`;
}

function renderBars(values, labels, tone, highlightLast = false, goal = null) {
  const max = Math.max(1, goal ?? 0, ...values);
  const goalLine = goal ? `<div class="goal-line" style="bottom:${(goal / max) * 100}%"></div>` : '';
  return `
    <div class="bars ${tone}">
      ${values.map((v, i) => `
        <div class="bar ${highlightLast && i === values.length - 1 ? 'current' : ''} ${goal && v >= goal ? 'on-goal' : ''}">
          <span class="bar-value">${v || ''}</span>
          <div class="bar-track">${goalLine}<div class="bar-fill" style="height:${(v / max) * 100}%"></div></div>
          <span class="bar-label">${labels[i]}</span>
        </div>`).join('')}
    </div>`;
}

function renderCalendar() {
  const habits = state.data.habits;
  if (!habits.length) return emptyState();
  const selected = habits.find((h) => h.id === state.focusHabit);
  const shown = selected ? [selected] : habits;
  const starts = new Map(shown.map((h) => [h.id, habitStart(h)]));
  const today = todayKey();
  const [y, m] = state.month.split('-').map(Number);
  const first = toKey(new Date(y, m - 1, 1));
  const daysInMonth = new Date(y, m, 0).getDate();
  const isCurrentMonth = state.month === today.slice(0, 7);

  let cells = '<span class="cal-pad"></span>'.repeat(weekdayIndex(first));
  for (let d = 1; d <= daysInMonth; d++) {
    const key = addDays(first, d - 1);
    const future = key > today;
    const classes = ['cal-day', future ? 'future' : '', key === today ? 'today' : ''];
    let inner = `<span class="cal-num">${d}</span>`;
    if (selected && !future) {
      classes.push('single', cellStatus(selected, key, starts.get(selected.id)));
    } else if (!future) {
      inner += `<span class="cal-dots">${shown.map((h) => `<i class="cal-dot ${cellStatus(h, key, starts.get(h.id))}" style="--c:${h.color}"></i>`).join('')}</span>`;
    }
    cells += `<button class="${classes.join(' ')}" data-action="open-day" data-date="${key}" ${future ? 'disabled' : ''} style="--c:${selected?.color ?? 'var(--accent)'}">${inner}</button>`;
  }

  const monthEnd = addDays(first, daysInMonth - 1);
  const summary = shown.map((h) => {
    let hits = 0;
    let misses = 0;
    for (let key = first; key <= monthEnd && key <= today; key = addDays(key, 1)) {
      const value = getValue(h.id, key);
      if (value === true) hits++;
      else if (value === false) misses++;
    }
    const text = h.type === 'do'
      ? `${plural(hits, 'day')} done`
      : `${plural(misses, 'clean day')} · ${plural(hits, 'slip')}`;
    return `
      <div class="list-row static" style="--c:${h.color}">
        <span class="emoji">${habitEmoji(h)}</span>
        <span class="grow">${habitName(h)}</span>
        <span class="muted">${text}</span>
      </div>`;
  }).join('');

  return `
    ${renderHabitChips(selected)}
    <section class="card calendar">
      <div class="day-nav">
        <button class="icon-btn" data-action="prev-month" aria-label="Previous month">${icons.chevronLeft}</button>
        <div class="day-info"><strong>${monthFormat.format(fromKey(first))}</strong></div>
        <button class="icon-btn" data-action="next-month" aria-label="Next month" ${isCurrentMonth ? 'disabled' : ''}>${icons.chevronRight}</button>
      </div>
      <div class="cal-grid">
        ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span class="cal-head">${d}</span>`).join('')}
        ${cells}
      </div>
      <p class="footnote">Tap a day to edit it.</p>
    </section>
    <section class="group">
      <h2>This month</h2>
      <div class="panel list">${summary}</div>
    </section>`;
}

function renderHabitChips(selected) {
  return `
    <div class="chips">
      <button class="chip ${selected ? '' : 'active'}" data-action="focus-habit" data-id="all">All</button>
      ${state.data.habits.map((h) => `<button class="chip ${selected?.id === h.id ? 'active' : ''}" data-action="focus-habit" data-id="${h.id}" style="--c:${h.color}">${habitEmoji(h)} ${habitName(h)}</button>`).join('')}
    </div>`;
}

function renderStats() {
  const habits = state.data.habits;
  if (!habits.length) return emptyState();
  const selected = habits.find((h) => h.id === state.focusHabit);
  return `
    ${renderHabitChips(selected)}
    <section class="cards">${(selected ? [selected] : habits).map(renderStatCard).join('')}</section>`;
}

function renderHabits() {
  const habits = state.data.habits;
  return `
    <section class="group">
      <div class="panel list">
        ${habits.map((h) => `
          <button class="list-row" data-action="edit-habit" data-id="${h.id}" style="--c:${h.color}">
            <span class="dot"></span>
            <span class="emoji">${habitEmoji(h)}</span>
            <span class="grow">${habitName(h)}</span>
            <span class="muted">${h.type === 'do' ? 'Do' : 'Avoid'}</span>
            ${icons.chevronRight}
          </button>`).join('')}
        <button class="list-row accent" data-action="new-habit">${icons.plus}<span class="grow">Add habit</span></button>
      </div>
      <p class="footnote">Tap a habit to edit or delete it. To change the order, hold a habit on Check-in and drag it.</p>
    </section>`;
}

function renderStatCard(habit) {
  const s = computeStats(habit);
  const isDo = habit.type === 'do';
  const kpis = isDo
    ? [[s.week, 'This week'], [s.last30, 'Last 30 days'], [s.hits, 'Total'], [s.best, 'Best streak']]
    : [[s.current, 'Current streak'], [s.best, 'Best streak'], [s.last30, 'Slips, 30 days'], [s.rate === null ? '–' : `${s.rate}%`, 'Clean, 30 days']];
  const weekly = weeklySeries(habit);
  const tone = isDo ? 'good' : 'bad';
  const goal = goalProgress(habit, s);
  if (habit.goal) {
    kpis.push(isDo
      ? [`${weekly.values.filter((v) => v >= habit.goal).length}/${TREND_WEEKS}`, 'Weeks on goal']
      : [s.goalsReached, `Times the ${habit.goal}-day goal was reached`]);
  }
  const next = isDo ? null : MILESTONES.find((m) => m.days > s.current);
  if (next) kpis.push([next.days - s.current, `Days to the ${next.days}-day milestone`]);
  return `
    <article class="card stat-card" style="--c:${habit.color}">
      <header class="stat-head">
        <span class="emoji">${habitEmoji(habit)}</span>
        <h3>${habitName(habit)}</h3>
        <span class="badge">${isDo ? 'Do' : 'Avoid'}</span>
      </header>
      ${goal ? renderGoal(goal) : ''}
      <div class="kpis">
        ${kpis.map(([n, label]) => `<div class="kpi"><strong>${n}</strong><span>${label}</span></div>`).join('')}
      </div>
      <h4>Last ${HEATMAP_WEEKS} weeks</h4>
      ${renderHeatmap(habit, s.start)}
      <div class="legend">
        <span><i class="cell hit"></i>${isDo ? 'Done' : 'Clean'}</span>
        <span><i class="cell ${isDo ? 'miss' : 'slip'}"></i>${isDo ? 'Skipped' : 'Slipped'}</span>
        <span><i class="cell blank"></i>Not logged</span>
      </div>
      <h4>${isDo ? 'Per week' : 'Slips per week'}</h4>
      ${renderBars(weekly.values, weekly.labels, tone, true, isDo ? habit.goal : null)}
      <h4>${isDo ? 'By weekday' : 'Slips by weekday'}</h4>
      ${renderBars(weekdaySeries(s.days), WEEKDAYS, tone)}
      ${renderNotes(habit)}
    </article>`;
}

function renderSettings() {
  return `
    ${renderNotifications()}
    <section class="group">
      <h2>Data</h2>
      <div class="panel list">
        <button class="list-row" data-action="nav" data-view="report"><span class="grow">Report (PDF)</span>${icons.chevronRight}</button>
        <button class="list-row" data-action="export-csv"><span class="grow">Export CSV</span>${icons.chevronRight}</button>
        <button class="list-row" data-action="export-json"><span class="grow">Back up (JSON)</span>${icons.chevronRight}</button>
        <button class="list-row" data-action="import-json"><span class="grow">Restore from backup</span>${icons.chevronRight}</button>
      </div>
      <p class="footnote">Your data lives only on this device. Back it up from time to time.</p>
    </section>`;
}

// A printable report: a summary of every habit, then one page per habit. Saved as a PDF through the system print sheet.
function renderReport() {
  const habits = state.data.habits;
  if (!habits.length) return emptyState();
  const today = todayKey();
  const showHidden = state.reportShowHidden;
  const anyHidden = habits.some((h) => h.hidden);
  const items = habits.map((habit) => ({ habit, s: computeStats(habit), masked: habit.hidden && !showHidden }));
  const since = items.map((i) => i.s.start).sort()[0];

  return `
    <div class="report-toolbar no-print">
      <button class="btn primary" data-action="print-report">Save as PDF</button>
      ${anyHidden ? `<label class="check"><input type="checkbox" data-action="report-hidden" ${showHidden ? 'checked' : ''}><span>Show names of hidden habits</span></label>` : ''}
      <p class="footnote">On the print screen, tap Share to save the PDF to Files or send it.</p>
    </div>
    <article class="paper">
      <header class="paper-head">
        <h1>Habits report</h1>
        <p>${fullFormat.format(fromKey(today))} · since ${fullFormat.format(fromKey(since))} · ${plural(habits.length, 'habit')}</p>
      </header>
      <section>
        <h2>Summary</h2>
        <table class="r-table">
          <thead><tr><th>Habit</th><th>Since</th><th>Current streak</th><th>Best streak</th><th>Last 30 days</th><th>All time</th></tr></thead>
          <tbody>
            ${items.map(({ habit, s, masked }) => `
              <tr style="--c:${habit.color}">
                <td><span class="r-dot"></span>${reportLabel(habit, masked)} <span class="r-type">${habit.type === 'do' ? 'Do' : 'Avoid'}</span></td>
                <td>${shortFormat.format(fromKey(s.start))}</td>
                <td>${plural(s.current, 'day')}</td>
                <td>${plural(s.best, 'day')}</td>
                <td>${s.rate === null ? '–' : `${s.rate}%`}</td>
                <td>${allTimeRate(habit, s)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
        <p class="r-note">Percentages are the share of days done (Do habits) or clean (Avoid habits). Today only counts once it is logged.</p>
      </section>
      ${items.map(renderReportHabit).join('')}
    </article>`;
}

function reportLabel(habit, masked) {
  return masked ? '🔒 Hidden habit' : `${escapeHtml(habit.emoji)} ${escapeHtml(habit.name)}`;
}

function allTimeRate(habit, s) {
  const counted = s.days.at(-1)?.value === undefined ? s.days.slice(0, -1) : s.days;
  if (!counted.length) return '–';
  const good = counted.filter((d) => (habit.type === 'do' ? d.value === true : d.value !== true)).length;
  return `${Math.round((good / counted.length) * 100)}%`;
}

function renderReportHabit({ habit, s, masked }) {
  const isDo = habit.type === 'do';
  const tracked = s.days.length;
  const slips = s.days.filter((d) => d.value === true).length;
  const kpis = isDo
    ? [
      [plural(s.hits, 'day'), 'Done in total'],
      [(s.hits / Math.max(tracked / 7, 1)).toFixed(1), 'Per week on average'],
      [plural(s.current, 'day'), 'Current streak'],
      [plural(s.best, 'day'), 'Best streak'],
      [s.rate === null ? '–' : `${s.rate}%`, 'Done, last 30 days'],
      [allTimeRate(habit, s), 'Done, all time'],
    ]
    : [
      [plural(s.current, 'day'), 'Current streak'],
      [plural(s.best, 'day'), 'Best streak'],
      [plural(slips, 'slip'), 'Slips in total'],
      [s.rate === null ? '–' : `${s.rate}%`, 'Clean, last 30 days'],
      [allTimeRate(habit, s), 'Clean, all time'],
      [plural(tracked, 'day'), 'Tracked'],
    ];
  if (habit.goal) {
    kpis.push(isDo
      ? [`${habit.goal} days a week`, 'Goal']
      : [`${habit.goal} days in a row`, `Goal · reached ${s.goalsReached}×`]);
  }
  const weekdays = weekdaySeries(s.days);
  const maxWeekday = Math.max(...weekdays, 1);
  const notes = masked ? [] : recentNotes(habit, Infinity);
  const labels = isDo ? { true: 'Done', false: 'Skipped' } : { true: 'Slipped', false: 'Clean' };
  return `
    <section class="r-habit" style="--c:${habit.color}">
      <header class="r-habit-head">
        <h2>${reportLabel(habit, masked)}</h2>
        <span class="r-type">${isDo ? 'Do' : 'Avoid'}</span>
      </header>
      <p class="r-sub">Tracking since ${fullFormat.format(fromKey(s.start))} · ${plural(tracked, 'day')}</p>
      <div class="r-kpis">
        ${kpis.map(([n, label]) => `<div><strong>${n}</strong><span>${label}</span></div>`).join('')}
      </div>
      <h3>Month by month</h3>
      <div class="r-months">${reportMonths(habit, s.start)}</div>
      <div class="r-legend">
        <span><i class="r-cell hit"></i>${isDo ? 'Done' : 'Clean'}</span>
        <span><i class="r-cell ${isDo ? 'miss' : 'slip'}"></i>${isDo ? 'Skipped' : 'Slipped'}</span>
        <span><i class="r-cell blank"></i>Not logged${isDo ? '' : ' (counts as clean)'}</span>
      </div>
      <h3>${isDo ? 'Done by weekday' : 'Slips by weekday'}</h3>
      <div class="r-weekdays">
        ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => `
          <div class="r-wd"><span>${d}</span><i style="width:${(weekdays[i] / maxWeekday) * 100}%"></i><b>${weekdays[i]}</b></div>`).join('')}
      </div>
      ${notes.length ? `
        <h3>Notes</h3>
        <ul class="r-notes">
          ${notes.map((n) => `<li><span>${fullFormat.format(fromKey(n.key))}${n.value === undefined ? '' : ` · ${labels[n.value]}`}</span>${escapeHtml(n.text)}</li>`).join('')}
        </ul>` : ''}
    </section>`;
}

function reportMonths(habit, start) {
  const today = todayKey();
  let month = start.slice(0, 7);
  const last = today.slice(0, 7);
  const months = [];
  while (month <= last) {
    months.push(month);
    month = shiftMonth(month, 1);
  }
  return months.slice(-REPORT_MONTHS).map((m) => {
    const first = `${m}-01`;
    const [y, mm] = m.split('-').map(Number);
    const count = new Date(y, mm, 0).getDate();
    let cells = '<i class="r-cell out"></i>'.repeat(weekdayIndex(first));
    for (let d = 0; d < count; d++) {
      const key = addDays(first, d);
      cells += key < start || key > today ? '<i class="r-cell out"></i>' : `<i class="r-cell ${cellStatus(habit, key, start)}"></i>`;
    }
    return `<div class="r-month"><span>${monthShortFormat.format(fromKey(first))}</span><div class="r-grid">${cells}</div></div>`;
  }).join('');
}

function renderNotifications() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let body;
  if (!supported) {
    body = standalone
      ? '<p class="muted">Push notifications are not supported on this device.</p>'
      : '<p class="muted">In Safari, tap Share → Add to Home Screen, then open the app from its icon to turn on reminders.</p>';
  } else if (state.subscription) {
    body = `
      <p class="muted">Reminders are on.</p>
      <div class="row">
        <button class="btn" data-action="test-notification">Send test</button>
        <button class="btn ghost" data-action="copy-subscription">Copy subscription</button>
      </div>
      <p class="hint">Only needed to set the <code>PUSH_SUBSCRIPTION</code> secret on GitHub again.</p>`;
  } else {
    body = `
      <p class="muted">Get a daily nudge to check in.</p>
      <button class="btn primary" data-action="enable-notifications">Turn on reminders</button>`;
  }
  return `<section class="group"><h2>Reminder</h2><div class="panel padded">${body}</div></section>`;
}

function renderSwatches(selected) {
  const isCustom = !COLORS.includes(selected) && HEX_COLOR.test(selected);
  const custom = isCustom ? selected : '#ffffff';
  document.getElementById('swatches').innerHTML = COLORS.map((color) => `
    <label class="swatch" style="--c:${color}">
      <input type="radio" name="color" value="${color}" ${color === selected ? 'checked' : ''}>
      <span></span>
    </label>`).join('') + `
    <label class="swatch custom ${isCustom ? 'set' : ''}" style="--c:${custom}" title="Custom color">
      <input type="radio" name="color" value="${custom}" ${isCustom ? 'checked' : ''}>
      <span></span>
      <input type="color" class="color-picker" value="${custom}" aria-label="Custom color">
    </label>`;
}

function openHabitDialog(id) {
  const habit = state.data.habits.find((h) => h.id === id);
  state.editingId = habit?.id ?? null;
  document.getElementById('dialog-title').textContent = habit ? 'Edit habit' : 'New habit';
  form.elements.namedItem('habitName').value = habit?.name ?? '';
  form.elements.namedItem('emoji').value = habit?.emoji ?? '';
  form.elements.namedItem('type').value = habit?.type ?? 'do';
  form.elements.namedItem('goal').value = habit?.goal ?? '';
  const startInput = form.elements.namedItem('startDate');
  startInput.max = todayKey();
  startInput.value = habit ? habitStart(habit) : todayKey();
  updateGoalField();
  renderSwatches(habit?.color ?? COLORS[state.data.habits.length % COLORS.length]);
  document.getElementById('delete-habit').hidden = !habit;
  dialog.showModal();
}

function updateGoalField() {
  const isDo = form.elements.namedItem('type').value !== 'avoid';
  const input = form.elements.namedItem('goal');
  input.max = isDo ? 7 : 3650;
  document.getElementById('goal-label').textContent = isDo ? 'Goal: days per week' : 'Goal: days in a row';
  input.placeholder = isDo ? 'Optional, e.g. 3' : 'Optional, e.g. 30';
  document.getElementById('start-hint').textContent = isDo
    ? 'The first day you want to track.'
    : 'When you stopped. Every day since counts as clean unless you log a slip.';
}

function deleteHabit() {
  const habit = state.data.habits.find((h) => h.id === state.editingId);
  if (!habit || !confirm(`Delete "${habit.name}" and all of its history?`)) return;
  state.data.habits = state.data.habits.filter((h) => h.id !== habit.id);
  for (const [key, day] of Object.entries(state.data.entries)) {
    delete day[habit.id];
    if (!Object.keys(day).length) delete state.data.entries[key];
  }
  for (const [key, day] of Object.entries(state.data.notes)) {
    delete day[habit.id];
    if (!Object.keys(day).length) delete state.data.notes[key];
  }
  save();
  dialog.close();
  render();
}

function urlBase64ToUint8Array(value) {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function enableNotifications() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    toast('Notifications were not allowed');
    return;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = (await registration.pushManager.getSubscription())
      ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) }));
    state.subscription = JSON.stringify(subscription);
    render();
    toast('Reminders are on');
  } catch (error) {
    toast(`Could not subscribe: ${error.message}`);
  }
}

async function testNotification() {
  const registration = await navigator.serviceWorker.ready;
  await registration.showNotification('Habits', {
    body: 'This is how your daily reminder will look.',
    icon: 'icons/icon-192.png',
    tag: 'test',
  });
}

function csvCell(value) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv() {
  const habits = new Map(state.data.habits.map((h) => [h.id, h]));
  const rows = [['date', 'weekday', 'habit', 'type', 'happened', 'note']];
  const keys = [...new Set([...Object.keys(state.data.entries), ...Object.keys(state.data.notes)])].sort();
  for (const key of keys) {
    const ids = new Set([...Object.keys(state.data.entries[key] ?? {}), ...Object.keys(state.data.notes[key] ?? {})]);
    for (const id of ids) {
      const habit = habits.get(id);
      const value = getValue(id, key);
      if (habit) rows.push([key, weekdayIndex(key) + 1, habit.name, habit.type, value === undefined ? '' : value ? 1 : 0, getNote(id, key)]);
    }
  }
  return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}

async function shareFile(name, type, content) {
  const file = new File([content], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let toastTimer;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

function updateBadge() {
  const today = todayKey();
  const pending = state.data.habits.some((h) => getValue(h.id, today) === undefined);
  if (!pending && 'clearAppBadge' in navigator) navigator.clearAppBadge().catch(() => {});
}

const actions = {
  nav(el) {
    state.view = el.dataset.view;
    if (state.view === 'today') state.date = todayKey();
    render();
    window.scrollTo(0, 0);
  },
  'prev-day'() {
    state.date = addDays(state.date, -1);
    render();
  },
  'next-day'() {
    if (state.date < todayKey()) {
      state.date = addDays(state.date, 1);
      render();
    }
  },
  log(el) {
    const habit = state.data.habits.find((h) => h.id === el.dataset.id);
    const value = el.dataset.value === 'true';
    const current = getValue(habit.id, state.date);
    const before = goalProgress(habit, computeStats(habit));
    setValue(habit.id, state.date, current === value ? undefined : value);
    const after = goalProgress(habit, computeStats(habit));
    if (after?.reached && !before?.reached) toast(habit.hidden ? '🎉 Goal reached' : `🎉 Goal reached: ${habit.name}`);
    render();
  },
  'open-day'(el) {
    state.date = el.dataset.date;
    state.view = 'today';
    render();
    window.scrollTo(0, 0);
  },
  'prev-month'() {
    state.month = shiftMonth(state.month, -1);
    render();
  },
  'next-month'() {
    if (state.month < todayKey().slice(0, 7)) {
      state.month = shiftMonth(state.month, 1);
      render();
    }
  },
  'open-insights'(el) {
    state.focusHabit = el.dataset.id;
    state.view = 'stats';
    render();
    window.scrollTo(0, 0);
  },
  'edit-note'(el) {
    const habit = state.data.habits.find((h) => h.id === el.dataset.id);
    const note = getNote(habit.id, state.date);
    state.noteHabit = habit.id;
    document.getElementById('note-context').textContent = `${habit.hidden ? 'Hidden habit' : habit.name} · ${longFormat.format(fromKey(state.date))}`;
    noteForm.elements.namedItem('note').value = note;
    document.getElementById('delete-note').hidden = !note;
    noteDialog.showModal();
  },
  'close-note'() {
    noteDialog.close();
  },
  'delete-note'() {
    setNote(state.noteHabit, state.date, '');
    noteDialog.close();
    render();
  },
  'close-milestone'() {
    milestoneDialog.close();
  },
  'toggle-hidden'(el) {
    const habit = state.data.habits.find((h) => h.id === el.dataset.id);
    habit.hidden = !habit.hidden;
    save();
    render();
  },
  'focus-habit'(el) {
    state.focusHabit = el.dataset.id;
    render();
  },
  'new-habit'() {
    openHabitDialog(null);
  },
  'edit-habit'(el) {
    openHabitDialog(el.dataset.id);
  },
  'close-dialog'() {
    dialog.close();
  },
  'delete-habit'() {
    deleteHabit();
  },
  'enable-notifications'() {
    enableNotifications();
  },
  async 'copy-subscription'() {
    await navigator.clipboard.writeText(state.subscription);
    toast('Copied');
  },
  'test-notification'() {
    testNotification();
  },
  'print-report'() {
    window.print();
  },
  'report-hidden'(el) {
    state.reportShowHidden = el.checked;
    render();
  },
  'export-csv'() {
    shareFile(`habits-${todayKey()}.csv`, 'text/csv', toCsv());
  },
  'export-json'() {
    shareFile(`habits-${todayKey()}.json`, 'application/json', JSON.stringify(state.data, null, 2));
  },
  'import-json'() {
    importInput.click();
  },
};

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (!el || el.disabled) return;
  actions[el.dataset.action]?.(el);
});

for (const el of [dialog, noteDialog, milestoneDialog]) {
  el.addEventListener('click', (event) => {
    if (event.target === el) el.close();
  });
}

noteForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = String(new FormData(noteForm).get('note') ?? '').trim().slice(0, 280);
  setNote(state.noteHabit, state.date, text);
  noteDialog.close();
  render();
});

milestoneDialog.addEventListener('close', () => setTimeout(showNextMilestone, 300));

form.addEventListener('change', (event) => {
  if (event.target.name === 'type') updateGoalField();
});

document.addEventListener('change', (event) => {
  if (!event.target.classList.contains('date-picker')) return;
  const value = event.target.value;
  if (value === '') state.date = todayKey(); // the picker's Reset button clears the field
  else if (/^\d{4}-\d{2}-\d{2}$/.test(value) && value <= todayKey()) state.date = value;
  else return;
  render();
});

form.addEventListener('input', (event) => {
  if (!event.target.classList.contains('color-picker')) return;
  const swatch = event.target.closest('.swatch');
  const radio = swatch.querySelector('input[type="radio"]');
  swatch.style.setProperty('--c', event.target.value);
  swatch.classList.add('set');
  radio.value = event.target.value;
  radio.checked = true;
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const fields = new FormData(form);
  const values = {
    name: String(fields.get('habitName')).trim(),
    emoji: String(fields.get('emoji')).trim() || '•',
    type: fields.get('type') === 'avoid' ? 'avoid' : 'do',
    color: HEX_COLOR.test(fields.get('color') ?? '') ? fields.get('color') : COLORS[0],
  };
  const goal = parseInt(fields.get('goal'), 10);
  values.goal = goal > 0 ? Math.min(goal, values.type === 'do' ? 7 : 3650) : null;
  const startDate = String(fields.get('startDate') ?? '');
  values.createdAt = /^\d{4}-\d{2}-\d{2}$/.test(startDate) && startDate <= todayKey() ? startDate : todayKey();
  if (!values.name) return;
  const existing = state.data.habits.find((h) => h.id === state.editingId);
  if (existing) Object.assign(existing, values);
  else state.data.habits.push({ id: uid(), ...values });
  save();
  dialog.close();
  render();
});

// Hold a habit card on Check-in, then drag it up or down to reorder.
const drag = { card: null, timer: null, active: false, justEnded: false };

function cancelPress() {
  clearTimeout(drag.timer);
  drag.card = null;
}

function startDrag() {
  drag.active = true;
  drag.cards = [...viewEl.querySelectorAll('.habit-card')];
  drag.index = drag.cards.indexOf(drag.card);
  drag.target = drag.index;
  drag.rects = drag.cards.map((c) => c.getBoundingClientRect());
  const next = drag.rects[drag.index + 1] ?? drag.rects[drag.index - 1];
  const gap = drag.index + 1 < drag.rects.length ? next.top - drag.rects[drag.index].bottom : drag.rects[drag.index].top - next.bottom;
  drag.shift = drag.rects[drag.index].height + gap;
  drag.card.classList.add('dragging');
  viewEl.classList.add('reordering');
  navigator.vibrate?.(10);
}

function moveDrag(y) {
  const dy = y - drag.startY;
  drag.card.style.transform = `translateY(${dy}px)`;
  const center = drag.rects[drag.index].top + drag.rects[drag.index].height / 2 + dy;
  let target = 0;
  drag.rects.forEach((r, i) => {
    if (i !== drag.index && r.top + r.height / 2 < center) target++;
  });
  drag.target = target;
  drag.cards.forEach((c, i) => {
    if (i === drag.index) return;
    let offset = 0;
    if (drag.index < target && i > drag.index && i <= target) offset = -drag.shift;
    if (target < drag.index && i >= target && i < drag.index) offset = drag.shift;
    c.style.transform = offset ? `translateY(${offset}px)` : '';
  });
}

function endDrag(commit) {
  clearTimeout(drag.timer);
  if (drag.active) {
    drag.active = false;
    drag.justEnded = true;
    setTimeout(() => { drag.justEnded = false; }, 300);
    viewEl.classList.remove('reordering');
    if (commit && drag.target !== drag.index) {
      const [habit] = state.data.habits.splice(drag.index, 1);
      state.data.habits.splice(drag.target, 0, habit);
      save();
    }
    render();
  }
  drag.card = null;
}

viewEl.addEventListener('pointerdown', (event) => {
  if (state.view !== 'today' || event.button > 0 || state.data.habits.length < 2) return;
  const card = event.target.closest('.habit-card');
  if (!card) return;
  drag.card = card;
  drag.pointerId = event.pointerId;
  drag.startX = event.clientX;
  drag.startY = event.clientY;
  drag.timer = setTimeout(startDrag, 450);
});

document.addEventListener('pointermove', (event) => {
  if (!drag.card || event.pointerId !== drag.pointerId) return;
  if (drag.active) moveDrag(event.clientY);
  else if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 8) cancelPress();
});

document.addEventListener('pointerup', () => endDrag(true));
document.addEventListener('pointercancel', () => endDrag(false));
// Stop the page from scrolling while a card is being dragged (iOS needs a non-passive listener).
document.addEventListener('touchmove', (event) => {
  if (drag.active) event.preventDefault();
}, { passive: false });
// The release after a drag shouldn't also log a value or open Insights.
document.addEventListener('click', (event) => {
  if (!drag.justEnded) return;
  event.stopPropagation();
  event.preventDefault();
}, true);
document.addEventListener('contextmenu', (event) => {
  if (event.target.closest('.habit-card')) event.preventDefault();
});

importInput.addEventListener('change', async () => {
  const file = importInput.files[0];
  if (!file) return;
  try {
    const data = normalize(JSON.parse(await file.text()));
    if (confirm(`Replace all current data with ${plural(data.habits.length, 'habit')} from this backup?`)) {
      state.data = data;
      save();
      render();
      toast('Backup restored');
    }
  } catch {
    toast('That file is not a valid backup');
  } finally {
    importInput.value = '';
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const today = todayKey();
  if (today === state.today) return;
  if (state.date === state.today) state.date = today;
  state.today = today;
  render();
});

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.register('./sw.js');
  const subscription = await registration.pushManager?.getSubscription();
  if (subscription) {
    state.subscription = JSON.stringify(subscription);
    if (state.view === 'settings') render();
  }
}

render();
updateBadge();
registerServiceWorker().catch(() => {});
navigator.storage?.persist?.().catch(() => {});
