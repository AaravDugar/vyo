import * as SQLite from 'expo-sqlite';
import {
  AppSettings,
  ChatMessage,
  CheckInLog,
  CoachAction,
  DailyUsage,
  FocusSession,
  Goal,
  GoalKind,
  GoalPriority,
  GoalWithStats,
  ProviderId,
  Reminder,
  ReminderSlot,
  ReminderStatus,
  UsageSummary,
} from '../types';
import { DEFAULT_SETTINGS } from '../constants/presets';
import { computeStreakDays, getDateKey, getStartOfWeekKey } from '../utils/time';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('vyo.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS goals (
          id TEXT PRIMARY KEY NOT NULL,
          title TEXT NOT NULL,
          kind TEXT NOT NULL,
          subject TEXT,
          notes TEXT,
          targetMinutesPerWeek INTEGER NOT NULL DEFAULT 120,
          examDate TEXT,
          priority TEXT NOT NULL DEFAULT 'medium',
          color TEXT NOT NULL DEFAULT '#5B5BD6',
          archived INTEGER NOT NULL DEFAULT 0,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS checkins (
          id TEXT PRIMARY KEY NOT NULL,
          goalId TEXT NOT NULL,
          dateKey TEXT NOT NULL,
          status TEXT NOT NULL,
          minutes INTEGER NOT NULL DEFAULT 0,
          source TEXT NOT NULL DEFAULT 'manual',
          createdAt TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS reminders (
          id TEXT PRIMARY KEY NOT NULL,
          notificationId TEXT,
          goalId TEXT,
          goalTitle TEXT,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          scheduledFor TEXT NOT NULL,
          slot TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'scheduled',
          source TEXT NOT NULL DEFAULT 'template',
          suggestedMinutes INTEGER NOT NULL DEFAULT 25,
          createdAt TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS focus_sessions (
          id TEXT PRIMARY KEY NOT NULL,
          goalId TEXT,
          goalTitle TEXT,
          durationMinutes INTEGER NOT NULL,
          completedAt TEXT NOT NULL,
          mode TEXT NOT NULL DEFAULT 'focus'
        );
        CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          contextLabel TEXT,
          actionsJson TEXT,
          providerUsed TEXT,
          modelUsed TEXT,
          createdAt TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS daily_usage (
          dateKey TEXT PRIMARY KEY NOT NULL,
          calls INTEGER NOT NULL DEFAULT 0,
          promptTokens INTEGER NOT NULL DEFAULT 0,
          completionTokens INTEGER NOT NULL DEFAULT 0
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

export async function loadSettings(): Promise<AppSettings> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    ['app_settings'],
  );
  if (!row?.value) return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(row.value) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      providers: {
        openrouter: {
          ...DEFAULT_SETTINGS.providers.openrouter,
          ...(parsed.providers?.openrouter ?? {}),
        },
        nvidia: {
          ...DEFAULT_SETTINGS.providers.nvidia,
          ...(parsed.providers?.nvidia ?? {}),
        },
        custom: {
          ...DEFAULT_SETTINGS.providers.custom,
          ...(parsed.providers?.custom ?? {}),
        },
      },
      routine: {
        ...DEFAULT_SETTINGS.routine,
        ...(parsed.routine ?? {}),
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    ['app_settings', JSON.stringify(settings)],
  );
}

// --- Goals ---

export async function listGoals(includeArchived = false): Promise<Goal[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    includeArchived
      ? 'SELECT * FROM goals ORDER BY archived ASC, createdAt DESC'
      : 'SELECT * FROM goals WHERE archived = 0 ORDER BY createdAt DESC',
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    kind: r.kind as GoalKind,
    subject: r.subject ?? undefined,
    notes: r.notes ?? undefined,
    targetMinutesPerWeek: Number(r.targetMinutesPerWeek) || 0,
    examDate: r.examDate ?? undefined,
    priority: (r.priority as GoalPriority) || 'medium',
    color: r.color || '#5B5BD6',
    archived: Boolean(r.archived),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

export async function listGoalsWithStats(): Promise<GoalWithStats[]> {
  const db = await getDb();
  const goals = await listGoals(false);
  const weekStart = getStartOfWeekKey();
  const checkins = await db.getAllAsync<CheckInLog>(
    'SELECT * FROM checkins ORDER BY createdAt DESC',
  );

  const byGoal = new Map<string, CheckInLog[]>();
  for (const c of checkins) {
    const arr = byGoal.get(c.goalId) ?? [];
    arr.push(c);
    byGoal.set(c.goalId, arr);
  }

  return goals.map((g) => {
    const logs = byGoal.get(g.id) ?? [];
    const doneLogs = logs.filter((l) => l.status === 'done');
    const minutesThisWeek = doneLogs
      .filter((l) => l.dateKey >= weekStart)
      .reduce((acc, l) => acc + (Number(l.minutes) || 0), 0);
    const doneDates = doneLogs.map((l) => l.dateKey);
    const streakDays = computeStreakDays(doneDates);
    const lastCompletedDate = doneLogs[0]?.dateKey;

    return {
      ...g,
      minutesThisWeek,
      completedCount: doneLogs.length,
      streakDays,
      lastCompletedDate,
    };
  });
}

export async function upsertGoal(goal: Goal): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO goals (
      id, title, kind, subject, notes, targetMinutesPerWeek, examDate, priority, color, archived, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      goal.id,
      goal.title,
      goal.kind,
      goal.subject ?? null,
      goal.notes ?? null,
      goal.targetMinutesPerWeek,
      goal.examDate ?? null,
      goal.priority,
      goal.color,
      goal.archived ? 1 : 0,
      goal.createdAt,
      goal.updatedAt,
    ],
  );
}

export async function deleteGoal(goalId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM goals WHERE id = ?', [goalId]);
  await db.runAsync('DELETE FROM checkins WHERE goalId = ?', [goalId]);
}

// --- Check-ins ---

export async function insertCheckIn(log: CheckInLog): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO checkins (id, goalId, dateKey, status, minutes, source, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [log.id, log.goalId, log.dateKey, log.status, log.minutes, log.source, log.createdAt],
  );
}

export async function listTodayCheckIns(): Promise<CheckInLog[]> {
  const db = await getDb();
  const todayKey = getDateKey();
  return db.getAllAsync<CheckInLog>(
    'SELECT * FROM checkins WHERE dateKey = ? ORDER BY createdAt DESC',
    [todayKey],
  );
}

// --- Reminders ---

export async function listReminders(): Promise<Reminder[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM reminders ORDER BY scheduledFor ASC',
  );
  return rows.map((r) => ({
    id: r.id,
    notificationId: r.notificationId ?? undefined,
    goalId: r.goalId ?? undefined,
    goalTitle: r.goalTitle ?? undefined,
    title: r.title,
    body: r.body,
    scheduledFor: r.scheduledFor,
    slot: r.slot as ReminderSlot,
    status: r.status as ReminderStatus,
    source: r.source as 'ai' | 'template' | 'manual',
    suggestedMinutes: Number(r.suggestedMinutes) || 25,
    createdAt: r.createdAt,
  }));
}

export async function saveReminder(reminder: Reminder): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO reminders (
      id, notificationId, goalId, goalTitle, title, body, scheduledFor, slot, status, source, suggestedMinutes, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      reminder.id,
      reminder.notificationId ?? null,
      reminder.goalId ?? null,
      reminder.goalTitle ?? null,
      reminder.title,
      reminder.body,
      reminder.scheduledFor,
      reminder.slot,
      reminder.status,
      reminder.source,
      reminder.suggestedMinutes,
      reminder.createdAt,
    ],
  );
}

export async function updateReminderStatus(
  id: string,
  status: ReminderStatus,
  scheduledFor?: string,
  notificationId?: string,
): Promise<void> {
  const db = await getDb();
  if (scheduledFor !== undefined && notificationId !== undefined) {
    await db.runAsync(
      'UPDATE reminders SET status = ?, scheduledFor = ?, notificationId = ? WHERE id = ?',
      [status, scheduledFor, notificationId, id],
    );
  } else if (scheduledFor !== undefined) {
    await db.runAsync('UPDATE reminders SET status = ?, scheduledFor = ? WHERE id = ?', [
      status,
      scheduledFor,
      id,
    ]);
  } else {
    await db.runAsync('UPDATE reminders SET status = ? WHERE id = ?', [status, id]);
  }
}

export async function clearFutureScheduledReminders(): Promise<Reminder[]> {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const toClear = await db.getAllAsync<any>(
    `SELECT * FROM reminders WHERE status IN ('scheduled', 'snoozed') AND scheduledFor > ?`,
    [nowIso],
  );
  await db.runAsync(
    `DELETE FROM reminders WHERE status IN ('scheduled', 'snoozed') AND scheduledFor > ?`,
    [nowIso],
  );
  return toClear.map((r) => ({
    ...r,
    notificationId: r.notificationId ?? undefined,
  }));
}

export async function deleteOldReminders(daysToKeep = 14): Promise<void> {
  const db = await getDb();
  const cutoff = new Date(Date.now() - daysToKeep * 24 * 60 * 60 * 1000).toISOString();
  await db.runAsync('DELETE FROM reminders WHERE scheduledFor < ?', [cutoff]);
}

// --- Focus Sessions ---

export async function insertFocusSession(session: FocusSession): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO focus_sessions (id, goalId, goalTitle, durationMinutes, completedAt, mode)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      session.id,
      session.goalId ?? null,
      session.goalTitle ?? null,
      session.durationMinutes,
      session.completedAt,
      session.mode,
    ],
  );
}

export async function listRecentFocusSessions(limit = 50): Promise<FocusSession[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM focus_sessions ORDER BY completedAt DESC LIMIT ?',
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    goalId: r.goalId ?? undefined,
    goalTitle: r.goalTitle ?? undefined,
    durationMinutes: Number(r.durationMinutes) || 0,
    completedAt: r.completedAt,
    mode: r.mode === 'break' ? 'break' : 'focus',
  }));
}

// --- Chat Messages ---

export async function listChatMessages(limit = 100): Promise<ChatMessage[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM chat_messages ORDER BY createdAt ASC LIMIT ?',
    [limit],
  );
  return rows.map((r) => {
    let actions: CoachAction[] | undefined;
    if (r.actionsJson) {
      try {
        actions = JSON.parse(r.actionsJson);
      } catch {
        actions = undefined;
      }
    }
    return {
      id: r.id,
      role: r.role === 'user' ? 'user' : 'assistant',
      content: r.content,
      contextLabel: r.contextLabel ?? undefined,
      actions,
      providerUsed: (r.providerUsed as ProviderId) ?? undefined,
      modelUsed: r.modelUsed ?? undefined,
      createdAt: r.createdAt,
    };
  });
}

export async function saveChatMessage(msg: ChatMessage): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO chat_messages (
      id, role, content, contextLabel, actionsJson, providerUsed, modelUsed, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      msg.id,
      msg.role,
      msg.content,
      msg.contextLabel ?? null,
      msg.actions ? JSON.stringify(msg.actions) : null,
      msg.providerUsed ?? null,
      msg.modelUsed ?? null,
      msg.createdAt,
    ],
  );
}

export async function clearChatMessages(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM chat_messages');
}

// --- Usage ---

export async function incrementUsage(
  promptTokens: number,
  completionTokens: number,
): Promise<void> {
  const db = await getDb();
  const dateKey = getDateKey();
  await db.runAsync(
    `INSERT INTO daily_usage (dateKey, calls, promptTokens, completionTokens)
     VALUES (?, 1, ?, ?)
     ON CONFLICT(dateKey) DO UPDATE SET
       calls = calls + 1,
       promptTokens = promptTokens + excluded.promptTokens,
       completionTokens = completionTokens + excluded.completionTokens`,
    [dateKey, Math.max(0, Math.round(promptTokens)), Math.max(0, Math.round(completionTokens))],
  );
}

export async function getUsageSummary(): Promise<UsageSummary> {
  const db = await getDb();
  const dateKey = getDateKey();
  const todayRow = await db.getFirstAsync<DailyUsage>(
    'SELECT * FROM daily_usage WHERE dateKey = ?',
    [dateKey],
  );
  const totals = await db.getFirstAsync<{
    totalCalls: number;
    totalPrompt: number;
    totalCompletion: number;
  }>(
    'SELECT COALESCE(SUM(calls), 0) AS totalCalls, COALESCE(SUM(promptTokens), 0) AS totalPrompt, COALESCE(SUM(completionTokens), 0) AS totalCompletion FROM daily_usage',
  );
  return {
    today: todayRow ?? {
      dateKey,
      calls: 0,
      promptTokens: 0,
      completionTokens: 0,
    },
    totalCalls: Number(totals?.totalCalls ?? 0),
    totalTokens: Number(totals?.totalPrompt ?? 0) + Number(totals?.totalCompletion ?? 0),
  };
}

export async function getOverallStreakDays(): Promise<number> {
  const db = await getDb();
  const checkins = await db.getAllAsync<{ dateKey: string }>(
    `SELECT DISTINCT dateKey FROM checkins WHERE status = 'done'`,
  );
  const sessions = await db.getAllAsync<{ completedAt: string }>(
    `SELECT completedAt FROM focus_sessions WHERE mode = 'focus'`,
  );
  const dateKeys = [
    ...checkins.map((c) => c.dateKey),
    ...sessions.map((s) => getDateKey(new Date(s.completedAt))),
  ];
  return computeStreakDays(dateKeys);
}
