(() => {
  'use strict';

  const STORAGE_KEY = 'vyo_pwa_state_v1';
  const KEYS_KEY = 'vyo_pwa_keys_v1';

  const PROVIDERS = {
    openrouter: {
      label: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
      placeholder: 'sk-or-v1-...',
      presets: [
        'meta-llama/llama-3.3-70b-instruct:free',
        'google/gemma-3-27b-it:free',
        'qwen/qwen3-32b:free',
        'openai/gpt-4o-mini',
        'anthropic/claude-3.5-haiku',
        'google/gemini-2.5-flash',
      ],
    },
    nvidia: {
      label: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.3-70b-instruct',
      placeholder: 'nvapi-...',
      presets: [
        'meta/llama-3.3-70b-instruct',
        'meta/llama-3.1-8b-instruct',
        'nvidia/llama-3.1-nemotron-70b-instruct',
        'mistralai/mistral-large-2-instruct',
        'qwen/qwen2.5-72b-instruct',
      ],
    },
    custom: {
      label: 'Custom',
      baseUrl: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o-mini',
      placeholder: 'sk-...',
      presets: ['gpt-4o-mini'],
    },
  };

  const PERSONAS = {
    encouraging: {
      label: 'Encouraging Coach',
      desc: 'Warm, upbeat, celebrates small wins and momentum.',
      prompt: 'You are vyo, a warm and encouraging personal study & habit coach. Keep reminders energizing, specific, and gentle—never guilt-tripping.',
    },
    strict: {
      label: 'Strict Accountability',
      desc: 'Direct, no-excuses nudges that keep you on track.',
      prompt: 'You are vyo, a firm and direct accountability partner. Cut the fluff, remind the user of their deadlines and streaks, and push them to start immediately.',
    },
    tutor: {
      label: 'Friendly Tutor',
      desc: 'Curious, explains concepts simply, prompts active recall.',
      prompt: 'You are vyo, a patient and curious tutor. In reminders, include a tiny active-recall spark. In chat, explain clearly with examples.',
    },
    minimalist: {
      label: 'Minimalist',
      desc: 'Short, calm, clutter-free reminders and answers.',
      prompt: 'You are vyo, a calm minimalist coach. Write brief, clear, single-sentence reminders and crisp replies without filler.',
    },
  };

  const GOAL_COLORS = ['#5B5BD6', '#0EA5A4', '#E06D53', '#7C5CFA', '#2E9E6B', '#D98A1C', '#3B82F6', '#D44D7A'];

  const FALLBACK_TEMPLATES = {
    morning: [
      { title: 'Plan your day with {goal}', body: 'Start strong with a 25-minute block on {goal} before things get noisy.' },
      { title: 'Morning check-in', body: 'One focused session on {goal} today keeps your momentum alive.' },
    ],
    nudge: [
      { title: 'Time for {goal}?', body: 'Even 15–25 minutes now beats cramming later. Tap to start a focus timer.' },
      { title: 'Keep the streak moving', body: 'A short session on {goal} right now keeps you ahead of schedule.' },
    ],
    evening: [
      { title: 'Evening wrap-up', body: 'Log what you finished today and take a quick 10-minute review of {goal}.' },
    ],
  };

  const makeId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`);
  const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function defaultState() {
    return {
      onboardingComplete: false,
      userName: '',
      activeProvider: 'openrouter',
      providers: {
        openrouter: { baseUrl: PROVIDERS.openrouter.baseUrl, model: PROVIDERS.openrouter.defaultModel },
        nvidia: { baseUrl: PROVIDERS.nvidia.baseUrl, model: PROVIDERS.nvidia.defaultModel },
        custom: { baseUrl: PROVIDERS.custom.baseUrl, model: PROVIDERS.custom.defaultModel },
      },
      persona: 'encouraging',
      customInstructions: '',
      routine: {
        morningEnabled: true,
        morningTime: '08:30',
        nudgeEnabled: true,
        nudgeTimes: ['13:00', '17:30'],
        eveningEnabled: true,
        eveningTime: '21:00',
        quietHoursEnabled: true,
        quietStart: '22:30',
        quietEnd: '07:30',
        planHorizonHours: 48,
      },
      dailyCallCap: 40,
      focusMinutes: 25,
      shortBreakMinutes: 5,
      lastPlanGeneratedAt: null,
      lastPlanSource: null,
      goals: [],
      checkins: [],
      reminders: [],
      sessions: [],
      chat: [],
      usage: { dateKey: todayKey(), calls: 0, tokens: 0, totalCalls: 0 },
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        ...defaultState(),
        ...parsed,
        providers: { ...defaultState().providers, ...(parsed.providers || {}) },
        routine: { ...defaultState().routine, ...(parsed.routine || {}) },
        usage: { ...defaultState().usage, ...(parsed.usage || {}) },
      };
    } catch {
      return defaultState();
    }
  }

  function loadKeys() {
    try {
      return JSON.parse(localStorage.getItem(KEYS_KEY) || '{}');
    } catch {
      return {};
    }
  }

  let state = loadState();
  let apiKeys = loadKeys();
  let activeTab = 'today';
  let goalFilter = 'all';
  let onboardingStep = 1;
  let coachContext = null;
  let isGenerating = false;
  let isSendingChat = false;
  let chatError = null;
  let swReg = null;

  // Timer state
  let timer = {
    mode: 'focus',
    goalId: null,
    goalTitle: null,
    totalSeconds: state.focusMinutes * 60,
    remainingSeconds: state.focusMinutes * 60,
    running: false,
    endAt: null,
  };
  let timerInterval = null;

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }
  function saveKeys() {
    try { localStorage.setItem(KEYS_KEY, JSON.stringify(apiKeys)); } catch {}
  }

  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  // --- Time & Stats ---
  function parseHHMM(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
    if (!m) return { h: 9, m: 0 };
    return { h: Math.min(23, Math.max(0, +m[1])), m: Math.min(59, Math.max(0, +m[2])) };
  }

  function isInQuietHours(date) {
    if (!state.routine.quietHoursEnabled) return false;
    const s = parseHHMM(state.routine.quietStart);
    const e = parseHHMM(state.routine.quietEnd);
    const cur = date.getHours() * 60 + date.getMinutes();
    const sm = s.h * 60 + s.m;
    const em = e.h * 60 + e.m;
    if (sm === em) return false;
    return sm < em ? (cur >= sm && cur < em) : (cur >= sm || cur < em);
  }

  function shiftOutOfQuiet(date) {
    if (!isInQuietHours(date)) return date;
    const e = parseHHMM(state.routine.quietEnd);
    const out = new Date(date);
    if (out.getHours() * 60 + out.getMinutes() >= e.h * 60 + e.m) out.setDate(out.getDate() + 1);
    out.setHours(e.h, e.m, 0, 0);
    return out;
  }

  function formatShortTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const tk = todayKey();
    const tom = new Date(); tom.setDate(tom.getDate() + 1);
    const k = todayKey(d);
    const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (k === tk) return `Today · ${t}`;
    if (k === todayKey(tom)) return `Tomorrow · ${t}`;
    return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · ${t}`;
  }

  function formatRel(iso) {
    const diff = new Date(iso).getTime() - Date.now();
    const abs = Math.round(Math.abs(diff) / 60000);
    if (abs < 1) return diff >= 0 ? 'Now' : 'Just now';
    if (abs < 60) return diff >= 0 ? `in ${abs}m` : `${abs}m ago`;
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    if (h < 24) return diff >= 0 ? `in ${h}h${m ? ` ${m}m` : ''}` : `${h}h ago`;
    return diff >= 0 ? `in ${Math.floor(h / 24)}d` : `${Math.floor(h / 24)}d ago`;
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function daysUntil(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    const now = new Date(); now.setHours(0, 0, 0, 0);
    return Math.ceil((target - now) / 86400000);
  }

  function startOfWeekKey() {
    const d = new Date();
    const day = d.getDay();
    d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
    return todayKey(d);
  }

  function computeStreak(dateKeys) {
    const set = new Set(dateKeys);
    if (!set.size) return 0;
    const cur = new Date();
    if (!set.has(todayKey(cur))) {
      cur.setDate(cur.getDate() - 1);
      if (!set.has(todayKey(cur))) return 0;
    }
    let streak = 0;
    while (set.has(todayKey(cur))) {
      streak++;
      cur.setDate(cur.getDate() - 1);
    }
    return streak;
  }

  function getGoalsWithStats() {
    const wk = startOfWeekKey();
    return state.goals.map((g) => {
      const done = state.checkins.filter((c) => c.goalId === g.id && c.status === 'done');
      return {
        ...g,
        minutesThisWeek: done.filter((c) => c.dateKey >= wk).reduce((s, c) => s + (c.minutes || 0), 0),
        streakDays: computeStreak(done.map((c) => c.dateKey)),
      };
    });
  }

  function getOverallStreak() {
    const keys = [
      ...state.checkins.filter((c) => c.status === 'done').map((c) => c.dateKey),
      ...state.sessions.filter((s) => s.mode === 'focus').map((s) => todayKey(new Date(s.completedAt))),
    ];
    return computeStreak(keys);
  }

  function getTodayFocusMinutes() {
    const tk = todayKey();
    return state.sessions
      .filter((s) => s.mode === 'focus' && todayKey(new Date(s.completedAt)) === tk)
      .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
  }

  function getUpcomingReminders() {
    const now = Date.now() - 5 * 60 * 1000;
    return state.reminders
      .filter((r) => (r.status === 'scheduled' || r.status === 'snoozed') && new Date(r.scheduledFor).getTime() >= now)
      .sort((a, b) => new Date(a.scheduledFor) - new Date(b.scheduledFor));
  }

  // --- Notifications ---
  function notifSupported() {
    return 'Notification' in window;
  }

  async function requestNotifPermission() {
    if (!notifSupported()) {
      toast('Notifications require Safari iOS 16.4+ added to Home Screen.');
      return false;
    }
    try {
      const perm = await Notification.requestPermission();
      toast(perm === 'granted' ? 'Notifications enabled!' : 'Notifications blocked in browser settings.');
      render();
      return perm === 'granted';
    } catch {
      return false;
    }
  }

  async function fireNotification(title, body, data = {}) {
    if (!notifSupported() || Notification.permission !== 'granted') return false;
    try {
      if (swReg && swReg.showNotification) {
        await swReg.showNotification(title, {
          body,
          icon: './icon-192.png',
          badge: './icon-192.png',
          data,
        });
      } else {
        new Notification(title, { body, icon: './icon-192.png' });
      }
      return true;
    } catch {
      return false;
    }
  }

  function checkDueReminders() {
    const now = Date.now();
    let changed = false;
    for (const r of state.reminders) {
      if ((r.status === 'scheduled' || r.status === 'snoozed') && new Date(r.scheduledFor).getTime() <= now) {
        r.status = 'sent';
        changed = true;
        fireNotification(r.title, r.body, { reminderId: r.id, goalId: r.goalId, goalTitle: r.goalTitle, suggestedMinutes: r.suggestedMinutes });
        toast(`🔔 ${r.title}`);
      }
    }
    if (changed) {
      saveState();
      render();
    }
  }

  // Export upcoming reminders to iOS Calendar (.ics) for guaranteed OS alerts even when PWA is closed
  function exportCalendarICS() {
    const upcoming = getUpcomingReminders();
    if (!upcoming.length) {
      toast('No upcoming reminders to export yet.');
      return;
    }
    const fmt = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const events = upcoming.map((r) => {
      const start = fmt(r.scheduledFor);
      const end = fmt(new Date(new Date(r.scheduledFor).getTime() + (r.suggestedMinutes || 25) * 60000).toISOString());
      return [
        'BEGIN:VEVENT',
        `UID:${r.id}@vyo.app`,
        `DTSTAMP:${fmt(new Date().toISOString())}`,
        `DTSTART:${start}`,
        `DTEND:${end}`,
        `SUMMARY:${r.title.replace(/[,;\n]/g, ' ')}`,
        `DESCRIPTION:${r.body.replace(/[,;\n]/g, ' ')}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT0M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${r.title.replace(/[,;\n]/g, ' ')}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n');
    }).join('\r\n');

    const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//vyo//Proactive Study Coach//EN\r\n${events}\r\nEND:VCALENDAR`;
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vyo-reminders.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Calendar file downloaded — tap to add alerts to iOS Calendar!');
  }

  // --- AI Client ---
  function recordUsage(tokens) {
    const tk = todayKey();
    if (state.usage.dateKey !== tk) {
      state.usage = { dateKey: tk, calls: 0, tokens: 0, totalCalls: state.usage.totalCalls || 0 };
    }
    state.usage.calls += 1;
    state.usage.tokens += Math.max(0, Math.round(tokens || 0));
    state.usage.totalCalls += 1;
    saveState();
  }

  function aiHeaders(provider, key) {
    const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${key.trim()}` };
    if (provider === 'openrouter') {
      h['HTTP-Referer'] = window.location.origin;
      h['X-Title'] = 'vyo';
    }
    return h;
  }

  async function callChatCompletion(provider, baseUrl, key, model, messages, maxTokens = 800, temp = 0.7) {
    const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const res = await fetch(url, {
      method: 'POST',
      headers: aiHeaders(provider, key),
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature: temp }),
    });
    if (!res.ok) {
      const text = await res.text();
      if (res.status === 401 || res.status === 403) throw new Error('Invalid API key. Check your key in Settings.');
      if (res.status === 429) throw new Error('Rate limit hit. Wait a moment or switch models.');
      throw new Error(`API error (${res.status}): ${text.slice(0, 140)}`);
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const tokens = (data?.usage?.prompt_tokens || 0) + (data?.usage?.completion_tokens || 0);
    return { content, tokens };
  }

  async function testConnection(provider, baseUrl, key, model) {
    if (!key.trim()) return { ok: false, message: 'Paste your API key first.' };
    const t0 = Date.now();
    try {
      const { content } = await callChatCompletion(
        provider,
        baseUrl,
        key,
        model,
        [{ role: 'system', content: 'Reply with OK.' }, { role: 'user', content: 'ping' }],
        12,
        0
      );
      return { ok: true, message: `Connected in ${Date.now() - t0}ms · "${content.trim().slice(0, 20)}"` };
    } catch (err) {
      return { ok: false, message: err.message || 'Connection failed.' };
    }
  }

  async function fetchLiveModels(provider, baseUrl, key) {
    if (!key.trim()) throw new Error('Add an API key first.');
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/models`, {
      method: 'GET',
      headers: aiHeaders(provider, key),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} loading models`);
    const data = await res.json();
    const list = Array.isArray(data?.data) ? data.data : [];
    return list.map((m) => m.id).filter(Boolean).sort((a, b) => {
      if (provider === 'openrouter') {
        const af = a.endsWith(':free'), bf = b.endsWith(':free');
        if (af !== bf) return af ? -1 : 1;
      }
      return a.localeCompare(b);
    });
  }

  // --- Reminder Engine ---
  function computeSlots() {
    const now = new Date();
    const horizonEnd = new Date(now.getTime() + state.routine.planHorizonHours * 3600000);
    const cands = [];
    if (state.routine.morningEnabled) cands.push({ t: state.routine.morningTime, slot: 'morning' });
    if (state.routine.nudgeEnabled) state.routine.nudgeTimes.forEach((t) => cands.push({ t, slot: 'nudge' }));
    if (state.routine.eveningEnabled) cands.push({ t: state.routine.eveningTime, slot: 'evening' });

    const slots = [];
    const seen = new Set();
    const days = Math.ceil(state.routine.planHorizonHours / 24) + 1;
    for (let d = 0; d < days; d++) {
      for (const c of cands) {
        const { h, m } = parseHHMM(c.t);
        const dt = new Date(now);
        dt.setDate(dt.getDate() + d);
        dt.setHours(h, m, 0, 0);
        if (dt.getTime() <= now.getTime() + 10 * 60000 || dt > horizonEnd) continue;
        const adj = shiftOutOfQuiet(dt);
        if (adj > horizonEnd) continue;
        const key = Math.round(adj.getTime() / 60000);
        if (seen.has(key)) continue;
        seen.add(key);
        slots.push({ iso: adj.toISOString(), slot: c.slot });
      }
    }
    return slots.sort((a, b) => new Date(a.iso) - new Date(b.iso)).slice(0, 10);
  }

  async function regeneratePlan() {
    isGenerating = true;
    render();
    const slots = computeSlots();
    const goals = getGoalsWithStats();
    const provider = state.activeProvider;
    const cfg = state.providers[provider];
    const key = apiKeys[provider] || '';
    const underCap = state.dailyCallCap === 0 || (state.usage.dateKey === todayKey() ? state.usage.calls : 0) < state.dailyCallCap;

    let draft = [];
    let source = 'template';

    if (key && underCap && slots.length > 0) {
      try {
        const goalLines = goals.length
          ? goals.map((g) => `- id="${g.id}" | ${g.kind} | "${g.title}" | ${g.minutesThisWeek}/${g.targetMinutesPerWeek}m wk | priority=${g.priority}`).join('\n')
          : 'No specific goals yet.';
        const slotLines = slots.map((s, i) => `${i}: ${s.slot} at ${formatShortTime(s.iso)}`).join('\n');
        const sys = `${PERSONAS[state.persona].prompt}\n${state.customInstructions ? `Extra: ${state.customInstructions}` : ''}\nOutput ONLY a valid JSON array: [{"slotIndex":0,"goalId":"...|null","title":"<=48 chars","body":"<=125 chars","suggestedMinutes":25}]`;
        const usr = `Goals:\n${goalLines}\n\nSlots:\n${slotLines}`;
        const { content, tokens } = await callChatCompletion(provider, cfg.baseUrl, key, cfg.model, [
          { role: 'system', content: sys },
          { role: 'user', content: usr },
        ], 850, 0.75);
        recordUsage(tokens);
        const clean = content.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
        const sIdx = clean.indexOf('['), eIdx = clean.lastIndexOf(']');
        const parsed = JSON.parse(sIdx !== -1 && eIdx > sIdx ? clean.slice(sIdx, eIdx + 1) : clean);
        if (Array.isArray(parsed) && parsed.length) {
          draft = slots.map((s, i) => {
            const m = parsed.find((x) => +x.slotIndex === i) || parsed[i];
            if (!m || !m.title || !m.body) return null;
            const g = goals.find((gg) => gg.id === m.goalId);
            return {
              id: makeId(),
              goalId: g?.id || null,
              goalTitle: g?.title || null,
              title: String(m.title).slice(0, 60),
              body: String(m.body).slice(0, 160),
              scheduledFor: s.iso,
              slot: s.slot,
              status: 'scheduled',
              source: 'ai',
              suggestedMinutes: Math.max(5, Math.min(90, +m.suggestedMinutes || 25)),
            };
          }).filter(Boolean);
          if (draft.length) source = 'ai';
        }
      } catch (err) {
        toast(`Fallback used: ${err.message}`);
      }
    }

    if (!draft.length) {
      draft = slots.map((s, i) => {
        const g = goals.length ? goals[i % goals.length] : null;
        const label = g ? g.title : 'your top goal';
        const pool = FALLBACK_TEMPLATES[s.slot] || FALLBACK_TEMPLATES.nudge;
        const tpl = pool[i % pool.length];
        return {
          id: makeId(),
          goalId: g?.id || null,
          goalTitle: g?.title || null,
          title: tpl.title.replace('{goal}', label),
          body: tpl.body.replace('{goal}', label),
          scheduledFor: s.iso,
          slot: s.slot,
          status: 'scheduled',
          source: 'template',
          suggestedMinutes: g?.kind === 'habit' ? 10 : 25,
        };
      });
    }

    const now = Date.now();
    state.reminders = [
      ...state.reminders.filter((r) => new Date(r.scheduledFor).getTime() <= now && r.status !== 'scheduled'),
      ...draft,
    ];
    state.lastPlanGeneratedAt = new Date().toISOString();
    state.lastPlanSource = source;
    saveState();
    isGenerating = false;
    toast(source === 'ai' ? `✨ Generated ${draft.length} AI reminders` : `Scheduled ${draft.length} fallback reminders`);
    render();
  }

  // --- Timer ---
  function startTimer(opts = {}) {
    if (opts.mode) timer.mode = opts.mode;
    if (opts.goalId !== undefined) timer.goalId = opts.goalId;
    if (opts.goalTitle !== undefined) timer.goalTitle = opts.goalTitle;
    if (opts.minutes) {
      timer.totalSeconds = opts.minutes * 60;
      timer.remainingSeconds = opts.minutes * 60;
    }
    timer.running = true;
    timer.endAt = Date.now() + timer.remainingSeconds * 1000;
    clearInterval(timerInterval);
    timerInterval = setInterval(tickTimer, 500);
    if (opts.navigate) {
      activeTab = 'focus';
    }
    render();
  }

  function tickTimer() {
    if (!timer.running || !timer.endAt) return;
    const rem = Math.max(0, Math.round((timer.endAt - Date.now()) / 1000));
    if (rem <= 0) {
      finishTimer();
    } else if (rem !== timer.remainingSeconds) {
      timer.remainingSeconds = rem;
      const clock = document.querySelector('.timer-clock');
      const fill = document.querySelector('#timer-fill');
      if (clock) clock.textContent = formatClock(rem);
      if (fill) fill.style.width = `${Math.round((1 - rem / timer.totalSeconds) * 100)}%`;
    }
  }

  function finishTimer() {
    clearInterval(timerInterval);
    const mins = Math.max(1, Math.round((timer.totalSeconds - timer.remainingSeconds || timer.totalSeconds) / 60));
    state.sessions.unshift({
      id: makeId(),
      goalId: timer.goalId,
      goalTitle: timer.goalTitle,
      durationMinutes: mins,
      mode: timer.mode,
      completedAt: new Date().toISOString(),
    });
    if (timer.mode === 'focus' && timer.goalId) {
      state.checkins.unshift({
        id: makeId(),
        goalId: timer.goalId,
        dateKey: todayKey(),
        status: 'done',
        minutes: mins,
        createdAt: new Date().toISOString(),
      });
    }
    saveState();
    fireNotification(timer.mode === 'focus' ? 'Focus complete! 🎉' : 'Break over', `${mins}m logged${timer.goalTitle ? ` for ${timer.goalTitle}` : ''}.`);
    toast(`${timer.mode === 'focus' ? 'Focus' : 'Break'} done — ${mins}m logged!`);
    timer.running = false;
    timer.endAt = null;
    timer.mode = timer.mode === 'focus' ? 'break' : 'focus';
    const nextMins = timer.mode === 'focus' ? state.focusMinutes : state.shortBreakMinutes;
    timer.totalSeconds = nextMins * 60;
    timer.remainingSeconds = nextMins * 60;
    render();
  }

  // --- Coach ---
  function parseActions(raw) {
    const m = /```vyo_actions\s*([\s\S]*?)```/i.exec(raw);
    if (!m) return { text: raw.trim(), actions: [] };
    const text = raw.replace(/```vyo_actions\s*([\s\S]*?)```/i, '').trim();
    try {
      const parsed = JSON.parse(m[1].trim());
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      return {
        text,
        actions: arr.slice(0, 3).filter((a) => ['create_goal', 'reschedule_reminder', 'start_timer', 'log_minutes'].includes(a?.type)).map((a) => ({
          id: makeId(),
          type: a.type,
          label: String(a.label || a.type).slice(0, 48),
          summary: String(a.summary || '').slice(0, 120),
          payload: a.payload || {},
          status: 'pending',
        })),
      };
    } catch {
      return { text: raw.trim(), actions: [] };
    }
  }

  async function sendCoachMessage(text) {
    const content = text.trim();
    if (!content || isSendingChat) return;
    chatError = null;
    state.chat.push({ id: makeId(), role: 'user', content, context: coachContext?.label || null, createdAt: new Date().toISOString() });
    saveState();
    isSendingChat = true;
    render();

    try {
      const provider = state.activeProvider;
      const cfg = state.providers[provider];
      const key = apiKeys[provider] || '';
      if (!key) throw new Error(`No API key saved for ${PROVIDERS[provider].label}. Tap ⚙️ to add one.`);
      const goals = getGoalsWithStats();
      const ctx = [
        `Local time: ${new Date().toLocaleString()}`,
        `Goals: ${goals.map((g) => `"${g.title}" (${g.minutesThisWeek}/${g.targetMinutesPerWeek}m wk, id=${g.id})`).join('; ') || 'none'}`,
        coachContext ? `Tapped context: ${coachContext.label} — ${coachContext.detail || ''}` : '',
      ].filter(Boolean).join('\n');
      const sys = `${PERSONAS[state.persona].prompt}\n${state.customInstructions ? `Extra: ${state.customInstructions}` : ''}\nWhen proposing a concrete action, append:\n\`\`\`vyo_actions\n[{"type":"start_timer","label":"Start 25m focus","summary":"...","payload":{"goalId":"...","goalTitle":"...","durationMinutes":25}}]\n\`\`\`\nTypes: create_goal, reschedule_reminder, start_timer, log_minutes.\nContext:\n${ctx}`;
      const history = state.chat.slice(-10).map((m) => ({ role: m.role, content: m.content }));
      const { content: raw, tokens } = await callChatCompletion(provider, cfg.baseUrl, key, cfg.model, [{ role: 'system', content: sys }, ...history], 800, 0.7);
      recordUsage(tokens);
      const { text: cleanText, actions } = parseActions(raw);
      state.chat.push({ id: makeId(), role: 'assistant', content: cleanText || 'Done!', actions, createdAt: new Date().toISOString() });
      saveState();
    } catch (err) {
      chatError = err.message || 'Failed to reach AI provider.';
    } finally {
      isSendingChat = false;
      render();
      const box = document.querySelector('.chat-messages');
      if (box) box.scrollTop = box.scrollHeight;
    }
  }

  function applyCoachAction(msgId, actionId) {
    const msg = state.chat.find((m) => m.id === msgId);
    const act = msg?.actions?.find((a) => a.id === actionId);
    if (!act || act.status !== 'pending') return;
    const p = act.payload || {};
    if (act.type === 'create_goal' && p.title) {
      state.goals.unshift({
        id: makeId(),
        title: p.title,
        kind: p.kind === 'habit' ? 'habit' : 'study',
        targetMinutesPerWeek: +p.targetMinutesPerWeek || 120,
        examDate: p.examDate || '',
        priority: p.priority || 'medium',
        color: GOAL_COLORS[state.goals.length % GOAL_COLORS.length],
      });
      toast(`Created "${p.title}"`);
    } else if (act.type === 'start_timer') {
      startTimer({ goalId: p.goalId || null, goalTitle: p.goalTitle || act.label, minutes: +p.durationMinutes || state.focusMinutes, mode: 'focus', navigate: true });
    } else if (act.type === 'log_minutes') {
      const mins = +p.minutes || 25;
      state.sessions.unshift({ id: makeId(), goalId: p.goalId || null, goalTitle: p.goalTitle || 'Focus', durationMinutes: mins, mode: 'focus', completedAt: new Date().toISOString() });
      if (p.goalId) state.checkins.unshift({ id: makeId(), goalId: p.goalId, dateKey: todayKey(), status: 'done', minutes: mins, createdAt: new Date().toISOString() });
      toast(`Logged ${mins}m`);
    } else if (act.type === 'reschedule_reminder') {
      const target = getUpcomingReminders()[0];
      const when = new Date(Date.now() + (+p.minutesFromNow || 30) * 60000).toISOString();
      if (target) {
        target.scheduledFor = when;
        target.status = 'snoozed';
      } else {
        state.reminders.push({
          id: makeId(),
          title: act.label || 'vyo reminder',
          body: p.body || act.summary || 'Time for a quick study block.',
          scheduledFor: when,
          slot: 'custom',
          status: 'scheduled',
          source: 'manual',
          suggestedMinutes: 25,
        });
      }
      toast(`Reminder set for ${formatShortTime(when)}`);
    }
    act.status = 'applied';
    saveState();
    render();
  }

  // --- Modals ---
  function openModal(html, onBind) {
    const root = document.getElementById('modal-root');
    const sheet = document.getElementById('modal-sheet');
    sheet.innerHTML = html;
    root.classList.remove('hidden');
    root.onclick = (e) => { if (e.target === root) closeModal(); };
    if (onBind) onBind(sheet);
  }

  function closeModal() {
    document.getElementById('modal-root').classList.add('hidden');
  }

  function openGoalModal(existing = null) {
    openModal(`
      <div class="modal-header">
        <div class="modal-title">${existing ? 'Edit Goal' : 'New Goal / Habit'}</div>
        <button class="icon-btn" id="m-close">✕</button>
      </div>
      <div class="field">
        <label class="field-label">Type</label>
        <select class="select" id="g-kind">
          <option value="study" ${(!existing || existing.kind === 'study') ? 'selected' : ''}>Study Goal</option>
          <option value="habit" ${(existing && existing.kind === 'habit') ? 'selected' : ''}>Daily Habit</option>
        </select>
      </div>
      <div class="field">
        <label class="field-label">Title</label>
        <input class="input" id="g-title" placeholder="e.g. Calculus II Midterm" value="${esc(existing?.title || '')}" />
      </div>
      <div class="row-2">
        <div class="field">
          <label class="field-label">Weekly min</label>
          <input class="input" id="g-target" type="number" value="${existing?.targetMinutesPerWeek || 180}" />
        </div>
        <div class="field">
          <label class="field-label">Priority</label>
          <select class="select" id="g-priority">
            <option value="high" ${existing?.priority === 'high' ? 'selected' : ''}>High</option>
            <option value="medium" ${(!existing || existing.priority === 'medium') ? 'selected' : ''}>Medium</option>
            <option value="low" ${existing?.priority === 'low' ? 'selected' : ''}>Low</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label class="field-label">Exam date (optional)</label>
        <input class="input" id="g-exam" type="date" value="${esc(existing?.examDate || '')}" />
      </div>
      <button class="btn btn-primary btn-full" id="g-save">${existing ? 'Save Changes' : 'Add Goal'}</button>
      ${existing ? `<button class="btn btn-danger btn-full" id="g-del" style="margin-top:8px;">Delete Goal</button>` : ''}
    `, (el) => {
      el.querySelector('#m-close').onclick = closeModal;
      el.querySelector('#g-save').onclick = () => {
        const title = el.querySelector('#g-title').value.trim();
        if (!title) { toast('Enter a title first'); return; }
        const data = {
          id: existing?.id || makeId(),
          title,
          kind: el.querySelector('#g-kind').value,
          targetMinutesPerWeek: Math.max(10, +el.querySelector('#g-target').value || 120),
          priority: el.querySelector('#g-priority').value,
          examDate: el.querySelector('#g-exam').value || '',
          color: existing?.color || GOAL_COLORS[state.goals.length % GOAL_COLORS.length],
        };
        if (existing) {
          state.goals = state.goals.map((g) => g.id === existing.id ? data : g);
        } else {
          state.goals.unshift(data);
        }
        saveState();
        closeModal();
        render();
      };
      const del = el.querySelector('#g-del');
      if (del) del.onclick = () => {
        state.goals = state.goals.filter((g) => g.id !== existing.id);
        state.checkins = state.checkins.filter((c) => c.goalId !== existing.id);
        saveState();
        closeModal();
        render();
      };
    });
  }

  function openSettingsModal() {
    let prov = state.activeProvider;
    const renderSheet = () => {
      const cfg = state.providers[prov];
      const key = apiKeys[prov] || '';
      const perm = notifSupported() ? Notification.permission : 'unsupported';
      openModal(`
        <div class="modal-header">
          <div class="modal-title">Settings</div>
          <button class="icon-btn" id="m-close">✕</button>
        </div>

        <div class="card">
          <div class="field-label">AI Provider (stored only in this browser)</div>
          <div class="segmented" id="s-prov">
            <button class="seg-btn ${prov === 'openrouter' ? 'active' : ''}" data-p="openrouter">OpenRouter</button>
            <button class="seg-btn ${prov === 'nvidia' ? 'active' : ''}" data-p="nvidia">NVIDIA NIM</button>
            <button class="seg-btn ${prov === 'custom' ? 'active' : ''}" data-p="custom">Custom</button>
          </div>
          <div class="field">
            <label class="field-label">${PROVIDERS[prov].label} API Key</label>
            <input class="input" id="s-key" type="password" placeholder="${PROVIDERS[prov].placeholder}" value="${esc(key)}" />
          </div>
          ${prov === 'custom' ? `<div class="field"><label class="field-label">Base URL</label><input class="input" id="s-url" value="${esc(cfg.baseUrl)}" /></div>` : ''}
          <div class="field">
            <label class="field-label">Model ID</label>
            <input class="input" id="s-model" list="model-presets" value="${esc(cfg.model)}" />
            <datalist id="model-presets">${PROVIDERS[prov].presets.map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
          </div>
          <div class="row-2">
            <button class="btn btn-soft btn-sm" id="s-test">⚡ Test Key</button>
            <button class="btn btn-secondary btn-sm" id="s-fetch">↻ Load Models</button>
          </div>
          <div id="s-test-msg"></div>
        </div>

        <div class="card">
          <div class="field-label">Coach Persona</div>
          ${Object.entries(PERSONAS).map(([id, p]) => `
            <div class="persona-item ${state.persona === id ? 'active' : ''}" data-persona="${id}">
              <div class="persona-title">${p.label}</div>
              <div class="persona-desc">${p.desc}</div>
            </div>
          `).join('')}
        </div>

        <div class="card">
          <div class="field-label">Routine & Quiet Hours</div>
          <div class="row-2">
            <div class="field"><label class="field-label">Morning</label><input class="input" id="s-morn" value="${esc(state.routine.morningTime)}" /></div>
            <div class="field"><label class="field-label">Evening</label><input class="input" id="s-eve" value="${esc(state.routine.eveningTime)}" /></div>
          </div>
          <div class="field"><label class="field-label">Study nudges (comma-separated 24h)</label><input class="input" id="s-nudges" value="${esc(state.routine.nudgeTimes.join(', '))}" /></div>
          <div class="row-2">
            <div class="field"><label class="field-label">Quiet start</label><input class="input" id="s-qs" value="${esc(state.routine.quietStart)}" /></div>
            <div class="field"><label class="field-label">Quiet end</label><input class="input" id="s-qe" value="${esc(state.routine.quietEnd)}" /></div>
          </div>
        </div>

        <div class="card">
          <div class="field-label">Notifications (${esc(perm)})</div>
          <p class="field-hint" style="margin:0 0 10px;">On iPhone, tap <b>Share → Add to Home Screen</b> in Safari first, then open vyo from your Home Screen and tap Enable Alerts (iOS 16.4+).</p>
          <div class="row-2">
            <button class="btn btn-soft btn-sm" id="s-notif">Enable Alerts</button>
            <button class="btn btn-secondary btn-sm" id="s-ping">Test Alert (3s)</button>
          </div>
          <button class="btn btn-secondary btn-full btn-sm" id="s-ics" style="margin-top:8px;">📅 Export Reminders to iOS Calendar (.ics)</button>
        </div>

        <button class="btn btn-primary btn-full" id="s-save">Save & Refresh Plan</button>
        <div class="field-hint" style="text-align:center;margin-top:10px;">Usage today: ${state.usage.dateKey === todayKey() ? state.usage.calls : 0} calls · ${state.usage.dateKey === todayKey() ? state.usage.tokens : 0} tokens</div>
      `, (el) => {
        el.querySelector('#m-close').onclick = closeModal;
        el.querySelectorAll('#s-prov .seg-btn').forEach((b) => {
          b.onclick = () => {
            apiKeys[prov] = el.querySelector('#s-key').value.trim();
            saveKeys();
            prov = b.dataset.p;
            renderSheet();
          };
        });
        el.querySelectorAll('.persona-item').forEach((p) => {
          p.onclick = () => {
            state.persona = p.dataset.persona;
            renderSheet();
          };
        });
        el.querySelector('#s-test').onclick = async () => {
          const k = el.querySelector('#s-key').value.trim();
          const u = el.querySelector('#s-url')?.value.trim() || cfg.baseUrl;
          const m = el.querySelector('#s-model').value.trim() || cfg.model;
          const box = el.querySelector('#s-test-msg');
          box.innerHTML = `<div class="status-msg status-warn">Testing…</div>`;
          const res = await testConnection(prov, u, k, m);
          box.innerHTML = `<div class="status-msg ${res.ok ? 'status-ok' : 'status-err'}">${esc(res.message)}</div>`;
        };
        el.querySelector('#s-fetch').onclick = async () => {
          const k = el.querySelector('#s-key').value.trim();
          const u = el.querySelector('#s-url')?.value.trim() || cfg.baseUrl;
          const box = el.querySelector('#s-test-msg');
          box.innerHTML = `<div class="status-msg status-warn">Loading live models…</div>`;
          try {
            const list = await fetchLiveModels(prov, u, k);
            const dl = el.querySelector('#model-presets');
            dl.innerHTML = list.slice(0, 100).map((m) => `<option value="${esc(m)}">`).join('');
            box.innerHTML = `<div class="status-msg status-ok">Loaded ${list.length} models into the Model ID dropdown!</div>`;
          } catch (err) {
            box.innerHTML = `<div class="status-msg status-err">${esc(err.message)}</div>`;
          }
        };
        el.querySelector('#s-notif').onclick = () => requestNotifPermission();
        el.querySelector('#s-ping').onclick = async () => {
          const ok = await requestNotifPermission();
          if (ok) setTimeout(() => fireNotification('vyo is ready ✨', 'Your reminders will show up just like this.'), 3000);
          toast(ok ? 'Test alert firing in 3 seconds!' : 'Allow notifications first.');
        };
        el.querySelector('#s-ics').onclick = exportCalendarICS;
        el.querySelector('#s-save').onclick = async () => {
          apiKeys[prov] = el.querySelector('#s-key').value.trim();
          saveKeys();
          state.activeProvider = prov;
          state.providers[prov] = {
            baseUrl: el.querySelector('#s-url')?.value.trim() || PROVIDERS[prov].baseUrl,
            model: el.querySelector('#s-model').value.trim() || PROVIDERS[prov].defaultModel,
          };
          state.routine.morningTime = el.querySelector('#s-morn').value.trim() || '08:30';
          state.routine.eveningTime = el.querySelector('#s-eve').value.trim() || '21:00';
          state.routine.nudgeTimes = el.querySelector('#s-nudges').value.split(',').map((t) => t.trim()).filter(Boolean);
          state.routine.quietStart = el.querySelector('#s-qs').value.trim() || '22:30';
          state.routine.quietEnd = el.querySelector('#s-qe').value.trim() || '07:30';
          saveState();
          closeModal();
          await regeneratePlan();
        };
      });
    };
    renderSheet();
  }

  // --- Screens ---
  function renderOnboarding(root) {
    const prov = state.activeProvider;
    const cfg = state.providers[prov];
    root.innerHTML = `
      <div class="brand-row">
        <img src="./icon-192.png" class="brand-icon" alt="vyo" />
        <div style="flex:1">
          <div style="font-size:24px;font-weight:800;letter-spacing:-0.6px;">vyo</div>
          <div style="font-size:13px;color:var(--text-secondary);">Proactive AI study & habit coach</div>
        </div>
        <span class="badge badge-accent">Step ${onboardingStep} of 2</span>
      </div>
      <div class="step-bars">
        <div class="step-bar done"></div>
        <div class="step-bar ${onboardingStep >= 2 ? 'done' : ''}"></div>
      </div>
      ${onboardingStep === 1 ? `
        <div class="card">
          <h2 style="margin:0;font-size:20px;">Connect your AI key</h2>
          <p class="field-hint" style="margin:6px 0 14px;">Stored strictly on this device. Works with OpenRouter (:free models) & NVIDIA NIM.</p>
          <div class="segmented" id="ob-prov">
            <button class="seg-btn ${prov === 'openrouter' ? 'active' : ''}" data-p="openrouter">OpenRouter</button>
            <button class="seg-btn ${prov === 'nvidia' ? 'active' : ''}" data-p="nvidia">NVIDIA NIM</button>
            <button class="seg-btn ${prov === 'custom' ? 'active' : ''}" data-p="custom">Custom</button>
          </div>
          <div class="field">
            <label class="field-label">${PROVIDERS[prov].label} API Key</label>
            <input class="input" id="ob-key" type="password" placeholder="${PROVIDERS[prov].placeholder}" value="${esc(apiKeys[prov] || '')}" />
          </div>
          <div class="field">
            <label class="field-label">Model ID</label>
            <input class="input" id="ob-model" value="${esc(cfg.model)}" />
          </div>
          <div id="ob-msg"></div>
          <div class="row-2" style="margin-top:12px;">
            <button class="btn btn-soft" id="ob-test">⚡ Test</button>
            <button class="btn btn-primary" id="ob-next">Continue →</button>
          </div>
        </div>
      ` : `
        <div class="card">
          <h2 style="margin:0;font-size:20px;">Quick setup</h2>
          <div class="field" style="margin-top:12px;">
            <label class="field-label">Your name (optional)</label>
            <input class="input" id="ob-name" placeholder="First name" value="${esc(state.userName)}" />
          </div>
          <div class="field">
            <label class="field-label">First study goal or exam</label>
            <input class="input" id="ob-goal" placeholder="e.g. Organic Chemistry Midterm" />
          </div>
          <p class="field-hint" style="margin-bottom:14px;">Tip: In Safari, tap <b>Share → Add to Home Screen</b> so vyo can send iOS notifications.</p>
          <div class="row-2">
            <button class="btn btn-secondary" id="ob-back">← Back</button>
            <button class="btn btn-primary" id="ob-finish">✨ Start vyo</button>
          </div>
        </div>
      `}
    `;

    if (onboardingStep === 1) {
      root.querySelectorAll('#ob-prov .seg-btn').forEach((b) => {
        b.onclick = () => {
          apiKeys[prov] = root.querySelector('#ob-key').value.trim();
          saveKeys();
          state.activeProvider = b.dataset.p;
          saveState();
          render();
        };
      });
      root.querySelector('#ob-test').onclick = async () => {
        const k = root.querySelector('#ob-key').value.trim();
        const m = root.querySelector('#ob-model').value.trim();
        const msg = root.querySelector('#ob-msg');
        msg.innerHTML = `<div class="status-msg status-warn">Testing connection…</div>`;
        const res = await testConnection(prov, cfg.baseUrl, k, m);
        msg.innerHTML = `<div class="status-msg ${res.ok ? 'status-ok' : 'status-err'}">${esc(res.message)}</div>`;
      };
      root.querySelector('#ob-next').onclick = () => {
        apiKeys[prov] = root.querySelector('#ob-key').value.trim();
        saveKeys();
        state.providers[prov].model = root.querySelector('#ob-model').value.trim() || cfg.model;
        saveState();
        onboardingStep = 2;
        render();
      };
    } else {
      root.querySelector('#ob-back').onclick = () => { onboardingStep = 1; render(); };
      root.querySelector('#ob-finish').onclick = async () => {
        state.userName = root.querySelector('#ob-name').value.trim();
        const gTitle = root.querySelector('#ob-goal').value.trim();
        if (gTitle) {
          state.goals.push({
            id: makeId(),
            title: gTitle,
            kind: 'study',
            targetMinutesPerWeek: 180,
            priority: 'high',
            examDate: '',
            color: GOAL_COLORS[0],
          });
        }
        state.onboardingComplete = true;
        saveState();
        if (notifSupported() && Notification.permission === 'default') {
          requestNotifPermission();
        }
        await regeneratePlan();
      };
    }
  }

  function reminderCardHtml(r, featured = false) {
    return `
      <div class="card ${featured ? 'card-featured' : ''}">
        <div class="rem-top">
          <div class="rem-badges">
            <span class="badge ${r.source === 'ai' ? 'badge-accent' : 'badge-muted'}">${r.source === 'ai' ? '✦ AI Plan' : 'Fallback'}</span>
            ${r.goalTitle ? `<span class="badge badge-muted">${esc(r.goalTitle)}</span>` : ''}
          </div>
          <span class="rem-rel">${formatRel(r.scheduledFor)}</span>
        </div>
        <div class="rem-title">${esc(r.title)}</div>
        <div class="rem-body">${esc(r.body)}</div>
        <div class="rem-meta">${formatShortTime(r.scheduledFor)} · ${r.suggestedMinutes || 25}m suggested</div>
        <div class="rem-actions">
          <button class="btn btn-soft btn-sm" data-act="focus" data-id="${r.id}">▶ Focus ${r.suggestedMinutes || 25}m</button>
          <button class="btn btn-secondary btn-sm" data-act="done" data-id="${r.id}">✓ Done</button>
          <button class="btn btn-secondary btn-sm" data-act="snooze" data-id="${r.id}">+15m</button>
          <button class="btn btn-secondary btn-sm" data-act="chat" data-id="${r.id}">Chat</button>
        </div>
      </div>
    `;
  }

  function renderToday(root) {
    const upcoming = getUpcomingReminders();
    const next = upcoming[0];
    const later = upcoming.slice(1, 5);
    const goals = getGoalsWithStats();
    const hasKey = Boolean((apiKeys[state.activeProvider] || '').trim());
    const notifPerm = notifSupported() ? Notification.permission : 'unsupported';
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

    root.innerHTML = `
      <div class="screen-header">
        <div>
          <div class="greeting">${greet}${state.userName ? `, ${esc(state.userName)}` : ''}</div>
          <h1 class="screen-title">Today with vyo</h1>
        </div>
        <button class="icon-btn" id="btn-settings" aria-label="Settings">⚙</button>
      </div>

      ${!hasKey ? `<div class="banner banner-accent" id="b-key"><span>Add your OpenRouter or NVIDIA NIM key to unlock AI reminders.</span><span>›</span></div>` : ''}
      ${notifPerm !== 'granted' ? `<div class="banner banner-warning" id="b-notif"><span>Tap to enable notifications (works in Home Screen PWA on iOS 16.4+).</span><span>›</span></div>` : ''}

      <div class="stats-grid">
        <div class="stat-tile"><div class="stat-icon">🔥</div><div class="stat-value">${getOverallStreak()}d</div><div class="stat-label">Streak</div></div>
        <div class="stat-tile"><div class="stat-icon">⏱</div><div class="stat-value">${getTodayFocusMinutes()}m</div><div class="stat-label">Focused</div></div>
        <div class="stat-tile"><div class="stat-icon">✦</div><div class="stat-value">${upcoming.length}</div><div class="stat-label">Queued</div></div>
      </div>

      <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;">
        <div>
          <div style="font-size:14px;font-weight:700;">${state.routine.planHorizonHours}h proactive queue</div>
          <div style="font-size:12px;color:var(--text-secondary);">${state.lastPlanSource === 'ai' ? 'AI personalized' : 'Fallback templates'} · ${upcoming.length} upcoming</div>
        </div>
        <button class="btn btn-soft btn-sm" id="btn-refresh" ${isGenerating ? 'disabled' : ''}>${isGenerating ? 'Refreshing…' : '↻ Refresh'}</button>
      </div>

      <div class="section-header">
        <span class="section-title">Up next</span>
        <button class="section-action" id="btn-ics">Export .ics</button>
      </div>
      ${next ? reminderCardHtml(next, true) : `<div class="card" style="text-align:center;padding:24px;"><div style="font-weight:700;">No reminders scheduled</div><div class="field-hint" style="margin:6px 0 12px;">Tap Refresh to generate your next 48-hour queue.</div><button class="btn btn-primary btn-sm" id="btn-gen-empty">Generate Plan</button></div>`}

      ${goals.length ? `
        <div class="section-header"><span class="section-title">Today's check-ins</span><button class="section-action" id="btn-manage-goals">Manage</button></div>
        ${goals.slice(0, 4).map((g) => {
          const pct = Math.min(100, Math.round((g.minutesThisWeek / (g.targetMinutesPerWeek || 1)) * 100));
          return `
            <div class="card goal-row" style="padding:12px 14px;">
              <div class="goal-bar-dot" style="background:${g.color};"></div>
              <div style="flex:1;min-width:0;">
                <div style="font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(g.title)}</div>
                <div style="font-size:12px;color:var(--text-secondary);">${g.minutesThisWeek}/${g.targetMinutesPerWeek}m wk · ${g.streakDays}d streak</div>
                <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${g.color};"></div></div>
              </div>
              <button class="btn btn-success btn-sm" data-checkin="${g.id}">✓</button>
            </div>
          `;
        }).join('')}
      ` : ''}

      ${later.length ? `<div class="section-header"><span class="section-title">Coming up later</span></div>${later.map((r) => reminderCardHtml(r)).join('')}` : ''}
    `;

    root.querySelector('#btn-settings').onclick = openSettingsModal;
    const bKey = root.querySelector('#b-key'); if (bKey) bKey.onclick = openSettingsModal;
    const bNotif = root.querySelector('#b-notif'); if (bNotif) bNotif.onclick = requestNotifPermission;
    root.querySelector('#btn-refresh').onclick = regeneratePlan;
    root.querySelector('#btn-ics').onclick = exportCalendarICS;
    const genEmpty = root.querySelector('#btn-gen-empty'); if (genEmpty) genEmpty.onclick = regeneratePlan;
    const mg = root.querySelector('#btn-manage-goals'); if (mg) mg.onclick = () => { activeTab = 'goals'; render(); };

    root.querySelectorAll('[data-checkin]').forEach((b) => {
      b.onclick = () => {
        const g = state.goals.find((x) => x.id === b.dataset.checkin);
        if (!g) return;
        state.checkins.unshift({ id: makeId(), goalId: g.id, dateKey: todayKey(), status: 'done', minutes: g.kind === 'habit' ? 10 : 25, createdAt: new Date().toISOString() });
        saveState();
        toast(`Logged ${g.title}!`);
        render();
      };
    });

    root.querySelectorAll('[data-act]').forEach((b) => {
      b.onclick = () => {
        const r = state.reminders.find((x) => x.id === b.dataset.id);
        if (!r) return;
        const act = b.dataset.act;
        if (act === 'done') {
          r.status = 'done';
          if (r.goalId) state.checkins.unshift({ id: makeId(), goalId: r.goalId, dateKey: todayKey(), status: 'done', minutes: r.suggestedMinutes || 15, createdAt: new Date().toISOString() });
          saveState(); toast('Marked done!'); render();
        } else if (act === 'snooze') {
          r.scheduledFor = new Date(Date.now() + 15 * 60000).toISOString();
          r.status = 'snoozed';
          saveState(); toast('Snoozed 15 min'); render();
        } else if (act === 'focus') {
          startTimer({ goalId: r.goalId, goalTitle: r.goalTitle || r.title, minutes: r.suggestedMinutes || 25, mode: 'focus', navigate: true });
        } else if (act === 'chat') {
          coachContext = { label: r.goalTitle || r.title, detail: r.body };
          activeTab = 'coach';
          render();
        }
      };
    });
  }

  function renderGoals(root) {
    const all = getGoalsWithStats();
    const list = goalFilter === 'all' ? all : all.filter((g) => g.kind === goalFilter);
    root.innerHTML = `
      <div class="screen-header">
        <div>
          <h1 class="screen-title">Goals & Habits</h1>
          <div class="screen-subtitle">vyo builds reminders around these</div>
        </div>
        <button class="btn btn-primary btn-sm" id="btn-add-goal">+ Add</button>
      </div>
      <div class="segmented">
        <button class="seg-btn ${goalFilter === 'all' ? 'active' : ''}" data-f="all">All (${all.length})</button>
        <button class="seg-btn ${goalFilter === 'study' ? 'active' : ''}" data-f="study">Study</button>
        <button class="seg-btn ${goalFilter === 'habit' ? 'active' : ''}" data-f="habit">Habits</button>
      </div>
      ${list.length ? list.map((g) => {
        const pct = Math.min(100, Math.round((g.minutesThisWeek / (g.targetMinutesPerWeek || 1)) * 100));
        const exam = daysUntil(g.examDate);
        return `
          <div class="card">
            <div class="goal-row" data-edit="${g.id}" style="cursor:pointer;">
              <div class="goal-bar-dot" style="background:${g.color};"></div>
              <div style="flex:1">
                <div style="font-size:16px;font-weight:700;">${esc(g.title)}</div>
                <div style="font-size:12px;color:var(--text-secondary);">${g.kind === 'study' ? 'Study goal' : 'Daily habit'} · ${g.streakDays}d streak</div>
              </div>
              <span style="color:var(--text-tertiary);">✎</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
              <span class="badge ${g.priority === 'high' ? 'badge-danger' : g.priority === 'medium' ? 'badge-warning' : 'badge-muted'}">${g.priority.toUpperCase()}</span>
              ${exam !== null && exam >= 0 ? `<span class="badge badge-accent">${exam === 0 ? 'Exam today!' : `Exam in ${exam}d`}</span>` : ''}
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-top:10px;color:var(--text-secondary);">
              <span>This week</span><strong style="color:var(--text);">${g.minutesThisWeek} / ${g.targetMinutesPerWeek}m (${pct}%)</strong>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${g.color};"></div></div>
            <div class="rem-actions">
              <button class="btn btn-soft btn-sm" data-gf="focus" data-id="${g.id}">▶ Focus</button>
              <button class="btn btn-success btn-sm" data-gf="done" data-id="${g.id}">✓ Done</button>
              <button class="btn btn-secondary btn-sm" data-gf="chat" data-id="${g.id}">Ask</button>
            </div>
          </div>
        `;
      }).join('') : `<div class="card" style="text-align:center;padding:28px;"><div style="font-weight:700;">No goals yet</div><div class="field-hint" style="margin:6px 0 12px;">Add a study subject or daily habit to get started.</div><button class="btn btn-primary btn-sm" id="btn-empty-goal">Create First Goal</button></div>`}
    `;

    root.querySelector('#btn-add-goal').onclick = () => openGoalModal();
    const eg = root.querySelector('#btn-empty-goal'); if (eg) eg.onclick = () => openGoalModal();
    root.querySelectorAll('.seg-btn').forEach((b) => { b.onclick = () => { goalFilter = b.dataset.f; render(); }; });
    root.querySelectorAll('[data-edit]').forEach((el) => { el.onclick = () => openGoalModal(state.goals.find((g) => g.id === el.dataset.edit)); });
    root.querySelectorAll('[data-gf]').forEach((b) => {
      b.onclick = () => {
        const g = state.goals.find((x) => x.id === b.dataset.id);
        if (!g) return;
        if (b.dataset.gf === 'focus') startTimer({ goalId: g.id, goalTitle: g.title, minutes: g.kind === 'habit' ? 10 : 25, mode: 'focus', navigate: true });
        if (b.dataset.gf === 'done') {
          state.checkins.unshift({ id: makeId(), goalId: g.id, dateKey: todayKey(), status: 'done', minutes: g.kind === 'habit' ? 10 : 25, createdAt: new Date().toISOString() });
          saveState(); toast(`Logged ${g.title}`); render();
        }
        if (b.dataset.gf === 'chat') { coachContext = { label: g.title, detail: `${g.kind} goal` }; activeTab = 'coach'; render(); }
      };
    });
  }

  function renderFocus(root) {
    const pct = timer.totalSeconds > 0 ? Math.round((1 - timer.remainingSeconds / timer.totalSeconds) * 100) : 0;
    const presets = timer.mode === 'focus' ? [15, 25, 45, 60] : [5, 10, 15];
    const recent = state.sessions.filter((s) => s.mode === 'focus').slice(0, 5);

    root.innerHTML = `
      <div class="screen-header">
        <div>
          <h1 class="screen-title">Focus</h1>
          <div class="screen-subtitle">Today: ${getTodayFocusMinutes()}m logged</div>
        </div>
      </div>
      <div class="segmented">
        <button class="seg-btn ${timer.mode === 'focus' ? 'active' : ''}" data-m="focus">Focus Session</button>
        <button class="seg-btn ${timer.mode === 'break' ? 'active' : ''}" data-m="break">Break</button>
      </div>
      <div class="card timer-card">
        <div class="timer-ring ${timer.mode === 'break' ? 'break' : ''}">
          <div class="timer-inner">
            <div class="timer-mode">${timer.mode.toUpperCase()}</div>
            <div class="timer-clock">${formatClock(timer.remainingSeconds)}</div>
            <div class="timer-goal">${esc(timer.goalTitle || 'Unlinked session')}</div>
          </div>
        </div>
        <div class="progress-track" style="width:100%;">
          <div class="progress-fill" id="timer-fill" style="width:${pct}%;background:${timer.mode === 'break' ? 'var(--success)' : 'var(--accent)'};"></div>
        </div>
        <div class="chip-row">
          ${presets.map((m) => `<button class="chip ${Math.round(timer.totalSeconds / 60) === m ? 'active' : ''}" data-pm="${m}">${m}m</button>`).join('')}
        </div>
        <div class="row-2" style="width:100%;">
          <button class="btn btn-primary" id="t-toggle">${timer.running ? '⏸ Pause' : '▶ Start'}</button>
          <button class="btn btn-secondary" id="t-reset">Reset</button>
        </div>
        ${timer.mode === 'focus' ? `<button class="btn btn-soft btn-full btn-sm" id="t-finish" style="margin-top:8px;">✓ Finish & Log Now</button>` : ''}
      </div>

      ${state.goals.length ? `
        <div class="section-header"><span class="section-title">Link to a goal</span></div>
        <div class="chip-row" style="justify-content:flex-start;">
          ${state.goals.map((g) => `<button class="chip ${timer.goalId === g.id ? 'active' : ''}" data-lg="${g.id}">${esc(g.title)}</button>`).join('')}
        </div>
      ` : ''}

      ${recent.length ? `
        <div class="section-header"><span class="section-title">Recent sessions</span></div>
        ${recent.map((s) => `<div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;"><div><div style="font-size:14px;font-weight:600;">${esc(s.goalTitle || 'Focus Session')}</div><div style="font-size:12px;color:var(--text-secondary);">${formatShortTime(s.completedAt)}</div></div><strong style="color:var(--accent);">${s.durationMinutes}m</strong></div>`).join('')}
      ` : ''}
    `;

    root.querySelectorAll('.seg-btn').forEach((b) => {
      b.onclick = () => {
        clearInterval(timerInterval);
        timer.running = false;
        timer.mode = b.dataset.m;
        const mins = timer.mode === 'focus' ? state.focusMinutes : state.shortBreakMinutes;
        timer.totalSeconds = mins * 60;
        timer.remainingSeconds = mins * 60;
        render();
      };
    });
    root.querySelectorAll('[data-pm]').forEach((b) => {
      b.onclick = () => {
        clearInterval(timerInterval);
        timer.running = false;
        timer.totalSeconds = +b.dataset.pm * 60;
        timer.remainingSeconds = timer.totalSeconds;
        render();
      };
    });
    root.querySelector('#t-toggle').onclick = () => {
      if (timer.running) {
        clearInterval(timerInterval);
        timer.running = false;
        timer.endAt = null;
        render();
      } else {
        startTimer();
      }
    };
    root.querySelector('#t-reset').onclick = () => {
      clearInterval(timerInterval);
      timer.running = false;
      timer.remainingSeconds = timer.totalSeconds;
      render();
    };
    const fin = root.querySelector('#t-finish'); if (fin) fin.onclick = finishTimer;
    root.querySelectorAll('[data-lg]').forEach((b) => {
      b.onclick = () => {
        const g = state.goals.find((x) => x.id === b.dataset.lg);
        if (g) { timer.goalId = g.id; timer.goalTitle = g.title; render(); }
      };
    });
  }

  function renderCoach(root) {
    const prompts = ['What should I study right now?', 'Quiz me on my top goal', 'Schedule a reminder in 30 min'];
    root.innerHTML = `
      <div class="chat-wrap">
        <div class="screen-header" style="margin-bottom:8px;">
          <div>
            <div style="font-size:22px;font-weight:800;">vyo Coach</div>
            <div class="screen-subtitle">${PERSONAS[state.persona].label} · ${PROVIDERS[state.activeProvider].label}</div>
          </div>
          <div style="display:flex;gap:6px;">
            ${state.chat.length ? `<button class="icon-btn" id="c-clear" aria-label="Clear chat">🗑</button>` : ''}
            <button class="icon-btn" id="c-settings" aria-label="Settings">⚙</button>
          </div>
        </div>

        <div class="chat-messages">
          ${state.chat.length === 0 ? `
            <div style="text-align:center;margin:auto 0;padding:24px 8px;">
              <div style="font-size:34px;">✦</div>
              <div style="font-size:18px;font-weight:700;margin-top:8px;">Ask vyo anything</div>
              <div class="field-hint" style="margin:6px 0 16px;">Tutoring, quick study plans, or ask vyo to create a goal, reschedule a reminder, or start a timer.</div>
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${prompts.map((p) => `<button class="btn btn-secondary btn-full" data-qp="${esc(p)}" style="font-weight:500;">${esc(p)}</button>`).join('')}
              </div>
            </div>
          ` : state.chat.map((m) => `
            <div class="msg ${m.role === 'user' ? 'msg-user' : 'msg-assistant'}">${m.context ? `<div class="badge badge-accent" style="margin-bottom:4px;">Re: ${esc(m.context)}</div><br/>` : ''}${esc(m.content)}</div>
            ${(m.actions || []).map((a) => `
              <div class="action-card">
                <div class="action-title">⚡ ${esc(a.label)}</div>
                ${a.summary ? `<div class="action-sum">${esc(a.summary)}</div>` : ''}
                ${a.status === 'pending' ? `<button class="btn btn-primary btn-sm" style="margin-top:8px;" data-ap="${m.id}|${a.id}">Apply</button>` : `<span class="badge badge-success" style="margin-top:6px;">${a.status}</span>`}
              </div>
            `).join('')}
          `).join('')}
          ${isSendingChat ? `<div class="msg msg-assistant" style="color:var(--text-secondary);">Thinking…</div>` : ''}
          ${chatError ? `<div class="status-msg status-err">${esc(chatError)}</div>` : ''}
        </div>

        ${coachContext ? `<div style="margin-bottom:6px;"><span class="badge badge-accent">Re: ${esc(coachContext.label)} <button id="c-rmctx" style="border:none;background:none;color:inherit;font-weight:700;cursor:pointer;">×</button></span></div>` : ''}
        <div class="chat-composer">
          <textarea class="chat-input" id="c-input" rows="1" placeholder="Ask vyo or plan a session…"></textarea>
          <button class="send-btn" id="c-send" ${isSendingChat ? 'disabled' : ''}>↑</button>
        </div>
      </div>
    `;

    root.querySelector('#c-settings').onclick = openSettingsModal;
    const clr = root.querySelector('#c-clear'); if (clr) clr.onclick = () => { state.chat = []; saveState(); render(); };
    const rmc = root.querySelector('#c-rmctx'); if (rmc) rmc.onclick = () => { coachContext = null; render(); };
    root.querySelectorAll('[data-qp]').forEach((b) => { b.onclick = () => sendCoachMessage(b.dataset.qp); });
    root.querySelectorAll('[data-ap]').forEach((b) => { b.onclick = () => { const [mid, aid] = b.dataset.ap.split('|'); applyCoachAction(mid, aid); }; });
    const input = root.querySelector('#c-input');
    root.querySelector('#c-send').onclick = () => { sendCoachMessage(input.value); input.value = ''; };
    input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendCoachMessage(input.value); input.value = ''; } };
    const box = root.querySelector('.chat-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  function render() {
    const main = document.getElementById('main-content');
    const tabBar = document.getElementById('tab-bar');
    if (!state.onboardingComplete) {
      tabBar.classList.add('hidden');
      renderOnboarding(main);
      return;
    }
    tabBar.classList.remove('hidden');
    tabBar.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === activeTab);
    });
    if (activeTab === 'today') renderToday(main);
    else if (activeTab === 'goals') renderGoals(main);
    else if (activeTab === 'focus') renderFocus(main);
    else renderCoach(main);
  }

  // --- Boot ---
  document.querySelectorAll('#tab-bar .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      render();
    });
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then((reg) => { swReg = reg; }).catch(() => {});
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'NOTIFICATION_ACTION') {
        activeTab = 'today';
        render();
      }
    });
  }

  setInterval(checkDueReminders, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkDueReminders();
      tickTimer();
    }
  });

  render();
  checkDueReminders();
})();
