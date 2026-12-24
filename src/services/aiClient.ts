import {
  ChatContextChip,
  ChatMessage,
  CoachAction,
  GoalWithStats,
  ModelOption,
  ProviderId,
  Reminder,
  ReminderSlot,
  TestConnectionResult,
} from '../types';
import { PERSONA_PRESETS } from '../constants/presets';
import { daysUntilDate, formatDateTimeShort } from '../utils/time';

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
}

export interface PlannedSlot {
  iso: string;
  slot: ReminderSlot;
}

export interface GeneratedReminderItem {
  iso: string;
  slot: ReminderSlot;
  title: string;
  body: string;
  goalId?: string;
  goalTitle?: string;
  suggestedMinutes: number;
}

export class AIError extends Error {
  code: NonNullable<TestConnectionResult['errorCode']>;
  status?: number;

  constructor(
    message: string,
    code: NonNullable<TestConnectionResult['errorCode']>,
    status?: number,
  ) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    this.status = status;
  }
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

function buildHeaders(provider: ProviderId, apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey.trim()}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://vyo.app';
    headers['X-Title'] = 'vyo';
  }
  return headers;
}

function extractUsage(data: any): TokenUsage {
  return {
    promptTokens: Number(data?.usage?.prompt_tokens ?? 0) || 0,
    completionTokens: Number(data?.usage?.completion_tokens ?? 0) || 0,
  };
}

function classifyHttpError(status: number, bodyText: string, model?: string): AIError {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText);
    detail = parsed?.error?.message || parsed?.detail || parsed?.message || '';
  } catch {
    detail = bodyText.slice(0, 180);
  }
  const suffix = detail ? ` (${detail})` : '';

  if (status === 401 || status === 403) {
    return new AIError(
      `Invalid or unauthorized API key. Double-check your key in Settings.${suffix}`,
      'auth',
      status,
    );
  }
  if (status === 429) {
    return new AIError(
      `Rate limit reached. Wait a moment, switch to another model, or let fallback reminders cover today.${suffix}`,
      'rate_limit',
      status,
    );
  }
  if (status === 404 || (status === 400 && /model/i.test(detail))) {
    return new AIError(
      `Model "${model ?? 'selected'}" isn't available on this endpoint.${suffix}`,
      'model',
      status,
    );
  }
  if (status >= 500) {
    return new AIError(
      `Provider is temporarily unavailable (HTTP ${status}).${suffix}`,
      'network',
      status,
    );
  }
  return new AIError(`Request failed (HTTP ${status}).${suffix}`, 'unknown', status);
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 25000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new AIError('Request timed out. Check your connection or try a faster model.', 'timeout');
    }
    throw new AIError(
      `Network error: ${err?.message || 'Unable to reach provider.'}`,
      'network',
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchModels(
  provider: ProviderId,
  baseUrl: string,
  apiKey: string,
): Promise<ModelOption[]> {
  if (!apiKey.trim()) {
    throw new AIError('Add an API key first to load live models.', 'auth');
  }
  const url = `${normalizeBaseUrl(baseUrl)}/models`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'GET',
      headers: buildHeaders(provider, apiKey),
    },
    18000,
  );
  if (!res.ok) {
    const text = await res.text();
    throw classifyHttpError(res.status, text);
  }
  const data = await res.json();
  const rawList: any[] = Array.isArray(data?.data) ? data.data : [];

  const mapped: ModelOption[] = rawList
    .filter((item) => typeof item?.id === 'string' && item.id.trim().length > 0)
    .map((item) => {
      const id = String(item.id);
      const name = typeof item?.name === 'string' && item.name.trim() ? item.name.trim() : id;
      const pricingPrompt = item?.pricing?.prompt;
      const isFree =
        id.endsWith(':free') ||
        pricingPrompt === '0' ||
        pricingPrompt === 0;
      const contextLength =
        typeof item?.context_length === 'number' ? item.context_length : undefined;
      return { id, label: name, provider, isFree, contextLength };
    });

  // Sort free models first on OpenRouter, then alphabetically by label
  mapped.sort((a, b) => {
    if (provider === 'openrouter' && Boolean(a.isFree) !== Boolean(b.isFree)) {
      return a.isFree ? -1 : 1;
    }
    return a.label.localeCompare(b.label);
  });

  return mapped;
}

export async function testConnection(params: {
  provider: ProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
}): Promise<TestConnectionResult> {
  if (!params.apiKey.trim()) {
    return {
      ok: false,
      message: 'Please paste your API key before testing.',
      errorCode: 'auth',
    };
  }
  if (!params.model.trim()) {
    return {
      ok: false,
      message: 'Please select or enter a model ID.',
      errorCode: 'model',
    };
  }

  const start = Date.now();
  try {
    const url = `${normalizeBaseUrl(params.baseUrl)}/chat/completions`;
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: buildHeaders(params.provider, params.apiKey),
        body: JSON.stringify({
          model: params.model.trim(),
          messages: [
            { role: 'system', content: 'Reply with only the word OK.' },
            { role: 'user', content: 'ping' },
          ],
          max_tokens: 12,
          temperature: 0,
        }),
      },
      20000,
    );

    if (!res.ok) {
      const text = await res.text();
      const err = classifyHttpError(res.status, text, params.model);
      return {
        ok: false,
        message: err.message,
        errorCode: err.code,
      };
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content ?? '';
    const latencyMs = Date.now() - start;
    return {
      ok: true,
      message: `Connected in ${latencyMs}ms${content ? ` · replied "${String(content).trim().slice(0, 24)}"` : ''}`,
      latencyMs,
      model: data?.model || params.model,
    };
  } catch (err: any) {
    if (err instanceof AIError) {
      return { ok: false, message: err.message, errorCode: err.code };
    }
    return {
      ok: false,
      message: err?.message || 'Unexpected error while testing connection.',
      errorCode: 'unknown',
    };
  }
}

function stripMarkdownFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function extractJsonArray(raw: string): any[] | null {
  const cleaned = stripMarkdownFences(raw);
  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.reminders)) return parsed.reminders;
  } catch {
    // Fallback: slice first '[' to last ']'
  }
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1));
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return null;
    }
  }
  return null;
}

export async function generateReminderPlan(params: {
  provider: ProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  personaId: keyof typeof PERSONA_PRESETS;
  customInstructions: string;
  userName: string;
  goals: GoalWithStats[];
  slots: PlannedSlot[];
  todayFocusMinutes: number;
}): Promise<{ items: GeneratedReminderItem[]; usage: TokenUsage }> {
  const persona = PERSONA_PRESETS[params.personaId];
  const goalSummary =
    params.goals.length === 0
      ? 'No specific goals yet. Encourage the user to pick one study focus or healthy daily habit.'
      : params.goals
          .map((g) => {
            const examDays = daysUntilDate(g.examDate);
            const examPart =
              examDays !== null && examDays >= 0 ? `, exam in ${examDays}d` : '';
            return `- id="${g.id}" | ${g.kind.toUpperCase()} | "${g.title}"${g.subject ? ` (${g.subject})` : ''} | priority=${g.priority} | ${g.minutesThisWeek}/${g.targetMinutesPerWeek}m this week | streak=${g.streakDays}d${examPart}`;
          })
          .join('\n');

  const slotList = params.slots
    .map(
      (s, i) =>
        `${i}: ${s.slot.toUpperCase()} at ${formatDateTimeShort(s.iso)} (iso="${s.iso}")`,
    )
    .join('\n');

  const systemPrompt = [
    persona.systemPrompt,
    params.customInstructions.trim()
      ? `Extra user instructions: ${params.customInstructions.trim()}`
      : '',
    'Your task: generate crisp, motivating iOS push notifications for each requested slot.',
    'Output ONLY a valid JSON array (no prose, no markdown). Each object must have:',
    '{ "slotIndex": number, "goalId": string | null, "title": string (<=48 chars), "body": string (<=130 chars), "suggestedMinutes": number (5..60) }',
    'Vary phrasing naturally across slots. Prioritize high-priority goals, upcoming exams, and goals behind weekly target.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const userPrompt = [
    params.userName.trim() ? `User name: ${params.userName.trim()}` : '',
    `Focus minutes logged today: ${params.todayFocusMinutes}m`,
    `Active goals & habits:\n${goalSummary}`,
    `Reminder slots to fill:\n${slotList}`,
    'Return exactly one JSON object per slotIndex.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const url = `${normalizeBaseUrl(params.baseUrl)}/chat/completions`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: buildHeaders(params.provider, params.apiKey),
      body: JSON.stringify({
        model: params.model.trim(),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.75,
        max_tokens: 900,
      }),
    },
    30000,
  );

  if (!res.ok) {
    const text = await res.text();
    throw classifyHttpError(res.status, text, params.model);
  }

  const data = await res.json();
  const content: string = String(data?.choices?.[0]?.message?.content ?? '');
  const usage = extractUsage(data);
  const parsed = extractJsonArray(content);

  if (!parsed || parsed.length === 0) {
    throw new AIError(
      'Model returned an unreadable reminder format. Fallback reminders were kept.',
      'unknown',
    );
  }

  const goalById = new Map(params.goals.map((g) => [g.id, g]));
  const items: GeneratedReminderItem[] = [];

  for (let i = 0; i < params.slots.length; i++) {
    const slot = params.slots[i];
    const match =
      parsed.find((item) => Number(item?.slotIndex) === i) ?? parsed[i];
    if (!match) continue;
    const title = String(match?.title ?? '').trim().slice(0, 60);
    const body = String(match?.body ?? '').trim().slice(0, 180);
    if (!title || !body) continue;

    const matchedGoal =
      typeof match?.goalId === 'string' ? goalById.get(match.goalId) : undefined;
    const mins = Number(match?.suggestedMinutes);
    items.push({
      iso: slot.iso,
      slot: slot.slot,
      title,
      body,
      goalId: matchedGoal?.id,
      goalTitle: matchedGoal?.title,
      suggestedMinutes:
        Number.isFinite(mins) && mins >= 5 && mins <= 120 ? Math.round(mins) : 25,
    });
  }

  if (items.length === 0) {
    throw new AIError('Model did not produce usable reminders.', 'unknown');
  }

  return { items, usage };
}

function buildContextSummary(params: {
  userName: string;
  goals: GoalWithStats[];
  upcomingReminders: Reminder[];
  todayFocusMinutes: number;
  contextChip?: ChatContextChip | null;
}): string {
  const goalLines =
    params.goals.length === 0
      ? 'None yet.'
      : params.goals
          .slice(0, 12)
          .map((g) => {
            const examDays = daysUntilDate(g.examDate);
            const exam = examDays !== null && examDays >= 0 ? `, exam in ${examDays}d` : '';
            return `- id="${g.id}" | ${g.kind} | "${g.title}"${g.subject ? ` (${g.subject})` : ''} | ${g.minutesThisWeek}/${g.targetMinutesPerWeek}m wk | streak ${g.streakDays}d${exam}`;
          })
          .join('\n');

  const reminderLines =
    params.upcomingReminders.length === 0
      ? 'None scheduled.'
      : params.upcomingReminders
          .slice(0, 6)
          .map(
            (r) =>
              `- id="${r.id}" | "${r.title}" at ${formatDateTimeShort(r.scheduledFor)}${r.goalTitle ? ` [${r.goalTitle}]` : ''}`,
          )
          .join('\n');

  return [
    params.userName.trim() ? `User: ${params.userName.trim()}` : '',
    `Current local time: ${new Date().toLocaleString()}`,
    `Focus logged today: ${params.todayFocusMinutes}m`,
    `Active goals & habits:\n${goalLines}`,
    `Upcoming reminders:\n${reminderLines}`,
    params.contextChip
      ? `Active tapped context (${params.contextChip.kind}): ${params.contextChip.label}${params.contextChip.detail ? ` — ${params.contextChip.detail}` : ''} (id="${params.contextChip.id}")`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function parseCoachActions(rawText: string, makeId: () => string): {
  cleanText: string;
  actions: CoachAction[];
} {
  const blockRegex = /```vyo_actions\s*([\s\S]*?)```/i;
  const match = blockRegex.exec(rawText);
  if (!match) {
    return { cleanText: rawText.trim(), actions: [] };
  }

  const cleanText = rawText.replace(blockRegex, '').trim();
  const actions: CoachAction[] = [];

  try {
    const parsed = JSON.parse(match[1].trim());
    const list: any[] = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of list.slice(0, 4)) {
      const type = item?.type;
      if (
        type !== 'create_goal' &&
        type !== 'reschedule_reminder' &&
        type !== 'start_timer' &&
        type !== 'log_minutes'
      ) {
        continue;
      }
      actions.push({
        id: makeId(),
        type,
        label: String(item?.label || type.replace('_', ' ')).slice(0, 48),
        summary: String(item?.summary || '').slice(0, 120),
        status: 'pending',
        payload: typeof item?.payload === 'object' && item.payload ? item.payload : {},
      });
    }
  } catch {
    return { cleanText: cleanText || rawText.trim(), actions: [] };
  }

  return { cleanText, actions };
}

export async function sendCoachChat(params: {
  provider: ProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  personaId: keyof typeof PERSONA_PRESETS;
  customInstructions: string;
  userName: string;
  goals: GoalWithStats[];
  upcomingReminders: Reminder[];
  todayFocusMinutes: number;
  contextChip?: ChatContextChip | null;
  history: ChatMessage[];
  userMessage: string;
  makeId: () => string;
}): Promise<{ text: string; actions: CoachAction[]; usage: TokenUsage }> {
  const persona = PERSONA_PRESETS[params.personaId];
  const context = buildContextSummary({
    userName: params.userName,
    goals: params.goals,
    upcomingReminders: params.upcomingReminders,
    todayFocusMinutes: params.todayFocusMinutes,
    contextChip: params.contextChip,
  });

  const actionInstructions = [
    'When it is genuinely helpful to change the user\'s app state (creating a study goal/habit, rescheduling a reminder, starting a focus timer, or logging completed minutes), append ONE fenced block at the very end of your reply:',
    '```vyo_actions',
    '[{"type":"start_timer","label":"Start 25m focus","summary":"Calculus timer for 25 min","payload":{"goalId":"...","goalTitle":"...","durationMinutes":25}}]',
    '```',
    'Supported action types and payload fields:',
    '- create_goal: { title, kind ("study"|"habit"), subject?, targetMinutesPerWeek?, examDate? ("YYYY-MM-DD"), priority? ("low"|"medium"|"high") }',
    '- reschedule_reminder: { reminderId?, minutesFromNow?, body? }',
    '- start_timer: { goalId?, goalTitle?, durationMinutes }',
    '- log_minutes: { goalId?, goalTitle?, minutes }',
    'Only include ```vyo_actions when proposing a concrete action. Never say you already changed it—the user taps the confirmation card to apply it.',
  ].join('\n');

  const systemPrompt = [
    persona.systemPrompt,
    params.customInstructions.trim()
      ? `Extra user instructions: ${params.customInstructions.trim()}`
      : '',
    'Keep answers concise, mobile-friendly, and practical. You can tutor concepts, quiz the user, or help plan study blocks.',
    actionInstructions,
    `--- LIVE CONTEXT ---\n${context}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const recentHistory = params.history.slice(-10).map((msg) => ({
    role: msg.role,
    content: msg.content,
  }));

  const userContent = params.contextChip
    ? `[Context: ${params.contextChip.label}${params.contextChip.detail ? ` — ${params.contextChip.detail}` : ''}]\n${params.userMessage}`
    : params.userMessage;

  const url = `${normalizeBaseUrl(params.baseUrl)}/chat/completions`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: buildHeaders(params.provider, params.apiKey),
      body: JSON.stringify({
        model: params.model.trim(),
        messages: [
          { role: 'system', content: systemPrompt },
          ...recentHistory,
          { role: 'user', content: userContent },
        ],
        temperature: 0.7,
        max_tokens: 900,
      }),
    },
    35000,
  );

  if (!res.ok) {
    const text = await res.text();
    throw classifyHttpError(res.status, text, params.model);
  }

  const data = await res.json();
  const rawContent = String(data?.choices?.[0]?.message?.content ?? '').trim();
  const usage = extractUsage(data);
  const { cleanText, actions } = parseCoachActions(rawContent, params.makeId);

  return {
    text: cleanText || 'I got an empty reply—try asking again or switching models.',
    actions,
    usage,
  };
}
