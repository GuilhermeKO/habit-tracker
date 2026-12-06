import { VAPID_PUBLIC_KEY } from './config.js';

const STORAGE_KEY = 'habit-tracker:v1';
const COLORS = ['#7c5cff', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16', '#f97316'];
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const HEATMAP_WEEKS = 18;
const TREND_WEEKS = 12;
const TITLES = { today: 'Today', stats: 'Insights', settings: 'Settings' };

const longFormat = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const shortFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

const icons = {
  chevronLeft: '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
};

const state = {
  data: load(),
  view: new URLSearchParams(location.search).get('view') ?? 'today',
  today: todayKey(),
  date: todayKey(),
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

function uid() {
  return crypto.randomUUID().slice(0, 8);
}

function defaultData() {
  return { version: 1, habits: [], entries: {} };
}

function normalize(data) {
  return {
    version: 1,
    habits: Array.isArray(data?.habits) ? data.habits : [],
    entries: data?.entries && typeof data.entries === 'object' ? data.entries : {},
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
  for (const day of counted) {
    run = isGood(day.value) ? run + 1 : 0;
    best = Math.max(best, run);
  }

  const recent = counted.slice(-30);
  const monday = mondayOf(today);
  return {
    start,
    days,
    current: run,
    best,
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

function render() {
  titleEl.textContent = TITLES[state.view];
  document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.view === state.view));
  const renderers = { today: renderToday, stats: renderStats, settings: renderSettings };
  viewEl.innerHTML = renderers[state.view]();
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
      <div class="day-info">
        <strong>${dayLabel(state.date)}</strong>
        <span>${longFormat.format(fromKey(state.date))}</span>
      </div>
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
  return `
    <article class="card habit-card" style="--c:${habit.color}">
      <div class="habit-head">
        <span class="emoji">${escapeHtml(habit.emoji)}</span>
        <div class="habit-meta">
          <h3>${escapeHtml(habit.name)}</h3>
          <p>${sub}</p>
        </div>
        <div class="metric"><strong>${metric.n}</strong><span>${metric.label}</span></div>
      </div>
      <div class="choices">
        ${options.map((o) => `
          <button class="choice ${o.tone} ${value === o.value ? 'selected' : ''}" data-action="log" data-id="${habit.id}" data-value="${o.value}">
            ${o.label}
          </button>`).join('')}
      </div>
    </article>`;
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
    const value = getValue(habit.id, key);
    let cls = 'blank';
    if (key >= start && value !== undefined) {
      cls = habit.type === 'do' ? (value ? 'hit' : 'miss') : (value ? 'slip' : 'hit');
    }
    cells += `<i class="cell ${cls}${key === today ? ' today' : ''}"></i>`;
  }
  return `<div class="heatmap" style="--weeks:${HEATMAP_WEEKS}">${cells}</div>`;
}

function renderBars(values, labels, tone, highlightLast = false) {
  const max = Math.max(1, ...values);
  return `
    <div class="bars ${tone}">
      ${values.map((v, i) => `
        <div class="bar ${highlightLast && i === values.length - 1 ? 'current' : ''}">
          <span class="bar-value">${v || ''}</span>
          <div class="bar-track"><div class="bar-fill" style="height:${(v / max) * 100}%"></div></div>
          <span class="bar-label">${labels[i]}</span>
        </div>`).join('')}
    </div>`;
}

function renderStats() {
  if (!state.data.habits.length) return emptyState();
  return `<section class="cards">${state.data.habits.map(renderStatCard).join('')}</section>`;
}

function renderStatCard(habit) {
  const s = computeStats(habit);
  const isDo = habit.type === 'do';
  const kpis = isDo
    ? [[s.week, 'This week'], [s.last30, 'Last 30 days'], [s.hits, 'Total'], [s.best, 'Best streak']]
    : [[s.current, 'Current streak'], [s.best, 'Best streak'], [s.last30, 'Slips, 30 days'], [s.rate === null ? '–' : `${s.rate}%`, 'Clean, 30 days']];
  const weekly = weeklySeries(habit);
  const tone = isDo ? 'good' : 'bad';
  return `
    <article class="card stat-card" style="--c:${habit.color}">
      <header class="stat-head">
        <span class="emoji">${escapeHtml(habit.emoji)}</span>
        <h3>${escapeHtml(habit.name)}</h3>
        <span class="badge">${isDo ? 'Do' : 'Avoid'}</span>
      </header>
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
      ${renderBars(weekly.values, weekly.labels, tone, true)}
      <h4>${isDo ? 'By weekday' : 'Slips by weekday'}</h4>
      ${renderBars(weekdaySeries(s.days), WEEKDAYS, tone)}
    </article>`;
}

function renderSettings() {
  const habits = state.data.habits;
  return `
    <section class="group">
      <h2>Habits</h2>
      <div class="panel list">
        ${habits.map((h) => `
          <button class="list-row" data-action="edit-habit" data-id="${h.id}" style="--c:${h.color}">
            <span class="dot"></span>
            <span class="emoji">${escapeHtml(h.emoji)}</span>
            <span class="grow">${escapeHtml(h.name)}</span>
            <span class="muted">${h.type === 'do' ? 'Do' : 'Avoid'}</span>
            ${icons.chevronRight}
          </button>`).join('')}
        <button class="list-row accent" data-action="new-habit">${icons.plus}<span class="grow">Add habit</span></button>
      </div>
    </section>
    ${renderNotifications()}
    <section class="group">
      <h2>Data</h2>
      <div class="panel list">
        <button class="list-row" data-action="export-csv"><span class="grow">Export CSV</span>${icons.chevronRight}</button>
        <button class="list-row" data-action="export-json"><span class="grow">Back up (JSON)</span>${icons.chevronRight}</button>
        <button class="list-row" data-action="import-json"><span class="grow">Restore from backup</span>${icons.chevronRight}</button>
      </div>
      <p class="footnote">Your data lives only on this device. Back it up from time to time.</p>
    </section>`;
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
      <p class="muted">Reminders are on. Save this as the <code>PUSH_SUBSCRIPTION</code> secret in the GitHub repo.</p>
      <textarea readonly rows="4" class="code">${escapeHtml(state.subscription)}</textarea>
      <div class="row">
        <button class="btn" data-action="copy-subscription">Copy</button>
        <button class="btn ghost" data-action="test-notification">Send test</button>
      </div>`;
  } else {
    body = `
      <p class="muted">Get a daily nudge to check in.</p>
      <button class="btn primary" data-action="enable-notifications">Turn on reminders</button>`;
  }
  return `<section class="group"><h2>Reminder</h2><div class="panel padded">${body}</div></section>`;
}

function renderSwatches(selected) {
  document.getElementById('swatches').innerHTML = COLORS.map((color) => `
    <label class="swatch" style="--c:${color}">
      <input type="radio" name="color" value="${color}" ${color === selected ? 'checked' : ''}>
      <span></span>
    </label>`).join('');
}

function openHabitDialog(id) {
  const habit = state.data.habits.find((h) => h.id === id);
  state.editingId = habit?.id ?? null;
  document.getElementById('dialog-title').textContent = habit ? 'Edit habit' : 'New habit';
  form.elements.namedItem('habitName').value = habit?.name ?? '';
  form.elements.namedItem('emoji').value = habit?.emoji ?? '';
  form.elements.namedItem('type').value = habit?.type ?? 'do';
  renderSwatches(habit?.color ?? COLORS[state.data.habits.length % COLORS.length]);
  document.getElementById('delete-habit').hidden = !habit;
  dialog.showModal();
}

function deleteHabit() {
  const habit = state.data.habits.find((h) => h.id === state.editingId);
  if (!habit || !confirm(`Delete "${habit.name}" and all of its history?`)) return;
  state.data.habits = state.data.habits.filter((h) => h.id !== habit.id);
  for (const [key, day] of Object.entries(state.data.entries)) {
    delete day[habit.id];
    if (!Object.keys(day).length) delete state.data.entries[key];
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
  const rows = [['date', 'weekday', 'habit', 'type', 'happened']];
  for (const key of Object.keys(state.data.entries).sort()) {
    for (const [id, value] of Object.entries(state.data.entries[key])) {
      const habit = habits.get(id);
      if (habit) rows.push([key, weekdayIndex(key) + 1, habit.name, habit.type, value ? 1 : 0]);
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
    const value = el.dataset.value === 'true';
    const current = getValue(el.dataset.id, state.date);
    setValue(el.dataset.id, state.date, current === value ? undefined : value);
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

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const fields = new FormData(form);
  const values = {
    name: String(fields.get('habitName')).trim(),
    emoji: String(fields.get('emoji')).trim() || '•',
    type: fields.get('type') === 'avoid' ? 'avoid' : 'do',
    color: fields.get('color') ?? COLORS[0],
  };
  if (!values.name) return;
  const existing = state.data.habits.find((h) => h.id === state.editingId);
  if (existing) Object.assign(existing, values);
  else state.data.habits.push({ id: uid(), createdAt: todayKey(), ...values });
  save();
  dialog.close();
  render();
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
