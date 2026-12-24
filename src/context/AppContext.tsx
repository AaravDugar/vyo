import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  ActiveTimerState,
  AppSettings,
  ChatContextChip,
  ChatMessage,
  CoachAction,
  FocusSession,
  Goal,
  GoalWithStats,
  ProviderId,
  Reminder,
  UsageSummary,
} from '../types';
import {
  DEFAULT_SETTINGS,
  NOTIFICATION_ACTIONS,
} from '../constants/presets';
import { GOAL_COLORS } from '../theme/theme';
import { makeId } from '../utils/id';
import { getDateKey } from '../utils/time';
import { sendCoachChat } from '../services/aiClient';
import { registerBackgroundRefresh } from '../services/backgroundTask';
import {
  clearChatMessages,
  deleteGoal as dbDeleteGoal,
  getOverallStreakDays,
  getUsageSummary,
  incrementUsage,
  insertCheckIn,
  insertFocusSession,
  listChatMessages,
  listGoalsWithStats,
  listRecentFocusSessions,
  listReminders,
  loadSettings,
  saveChatMessage,
  saveReminder,
  saveSettings,
  updateReminderStatus,
  upsertGoal,
} from '../services/db';
import {
  cancelScheduledNotification,
  configureNotificationCategories,
  getNotificationPermissionGranted,
  requestNotificationPermission,
  scheduleReminderNotification,
} from '../services/notifications';
import {
  refreshRemindersIfLow,
  regenerateReminderQueue,
} from '../services/reminderEngine';
import {
  getAllKeyPresence,
  getApiKey,
  setApiKey as storeApiKey,
} from '../services/secureKeys';

interface AppContextValue {
  ready: boolean;
  settings: AppSettings;
  keyPresence: Record<ProviderId, boolean>;
  goals: GoalWithStats[];
  reminders: Reminder[];
  sessions: FocusSession[];
  chatMessages: ChatMessage[];
  usage: UsageSummary;
  overallStreak: number;
  todayFocusMinutes: number;
  backgroundStatus: 'registered' | 'unavailable';
  isGeneratingPlan: boolean;
  isSendingChat: boolean;
  chatError: string | null;
  coachContextChip: ChatContextChip | null;
  timer: ActiveTimerState;

  refreshAll: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  saveProviderKey: (provider: ProviderId, key: string) => Promise<void>;
  requestNotifications: () => Promise<boolean>;

  saveGoal: (input: Partial<Goal> & { title: string; kind: Goal['kind'] }) => Promise<Goal>;
  removeGoal: (goalId: string) => Promise<void>;
  logGoalCheckIn: (
    goalId: string,
    status: 'done' | 'skipped',
    minutes?: number,
    source?: 'manual' | 'reminder' | 'timer' | 'coach',
  ) => Promise<void>;

  regeneratePlan: (options?: { forceTemplate?: boolean }) => Promise<{
    source: 'ai' | 'template';
    error?: string;
    count: number;
  }>;
  completeReminder: (reminderId: string) => Promise<void>;
  snoozeReminder: (reminderId: string, minutes?: number) => Promise<void>;
  skipReminder: (reminderId: string) => Promise<void>;
  addManualReminder: (params: {
    title: string;
    body: string;
    goalId?: string;
    scheduledFor: string;
    suggestedMinutes?: number;
  }) => Promise<void>;

  startFocusTimer: (params?: {
    goalId?: string;
    goalTitle?: string;
    durationMinutes?: number;
    mode?: 'focus' | 'break';
    navigate?: boolean;
  }) => void;
  toggleFocusTimer: () => void;
  resetFocusTimer: (durationMinutes?: number) => void;
  switchTimerMode: (mode: 'focus' | 'break', durationMinutes?: number) => void;
  completeFocusTimerNow: () => Promise<void>;

  setCoachContextChip: (chip: ChatContextChip | null) => void;
  openCoachWithContext: (chip: ChatContextChip) => void;
  sendChatMessage: (text: string) => Promise<void>;
  applyCoachAction: (messageId: string, actionId: string) => Promise<void>;
  dismissCoachAction: (messageId: string, actionId: string) => Promise<void>;
  clearChat: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const EMPTY_USAGE: UsageSummary = {
  today: { dateKey: getDateKey(), calls: 0, promptTokens: 0, completionTokens: 0 },
  totalCalls: 0,
  totalTokens: 0,
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [keyPresence, setKeyPresence] = useState<Record<ProviderId, boolean>>({
    openrouter: false,
    nvidia: false,
    custom: false,
  });
  const [goals, setGoals] = useState<GoalWithStats[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [usage, setUsage] = useState<UsageSummary>(EMPTY_USAGE);
  const [overallStreak, setOverallStreak] = useState(0);
  const [backgroundStatus, setBackgroundStatus] = useState<'registered' | 'unavailable'>(
    'unavailable',
  );
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [coachContextChip, setCoachContextChip] = useState<ChatContextChip | null>(null);

  const [timer, setTimer] = useState<ActiveTimerState>({
    mode: 'focus',
    totalSeconds: DEFAULT_SETTINGS.focusMinutes * 60,
    remainingSeconds: DEFAULT_SETTINGS.focusMinutes * 60,
    running: false,
  });
  const targetEndRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  const goalsRef = useRef(goals);
  const remindersRef = useRef(reminders);
  const chatRef = useRef(chatMessages);

  settingsRef.current = settings;
  goalsRef.current = goals;
  remindersRef.current = reminders;
  chatRef.current = chatMessages;

  const todayFocusMinutes = useMemo(() => {
    const todayKey = getDateKey();
    return sessions
      .filter((s) => s.mode === 'focus' && getDateKey(new Date(s.completedAt)) === todayKey)
      .reduce((acc, s) => acc + s.durationMinutes, 0);
  }, [sessions]);

  const refreshAll = useCallback(async () => {
    const [
      loadedSettings,
      presence,
      loadedGoals,
      loadedReminders,
      loadedSessions,
      loadedChat,
      loadedUsage,
      streak,
      notifGranted,
    ] = await Promise.all([
      loadSettings(),
      getAllKeyPresence(),
      listGoalsWithStats(),
      listReminders(),
      listRecentFocusSessions(60),
      listChatMessages(120),
      getUsageSummary(),
      getOverallStreakDays(),
      getNotificationPermissionGranted(),
    ]);

    const mergedSettings =
      loadedSettings.notificationsEnabled !== notifGranted && notifGranted
        ? { ...loadedSettings, notificationsEnabled: true }
        : loadedSettings;

    setSettings(mergedSettings);
    setKeyPresence(presence);
    setGoals(loadedGoals);
    setReminders(loadedReminders);
    setSessions(loadedSessions);
    setChatMessages(loadedChat);
    setUsage(loadedUsage);
    setOverallStreak(streak);

    setTimer((prev) => {
      if (prev.running || prev.remainingSeconds !== prev.totalSeconds) return prev;
      const secs = mergedSettings.focusMinutes * 60;
      return { ...prev, totalSeconds: secs, remainingSeconds: secs };
    });
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<AppSettings> => {
      const current = await loadSettings();
      const next: AppSettings = {
        ...current,
        ...patch,
        providers: patch.providers ? patch.providers : current.providers,
        routine: patch.routine ? patch.routine : current.routine,
      };
      await saveSettings(next);
      setSettings(next);
      return next;
    },
    [],
  );

  const saveProviderKey = useCallback(async (provider: ProviderId, key: string) => {
    await storeApiKey(provider, key);
    const presence = await getAllKeyPresence();
    setKeyPresence(presence);
  }, []);

  const requestNotifications = useCallback(async (): Promise<boolean> => {
    const granted = await requestNotificationPermission();
    await updateSettings({ notificationsEnabled: granted });
    return granted;
  }, [updateSettings]);

  const logGoalCheckIn = useCallback(
    async (
      goalId: string,
      status: 'done' | 'skipped',
      minutes = 0,
      source: 'manual' | 'reminder' | 'timer' | 'coach' = 'manual',
    ) => {
      await insertCheckIn({
        id: makeId(),
        goalId,
        dateKey: getDateKey(),
        status,
        minutes,
        source,
        createdAt: new Date().toISOString(),
      });
      await Haptics.notificationAsync(
        status === 'done'
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Warning,
      ).catch(() => {});
      await refreshAll();
    },
    [refreshAll],
  );

  const completeReminder = useCallback(
    async (reminderId: string) => {
      const target = remindersRef.current.find((r) => r.id === reminderId);
      if (target) {
        await cancelScheduledNotification(target.notificationId);
        await updateReminderStatus(reminderId, 'done');
        if (target.goalId) {
          await insertCheckIn({
            id: makeId(),
            goalId: target.goalId,
            dateKey: getDateKey(),
            status: 'done',
            minutes: target.suggestedMinutes || 15,
            source: 'reminder',
            createdAt: new Date().toISOString(),
          });
        }
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {},
        );
        await refreshAll();
      }
    },
    [refreshAll],
  );

  const snoozeReminder = useCallback(
    async (reminderId: string, minutes = 15) => {
      const target = remindersRef.current.find((r) => r.id === reminderId);
      if (!target) return;
      await cancelScheduledNotification(target.notificationId);
      const nextDate = new Date(Date.now() + minutes * 60 * 1000);
      const nextIso = nextDate.toISOString();
      const updated: Reminder = {
        ...target,
        scheduledFor: nextIso,
        status: 'snoozed',
      };
      const newNotifId = await scheduleReminderNotification(updated);
      await updateReminderStatus(reminderId, 'snoozed', nextIso, newNotifId);
      await Haptics.selectionAsync().catch(() => {});
      await refreshAll();
    },
    [refreshAll],
  );

  const skipReminder = useCallback(
    async (reminderId: string) => {
      const target = remindersRef.current.find((r) => r.id === reminderId);
      if (target) {
        await cancelScheduledNotification(target.notificationId);
        await updateReminderStatus(reminderId, 'skipped');
        await refreshAll();
      }
    },
    [refreshAll],
  );

  const addManualReminder = useCallback(
    async (params: {
      title: string;
      body: string;
      goalId?: string;
      scheduledFor: string;
      suggestedMinutes?: number;
    }) => {
      const goal = goalsRef.current.find((g) => g.id === params.goalId);
      const reminder: Reminder = {
        id: makeId(),
        goalId: goal?.id,
        goalTitle: goal?.title,
        title: params.title,
        body: params.body,
        scheduledFor: params.scheduledFor,
        slot: 'custom',
        status: 'scheduled',
        source: 'manual',
        suggestedMinutes: params.suggestedMinutes ?? 25,
        createdAt: new Date().toISOString(),
      };
      const notificationId = await scheduleReminderNotification(reminder);
      await saveReminder({ ...reminder, notificationId });
      await refreshAll();
    },
    [refreshAll],
  );

  const regeneratePlan = useCallback(
    async (options?: { forceTemplate?: boolean }) => {
      setIsGeneratingPlan(true);
      try {
        const res = await regenerateReminderQueue({
          forceTemplate: options?.forceTemplate,
        });
        await refreshAll();
        return {
          source: res.source,
          error: res.error,
          count: res.reminders.length,
        };
      } finally {
        setIsGeneratingPlan(false);
      }
    },
    [refreshAll],
  );

  const saveGoal = useCallback(
    async (input: Partial<Goal> & { title: string; kind: Goal['kind'] }): Promise<Goal> => {
      const nowIso = new Date().toISOString();
      const existing = input.id ? goalsRef.current.find((g) => g.id === input.id) : undefined;
      const colorIndex = goalsRef.current.length % GOAL_COLORS.length;
      const goal: Goal = {
        id: existing?.id ?? input.id ?? makeId(),
        title: input.title.trim(),
        kind: input.kind,
        subject: input.subject?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        targetMinutesPerWeek: input.targetMinutesPerWeek ?? existing?.targetMinutesPerWeek ?? 120,
        examDate: input.examDate?.trim() || undefined,
        priority: input.priority ?? existing?.priority ?? 'medium',
        color: input.color ?? existing?.color ?? GOAL_COLORS[colorIndex],
        archived: input.archived ?? false,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };
      await upsertGoal(goal);
      await refreshAll();
      return goal;
    },
    [refreshAll],
  );

  const removeGoal = useCallback(
    async (goalId: string) => {
      await dbDeleteGoal(goalId);
      await refreshAll();
    },
    [refreshAll],
  );

  // --- Timer ---
  const completeFocusTimerInternal = useCallback(
    async (current: ActiveTimerState) => {
      const elapsedSeconds = Math.max(
        60,
        current.totalSeconds - current.remainingSeconds || current.totalSeconds,
      );
      const mins = Math.max(1, Math.round(elapsedSeconds / 60));

      await insertFocusSession({
        id: makeId(),
        goalId: current.goalId,
        goalTitle: current.goalTitle,
        durationMinutes: mins,
        completedAt: new Date().toISOString(),
        mode: current.mode,
      });

      if (current.mode === 'focus' && current.goalId) {
        await insertCheckIn({
          id: makeId(),
          goalId: current.goalId,
          dateKey: getDateKey(),
          status: 'done',
          minutes: mins,
          source: 'timer',
          createdAt: new Date().toISOString(),
        });
      }

      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      targetEndRef.current = null;
      const nextMode: 'focus' | 'break' = current.mode === 'focus' ? 'break' : 'focus';
      const nextMins =
        nextMode === 'break'
          ? settingsRef.current.shortBreakMinutes
          : settingsRef.current.focusMinutes;
      setTimer({
        goalId: current.goalId,
        goalTitle: current.goalTitle,
        mode: nextMode,
        totalSeconds: nextMins * 60,
        remainingSeconds: nextMins * 60,
        running: false,
      });
      await refreshAll();
    },
    [refreshAll],
  );

  const startFocusTimer = useCallback(
    (params?: {
      goalId?: string;
      goalTitle?: string;
      durationMinutes?: number;
      mode?: 'focus' | 'break';
      navigate?: boolean;
    }) => {
      const mode = params?.mode ?? 'focus';
      const durationMinutes =
        params?.durationMinutes ??
        (mode === 'focus'
          ? settingsRef.current.focusMinutes
          : settingsRef.current.shortBreakMinutes);
      const totalSeconds = Math.max(60, Math.round(durationMinutes * 60));
      targetEndRef.current = Date.now() + totalSeconds * 1000;
      setTimer({
        goalId: params?.goalId,
        goalTitle: params?.goalTitle,
        mode,
        totalSeconds,
        remainingSeconds: totalSeconds,
        running: true,
        startedAt: new Date().toISOString(),
      });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (params?.navigate) {
        router.push('/(tabs)/focus');
      }
    },
    [],
  );

  const toggleFocusTimer = useCallback(() => {
    setTimer((prev) => {
      if (prev.running) {
        targetEndRef.current = null;
        return { ...prev, running: false };
      }
      targetEndRef.current = Date.now() + prev.remainingSeconds * 1000;
      return { ...prev, running: true };
    });
    Haptics.selectionAsync().catch(() => {});
  }, []);

  const resetFocusTimer = useCallback((durationMinutes?: number) => {
    targetEndRef.current = null;
    setTimer((prev) => {
      const mins =
        durationMinutes ??
        (prev.mode === 'focus'
          ? settingsRef.current.focusMinutes
          : settingsRef.current.shortBreakMinutes);
      return {
        ...prev,
        totalSeconds: mins * 60,
        remainingSeconds: mins * 60,
        running: false,
      };
    });
  }, []);

  const switchTimerMode = useCallback((mode: 'focus' | 'break', durationMinutes?: number) => {
    targetEndRef.current = null;
    const mins =
      durationMinutes ??
      (mode === 'focus'
        ? settingsRef.current.focusMinutes
        : settingsRef.current.shortBreakMinutes);
    setTimer((prev) => ({
      ...prev,
      mode,
      totalSeconds: mins * 60,
      remainingSeconds: mins * 60,
      running: false,
    }));
  }, []);

  const completeFocusTimerNow = useCallback(async () => {
    await completeFocusTimerInternal(timer);
  }, [completeFocusTimerInternal, timer]);

  useEffect(() => {
    if (!timer.running) return;
    const id = setInterval(() => {
      const end = targetEndRef.current;
      if (!end) return;
      const rem = Math.max(0, Math.round((end - Date.now()) / 1000));
      if (rem <= 0) {
        clearInterval(id);
        setTimer((prev) => {
          void completeFocusTimerInternal({ ...prev, remainingSeconds: 0, running: false });
          return { ...prev, remainingSeconds: 0, running: false };
        });
      } else {
        setTimer((prev) => (prev.remainingSeconds === rem ? prev : { ...prev, remainingSeconds: rem }));
      }
    }, 500);
    return () => clearInterval(id);
  }, [timer.running, completeFocusTimerInternal]);

  // --- Coach ---
  const openCoachWithContext = useCallback((chip: ChatContextChip) => {
    setCoachContextChip(chip);
    router.push('/(tabs)/coach');
  }, []);

  const sendChatMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setChatError(null);

      const chip = coachContextChip;
      const userMsg: ChatMessage = {
        id: makeId(),
        role: 'user',
        content: trimmed,
        contextLabel: chip?.label,
        createdAt: new Date().toISOString(),
      };
      await saveChatMessage(userMsg);
      setChatMessages((prev) => [...prev, userMsg]);
      setIsSendingChat(true);

      try {
        const s = settingsRef.current;
        const provider = s.activeProvider;
        const cfg = s.providers[provider];
        const apiKey = await getApiKey(provider);
        const currentUsage = await getUsageSummary();

        if (!apiKey) {
          throw new Error(
            'No API key configured for your active provider. Open Settings to add your NVIDIA NIM or OpenRouter key.',
          );
        }
        if (s.dailyCallCap > 0 && currentUsage.today.calls >= s.dailyCallCap) {
          throw new Error(
            `Daily AI call cap (${s.dailyCallCap}) reached. Raise it in Settings to keep chatting today.`,
          );
        }

        const now = Date.now();
        const upcoming = remindersRef.current.filter(
          (r) =>
            (r.status === 'scheduled' || r.status === 'snoozed') &&
            new Date(r.scheduledFor).getTime() > now,
        );

        const result = await sendCoachChat({
          provider,
          baseUrl: cfg.baseUrl,
          apiKey,
          model: cfg.model,
          personaId: s.persona,
          customInstructions: s.customInstructions,
          userName: s.userName,
          goals: goalsRef.current,
          upcomingReminders: upcoming,
          todayFocusMinutes: sessions
            .filter(
              (sess) =>
                sess.mode === 'focus' && getDateKey(new Date(sess.completedAt)) === getDateKey(),
            )
            .reduce((acc, sess) => acc + sess.durationMinutes, 0),
          contextChip: chip,
          history: chatRef.current,
          userMessage: trimmed,
          makeId,
        });

        await incrementUsage(result.usage.promptTokens, result.usage.completionTokens);

        const assistantMsg: ChatMessage = {
          id: makeId(),
          role: 'assistant',
          content: result.text,
          actions: result.actions.length > 0 ? result.actions : undefined,
          providerUsed: provider,
          modelUsed: cfg.model,
          createdAt: new Date().toISOString(),
        };
        await saveChatMessage(assistantMsg);
        setChatMessages((prev) => [...prev, assistantMsg]);
        setUsage(await getUsageSummary());
      } catch (err: any) {
        setChatError(err?.message || 'Unable to reach your AI provider.');
      } finally {
        setIsSendingChat(false);
      }
    },
    [coachContextChip, sessions],
  );

  const updateActionStatus = useCallback(
    async (messageId: string, actionId: string, status: CoachAction['status']) => {
      const msg = chatRef.current.find((m) => m.id === messageId);
      if (!msg?.actions) return;
      const updatedMsg: ChatMessage = {
        ...msg,
        actions: msg.actions.map((a) => (a.id === actionId ? { ...a, status } : a)),
      };
      await saveChatMessage(updatedMsg);
      setChatMessages((prev) => prev.map((m) => (m.id === messageId ? updatedMsg : m)));
    },
    [],
  );

  const applyCoachAction = useCallback(
    async (messageId: string, actionId: string) => {
      const msg = chatRef.current.find((m) => m.id === messageId);
      const action = msg?.actions?.find((a) => a.id === actionId);
      if (!action || action.status !== 'pending') return;

      const p = action.payload;
      if (action.type === 'create_goal' && p.title) {
        await saveGoal({
          title: p.title,
          kind: p.kind === 'habit' ? 'habit' : 'study',
          subject: p.subject,
          targetMinutesPerWeek: Number(p.targetMinutesPerWeek) || 120,
          examDate: p.examDate,
          priority: p.priority ?? 'medium',
        });
      } else if (action.type === 'start_timer') {
        startFocusTimer({
          goalId: p.goalId,
          goalTitle: p.goalTitle || action.label,
          durationMinutes: Number(p.durationMinutes) || settingsRef.current.focusMinutes,
          mode: 'focus',
          navigate: true,
        });
      } else if (action.type === 'log_minutes') {
        const mins = Number(p.minutes) || 25;
        await insertFocusSession({
          id: makeId(),
          goalId: p.goalId,
          goalTitle: p.goalTitle,
          durationMinutes: mins,
          completedAt: new Date().toISOString(),
          mode: 'focus',
        });
        if (p.goalId) {
          await logGoalCheckIn(p.goalId, 'done', mins, 'coach');
        } else {
          await refreshAll();
        }
      } else if (action.type === 'reschedule_reminder') {
        const target =
          (p.reminderId && remindersRef.current.find((r) => r.id === p.reminderId)) ||
          remindersRef.current.find((r) => r.status === 'scheduled');
        if (target) {
          await snoozeReminder(target.id, Number(p.minutesFromNow) || 30);
        } else {
          const when = new Date(
            Date.now() + (Number(p.minutesFromNow) || 30) * 60 * 1000,
          ).toISOString();
          await addManualReminder({
            title: action.label || 'vyo reminder',
            body: p.body || action.summary || 'Time for a quick study block.',
            scheduledFor: when,
          });
        }
      }

      await updateActionStatus(messageId, actionId, 'applied');
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    },
    [
      addManualReminder,
      logGoalCheckIn,
      refreshAll,
      saveGoal,
      snoozeReminder,
      startFocusTimer,
      updateActionStatus,
    ],
  );

  const dismissCoachAction = useCallback(
    async (messageId: string, actionId: string) => {
      await updateActionStatus(messageId, actionId, 'dismissed');
    },
    [updateActionStatus],
  );

  const clearChat = useCallback(async () => {
    await clearChatMessages();
    setChatMessages([]);
    setChatError(null);
  }, []);

  // --- Initial hydration & listeners ---
  useEffect(() => {
    let mounted = true;
    (async () => {
      await configureNotificationCategories();
      await refreshAll();
      const bg = await registerBackgroundRefresh();
      if (mounted) {
        setBackgroundStatus(bg);
        setReady(true);
      }
      // Refresh silently if queue is low
      refreshRemindersIfLow()
        .then((didRefresh) => {
          if (didRefresh && mounted) refreshAll();
        })
        .catch(() => {});
    })();
    return () => {
      mounted = false;
    };
  }, [refreshAll]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        refreshRemindersIfLow()
          .then((didRefresh) => {
            if (didRefresh) refreshAll();
          })
          .catch(() => {});
      }
    });
    return () => sub.remove();
  }, [refreshAll]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const actionId = response.actionIdentifier;
      const data = response.notification.request.content.data as any;
      const reminderId = typeof data?.reminderId === 'string' ? data.reminderId : undefined;
      const goalId = typeof data?.goalId === 'string' ? data.goalId : undefined;
      const goalTitle = typeof data?.goalTitle === 'string' ? data.goalTitle : undefined;
      const suggestedMinutes = Number(data?.suggestedMinutes) || settingsRef.current.focusMinutes;
      const title = response.notification.request.content.title ?? 'Reminder';
      const body = response.notification.request.content.body ?? '';

      if (actionId === NOTIFICATION_ACTIONS.START_FOCUS) {
        startFocusTimer({
          goalId,
          goalTitle: goalTitle || title,
          durationMinutes: suggestedMinutes,
          mode: 'focus',
          navigate: true,
        });
      } else if (actionId === NOTIFICATION_ACTIONS.SNOOZE_15 && reminderId && reminderId !== 'test') {
        void snoozeReminder(reminderId, 15);
      } else if (actionId === NOTIFICATION_ACTIONS.MARK_DONE && reminderId && reminderId !== 'test') {
        void completeReminder(reminderId);
      } else {
        // Default tap or "Open Chat"
        openCoachWithContext({
          kind: 'reminder',
          id: reminderId ?? 'notification',
          label: goalTitle || title,
          detail: body,
        });
      }
    });
    return () => sub.remove();
  }, [completeReminder, openCoachWithContext, snoozeReminder, startFocusTimer]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      settings,
      keyPresence,
      goals,
      reminders,
      sessions,
      chatMessages,
      usage,
      overallStreak,
      todayFocusMinutes,
      backgroundStatus,
      isGeneratingPlan,
      isSendingChat,
      chatError,
      coachContextChip,
      timer,
      refreshAll,
      updateSettings,
      saveProviderKey,
      requestNotifications,
      saveGoal,
      removeGoal,
      logGoalCheckIn,
      regeneratePlan,
      completeReminder,
      snoozeReminder,
      skipReminder,
      addManualReminder,
      startFocusTimer,
      toggleFocusTimer,
      resetFocusTimer,
      switchTimerMode,
      completeFocusTimerNow,
      setCoachContextChip,
      openCoachWithContext,
      sendChatMessage,
      applyCoachAction,
      dismissCoachAction,
      clearChat,
    }),
    [
      ready,
      settings,
      keyPresence,
      goals,
      reminders,
      sessions,
      chatMessages,
      usage,
      overallStreak,
      todayFocusMinutes,
      backgroundStatus,
      isGeneratingPlan,
      isSendingChat,
      chatError,
      coachContextChip,
      timer,
      refreshAll,
      updateSettings,
      saveProviderKey,
      requestNotifications,
      saveGoal,
      removeGoal,
      logGoalCheckIn,
      regeneratePlan,
      completeReminder,
      snoozeReminder,
      skipReminder,
      addManualReminder,
      startFocusTimer,
      toggleFocusTimer,
      resetFocusTimer,
      switchTimerMode,
      completeFocusTimerNow,
      openCoachWithContext,
      sendChatMessage,
      applyCoachAction,
      dismissCoachAction,
      clearChat,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
