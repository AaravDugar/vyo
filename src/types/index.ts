export type ProviderId = 'openrouter' | 'nvidia' | 'custom';

export type GoalKind = 'study' | 'habit';

export type GoalPriority = 'low' | 'medium' | 'high';

export type PersonaId = 'encouraging' | 'strict' | 'tutor' | 'minimalist';

export type ReminderStatus = 'scheduled' | 'sent' | 'done' | 'snoozed' | 'skipped';

export type ReminderSlot = 'morning' | 'nudge' | 'evening' | 'custom';

export type ActionType =
  | 'create_goal'
  | 'reschedule_reminder'
  | 'start_timer'
  | 'log_minutes';

export type ActionStatus = 'pending' | 'applied' | 'dismissed';

export interface ProviderConfig {
  id: ProviderId;
  label: string;
  baseUrl: string;
  model: string;
  hasKey?: boolean;
}

export interface ModelOption {
  id: string;
  label: string;
  provider: ProviderId;
  contextLength?: number;
  isFree?: boolean;
  isPreset?: boolean;
}

export interface Goal {
  id: string;
  title: string;
  kind: GoalKind;
  subject?: string;
  notes?: string;
  targetMinutesPerWeek: number;
  examDate?: string; // YYYY-MM-DD
  priority: GoalPriority;
  color: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GoalWithStats extends Goal {
  minutesThisWeek: number;
  completedCount: number;
  streakDays: number;
  lastCompletedDate?: string;
}

export interface CheckInLog {
  id: string;
  goalId: string;
  dateKey: string; // YYYY-MM-DD
  status: 'done' | 'skipped';
  minutes: number;
  source: 'manual' | 'reminder' | 'timer' | 'coach';
  createdAt: string;
}

export interface Reminder {
  id: string;
  notificationId?: string;
  goalId?: string;
  goalTitle?: string;
  title: string;
  body: string;
  scheduledFor: string; // ISO string
  slot: ReminderSlot;
  status: ReminderStatus;
  source: 'ai' | 'template' | 'manual';
  suggestedMinutes: number;
  createdAt: string;
}

export interface FocusSession {
  id: string;
  goalId?: string;
  goalTitle?: string;
  durationMinutes: number;
  completedAt: string; // ISO string
  mode: 'focus' | 'break';
}

export interface CoachAction {
  id: string;
  type: ActionType;
  label: string;
  summary: string;
  status: ActionStatus;
  payload: {
    // create_goal
    title?: string;
    kind?: GoalKind;
    subject?: string;
    targetMinutesPerWeek?: number;
    examDate?: string;
    priority?: GoalPriority;
    // reschedule_reminder
    reminderId?: string;
    minutesFromNow?: number;
    scheduledFor?: string;
    body?: string;
    // start_timer
    goalId?: string;
    goalTitle?: string;
    durationMinutes?: number;
    // log_minutes
    minutes?: number;
  };
}

export interface ChatContextChip {
  kind: 'reminder' | 'goal';
  id: string;
  label: string;
  detail?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  contextLabel?: string;
  actions?: CoachAction[];
  providerUsed?: ProviderId;
  modelUsed?: string;
  createdAt: string;
}

export interface RoutineWindows {
  morningEnabled: boolean;
  morningTime: string; // HH:MM
  nudgeEnabled: boolean;
  nudgeTimes: string[]; // array of HH:MM
  eveningEnabled: boolean;
  eveningTime: string; // HH:MM
  quietHoursEnabled: boolean;
  quietStart: string; // HH:MM
  quietEnd: string; // HH:MM
  planHorizonHours: 24 | 48 | 72;
}

export interface AppSettings {
  onboardingComplete: boolean;
  userName: string;
  activeProvider: ProviderId;
  providers: Record<ProviderId, { baseUrl: string; model: string }>;
  persona: PersonaId;
  customInstructions: string;
  routine: RoutineWindows;
  dailyCallCap: number; // 0 = unlimited
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  notificationsEnabled: boolean;
  lastPlanGeneratedAt?: string;
  lastPlanSource?: 'ai' | 'template';
  lastPlanError?: string;
}

export interface DailyUsage {
  dateKey: string; // YYYY-MM-DD
  calls: number;
  promptTokens: number;
  completionTokens: number;
}

export interface UsageSummary {
  today: DailyUsage;
  totalCalls: number;
  totalTokens: number;
}

export interface TestConnectionResult {
  ok: boolean;
  message: string;
  latencyMs?: number;
  model?: string;
  errorCode?: 'auth' | 'rate_limit' | 'model' | 'network' | 'timeout' | 'unknown';
}

export interface ActiveTimerState {
  goalId?: string;
  goalTitle?: string;
  mode: 'focus' | 'break';
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  startedAt?: string;
}
