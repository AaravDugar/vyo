import { AppSettings, ModelOption, PersonaId, ProviderId } from '../types';

export const PROVIDER_META: Record<
  ProviderId,
  {
    id: ProviderId;
    label: string;
    shortLabel: string;
    defaultBaseUrl: string;
    defaultModel: string;
    keyPlaceholder: string;
    docsHint: string;
  }
> = {
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    shortLabel: 'OpenRouter',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    keyPlaceholder: 'sk-or-v1-...',
    docsHint: 'openrouter.ai/keys',
  },
  nvidia: {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    shortLabel: 'NVIDIA NIM',
    defaultBaseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    keyPlaceholder: 'nvapi-...',
    docsHint: 'build.nvidia.com',
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    shortLabel: 'Custom',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    keyPlaceholder: 'sk-...',
    docsHint: 'Any /v1/chat/completions endpoint',
  },
};

export const CURATED_MODELS: Record<ProviderId, ModelOption[]> = {
  openrouter: [
    {
      id: 'meta-llama/llama-3.3-70b-instruct:free',
      label: 'Llama 3.3 70B Instruct (Free)',
      provider: 'openrouter',
      isFree: true,
      isPreset: true,
    },
    {
      id: 'google/gemma-3-27b-it:free',
      label: 'Gemma 3 27B IT (Free)',
      provider: 'openrouter',
      isFree: true,
      isPreset: true,
    },
    {
      id: 'qwen/qwen3-32b:free',
      label: 'Qwen 3 32B (Free)',
      provider: 'openrouter',
      isFree: true,
      isPreset: true,
    },
    {
      id: 'openai/gpt-4o-mini',
      label: 'GPT-4o Mini',
      provider: 'openrouter',
      isPreset: true,
    },
    {
      id: 'anthropic/claude-3.5-haiku',
      label: 'Claude 3.5 Haiku',
      provider: 'openrouter',
      isPreset: true,
    },
    {
      id: 'google/gemini-2.5-flash',
      label: 'Gemini 2.5 Flash',
      provider: 'openrouter',
      isPreset: true,
    },
  ],
  nvidia: [
    {
      id: 'meta/llama-3.3-70b-instruct',
      label: 'Llama 3.3 70B Instruct',
      provider: 'nvidia',
      isPreset: true,
    },
    {
      id: 'meta/llama-3.1-8b-instruct',
      label: 'Llama 3.1 8B Instruct (Fast)',
      provider: 'nvidia',
      isPreset: true,
    },
    {
      id: 'nvidia/llama-3.1-nemotron-70b-instruct',
      label: 'Nemotron 70B Instruct',
      provider: 'nvidia',
      isPreset: true,
    },
    {
      id: 'mistralai/mistral-large-2-instruct',
      label: 'Mistral Large 2',
      provider: 'nvidia',
      isPreset: true,
    },
    {
      id: 'qwen/qwen2.5-72b-instruct',
      label: 'Qwen 2.5 72B Instruct',
      provider: 'nvidia',
      isPreset: true,
    },
  ],
  custom: [
    {
      id: 'gpt-4o-mini',
      label: 'GPT-4o Mini',
      provider: 'custom',
      isPreset: true,
    },
  ],
};

export const PERSONA_PRESETS: Record<
  PersonaId,
  {
    id: PersonaId;
    label: string;
    description: string;
    systemPrompt: string;
  }
> = {
  encouraging: {
    id: 'encouraging',
    label: 'Encouraging Coach',
    description: 'Warm, upbeat, celebrates small wins and momentum.',
    systemPrompt:
      'You are vyo, a warm and encouraging personal study & habit coach. Keep reminders energizing, specific, and gentle—never guilt-tripping. Focus on tiny first steps and celebrate progress.',
  },
  strict: {
    id: 'strict',
    label: 'Strict Accountability',
    description: 'Direct, no-excuses nudges that keep you on track.',
    systemPrompt:
      'You are vyo, a firm and direct accountability partner. Cut the fluff, remind the user of their deadlines and streaks, and push them to start immediately with a crisp action.',
  },
  tutor: {
    id: 'tutor',
    label: 'Friendly Tutor',
    description: 'Curious, explains concepts simply, prompts active recall.',
    systemPrompt:
      'You are vyo, a patient and curious tutor. In reminders, slip in a tiny active-recall spark or focus tip. In chat, explain clearly with examples and check understanding.',
  },
  minimalist: {
    id: 'minimalist',
    label: 'Minimalist',
    description: 'Short, calm, clutter-free reminders and answers.',
    systemPrompt:
      'You are vyo, a calm minimalist coach. Write brief, clear, single-sentence reminders and crisp, practical replies without filler or emojis.',
  },
};

export const DEFAULT_SETTINGS: AppSettings = {
  onboardingComplete: false,
  userName: '',
  activeProvider: 'openrouter',
  providers: {
    openrouter: {
      baseUrl: PROVIDER_META.openrouter.defaultBaseUrl,
      model: PROVIDER_META.openrouter.defaultModel,
    },
    nvidia: {
      baseUrl: PROVIDER_META.nvidia.defaultBaseUrl,
      model: PROVIDER_META.nvidia.defaultModel,
    },
    custom: {
      baseUrl: PROVIDER_META.custom.defaultBaseUrl,
      model: PROVIDER_META.custom.defaultModel,
    },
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
  longBreakMinutes: 15,
  notificationsEnabled: false,
};

export const FALLBACK_TEMPLATES = {
  morning: [
    {
      title: 'Plan your day with {goal}',
      body: 'Start strong with a 25-minute block on {goal} before the day gets noisy.',
    },
    {
      title: 'Morning check-in',
      body: 'One focused session on {goal} today keeps your momentum alive.',
    },
    {
      title: 'Fresh start: {goal}',
      body: 'Pick one small win for {goal} and lock in 25 quiet minutes.',
    },
  ],
  nudge: [
    {
      title: 'Time for {goal}?',
      body: 'Even 15–25 minutes now beats cramming later. Tap to start a focus timer.',
    },
    {
      title: 'Quick reset & focus',
      body: 'Grab water, silence distractions, and knock out one block of {goal}.',
    },
    {
      title: 'Keep the streak moving',
      body: 'A short session on {goal} right now keeps you ahead of schedule.',
    },
    {
      title: 'Small step: {goal}',
      body: 'Open your notes and set a 25-minute timer. Starting is the hardest part.',
    },
  ],
  evening: [
    {
      title: 'Evening wrap-up',
      body: 'Log what you finished today and take a quick 10-minute review of {goal}.',
    },
    {
      title: 'Wind-down check-in',
      body: 'Did you get to {goal} today? Mark it done or schedule tomorrow cleanly.',
    },
  ],
  habit: [
    {
      title: 'Habit nudge: {goal}',
      body: 'Two minutes now keeps the habit chain unbroken.',
    },
  ],
};

export const NOTIFICATION_CATEGORIES = {
  REMINDER: 'VYO_REMINDER',
} as const;

export const NOTIFICATION_ACTIONS = {
  START_FOCUS: 'START_25M',
  SNOOZE_15: 'SNOOZE_15M',
  MARK_DONE: 'MARK_DONE',
  OPEN_CHAT: 'OPEN_CHAT',
} as const;

export const BACKGROUND_TASK_NAME = 'vyo-reminder-refresh-task';
