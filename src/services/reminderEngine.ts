import { FALLBACK_TEMPLATES } from '../constants/presets';
import {
  AppSettings,
  GoalWithStats,
  Reminder,
  ReminderSlot,
  RoutineWindows,
} from '../types';
import { makeId } from '../utils/id';
import { parseTimeHHMM, shiftOutOfQuietHours } from '../utils/time';
import { generateReminderPlan, PlannedSlot } from './aiClient';
import {
  clearFutureScheduledReminders,
  deleteOldReminders,
  getUsageSummary,
  incrementUsage,
  listGoalsWithStats,
  listRecentFocusSessions,
  listReminders,
  loadSettings,
  saveReminder,
  saveSettings,
} from './db';
import {
  cancelScheduledNotification,
  getNotificationPermissionGranted,
  scheduleReminderNotification,
} from './notifications';
import { getApiKey } from './secureKeys';
import { getDateKey } from '../utils/time';

export function computeTargetSlots(routine: RoutineWindows, now: Date = new Date()): PlannedSlot[] {
  const horizonEnd = new Date(now.getTime() + routine.planHorizonHours * 60 * 60 * 1000);
  const candidates: Array<{ hhmm: string; slot: ReminderSlot }> = [];

  if (routine.morningEnabled) {
    candidates.push({ hhmm: routine.morningTime, slot: 'morning' });
  }
  if (routine.nudgeEnabled) {
    for (const t of routine.nudgeTimes) {
      if (t.trim()) candidates.push({ hhmm: t.trim(), slot: 'nudge' });
    }
  }
  if (routine.eveningEnabled) {
    candidates.push({ hhmm: routine.eveningTime, slot: 'evening' });
  }

  const slots: PlannedSlot[] = [];
  const seenMs = new Set<number>();

  const daysToCheck = Math.ceil(routine.planHorizonHours / 24) + 1;
  for (let d = 0; d < daysToCheck; d++) {
    for (const c of candidates) {
      const { hour, minute } = parseTimeHHMM(c.hhmm);
      const dt = new Date(now);
      dt.setDate(dt.getDate() + d);
      dt.setHours(hour, minute, 0, 0);

      // Must be at least 10 minutes in the future and inside horizon
      if (dt.getTime() <= now.getTime() + 10 * 60 * 1000) continue;
      if (dt.getTime() > horizonEnd.getTime()) continue;

      const adjusted = routine.quietHoursEnabled
        ? shiftOutOfQuietHours(dt, routine.quietStart, routine.quietEnd)
        : dt;

      if (adjusted.getTime() > horizonEnd.getTime()) continue;
      const rounded = Math.round(adjusted.getTime() / 60000) * 60000;
      if (seenMs.has(rounded)) continue;
      seenMs.add(rounded);

      slots.push({
        iso: new Date(rounded).toISOString(),
        slot: c.slot,
      });
    }
  }

  slots.sort((a, b) => new Date(a.iso).getTime() - new Date(b.iso).getTime());
  return slots.slice(0, 12);
}

function buildFallbackReminders(
  slots: PlannedSlot[],
  goals: GoalWithStats[],
): Reminder[] {
  const nowIso = new Date().toISOString();
  const sortedGoals = [...goals].sort((a, b) => {
    const score = (g: GoalWithStats) =>
      (g.priority === 'high' ? 3 : g.priority === 'medium' ? 2 : 1) +
      (g.minutesThisWeek < g.targetMinutesPerWeek ? 2 : 0);
    return score(b) - score(a);
  });

  return slots.map((s, idx) => {
    const goal =
      sortedGoals.length > 0 ? sortedGoals[idx % sortedGoals.length] : undefined;
    const goalLabel = goal?.title ?? 'your top goal';

    const pool =
      goal?.kind === 'habit' && s.slot === 'nudge'
        ? FALLBACK_TEMPLATES.habit
        : s.slot === 'morning'
          ? FALLBACK_TEMPLATES.morning
          : s.slot === 'evening'
            ? FALLBACK_TEMPLATES.evening
            : FALLBACK_TEMPLATES.nudge;

    const tpl = pool[idx % pool.length];
    return {
      id: makeId(),
      goalId: goal?.id,
      goalTitle: goal?.title,
      title: tpl.title.replace(/\{goal\}/g, goalLabel),
      body: tpl.body.replace(/\{goal\}/g, goalLabel),
      scheduledFor: s.iso,
      slot: s.slot,
      status: 'scheduled',
      source: 'template',
      suggestedMinutes: goal?.kind === 'habit' ? 10 : 25,
      createdAt: nowIso,
    };
  });
}

export interface RegeneratePlanResult {
  reminders: Reminder[];
  source: 'ai' | 'template';
  error?: string;
}

export async function regenerateReminderQueue(options?: {
  settingsOverride?: AppSettings;
  forceTemplate?: boolean;
}): Promise<RegeneratePlanResult> {
  const settings = options?.settingsOverride ?? (await loadSettings());
  const goals = await listGoalsWithStats();
  const recentSessions = await listRecentFocusSessions(30);
  const todayKey = getDateKey();
  const todayFocusMinutes = recentSessions
    .filter((s) => s.mode === 'focus' && getDateKey(new Date(s.completedAt)) === todayKey)
    .reduce((sum, s) => sum + s.durationMinutes, 0);

  const slots = computeTargetSlots(settings.routine);
  let draftReminders: Reminder[] = [];
  let source: 'ai' | 'template' = 'template';
  let errorMsg: string | undefined;

  if (!options?.forceTemplate && slots.length > 0) {
    const provider = settings.activeProvider;
    const providerCfg = settings.providers[provider];
    const apiKey = await getApiKey(provider);
    const usage = await getUsageSummary();
    const underCap =
      settings.dailyCallCap === 0 || usage.today.calls < settings.dailyCallCap;

    if (!apiKey) {
      errorMsg = 'No API key saved for active provider—using built-in fallback templates.';
    } else if (!underCap) {
      errorMsg = `Daily cap (${settings.dailyCallCap} calls) reached—using built-in fallback templates.`;
    } else {
      try {
        const result = await generateReminderPlan({
          provider,
          baseUrl: providerCfg.baseUrl,
          apiKey,
          model: providerCfg.model,
          personaId: settings.persona,
          customInstructions: settings.customInstructions,
          userName: settings.userName,
          goals,
          slots,
          todayFocusMinutes,
        });
        await incrementUsage(result.usage.promptTokens, result.usage.completionTokens);
        const nowIso = new Date().toISOString();
        draftReminders = result.items.map((item) => ({
          id: makeId(),
          goalId: item.goalId,
          goalTitle: item.goalTitle,
          title: item.title,
          body: item.body,
          scheduledFor: item.iso,
          slot: item.slot,
          status: 'scheduled',
          source: 'ai',
          suggestedMinutes: item.suggestedMinutes,
          createdAt: nowIso,
        }));
        source = 'ai';
      } catch (err: any) {
        errorMsg = err?.message || 'AI generation failed—using built-in fallback templates.';
      }
    }
  }

  if (draftReminders.length === 0) {
    draftReminders = buildFallbackReminders(slots, goals);
    source = 'template';
  }

  // Cancel old future scheduled reminders before replacing
  const oldReminders = await clearFutureScheduledReminders();
  for (const r of oldReminders) {
    await cancelScheduledNotification(r.notificationId);
  }
  await deleteOldReminders(14);

  const canNotify =
    settings.notificationsEnabled || (await getNotificationPermissionGranted());

  const saved: Reminder[] = [];
  for (const r of draftReminders) {
    const notificationId = canNotify
      ? await scheduleReminderNotification(r)
      : undefined;
    const withNotif: Reminder = { ...r, notificationId };
    await saveReminder(withNotif);
    saved.push(withNotif);
  }

  const nextSettings: AppSettings = {
    ...settings,
    lastPlanGeneratedAt: new Date().toISOString(),
    lastPlanSource: source,
    lastPlanError: errorMsg,
  };
  await saveSettings(nextSettings);

  return { reminders: saved, source, error: errorMsg };
}

export async function refreshRemindersIfLow(): Promise<boolean> {
  const settings = await loadSettings();
  if (!settings.onboardingComplete) return false;
  const all = await listReminders();
  const now = Date.now();
  const upcoming = all.filter(
    (r) =>
      (r.status === 'scheduled' || r.status === 'snoozed') &&
      new Date(r.scheduledFor).getTime() > now,
  );
  // Refresh if fewer than 2 future reminders remain or last generation was > 18h ago
  const lastGenMs = settings.lastPlanGeneratedAt
    ? new Date(settings.lastPlanGeneratedAt).getTime()
    : 0;
  const stale = Date.now() - lastGenMs > 18 * 60 * 60 * 1000;
  if (upcoming.length < 2 || stale) {
    await regenerateReminderQueue({ settingsOverride: settings });
    return true;
  }
  return false;
}
