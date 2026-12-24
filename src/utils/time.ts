export function getDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getStartOfWeekKey(date: Date = new Date()): string {
  const copy = new Date(date);
  const day = copy.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  copy.setDate(copy.getDate() + diff);
  return getDateKey(copy);
}

export function parseTimeHHMM(hhmm: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return { hour: 9, minute: 0 };
  const hour = Math.max(0, Math.min(23, Number(match[1])));
  const minute = Math.max(0, Math.min(59, Number(match[2])));
  return { hour, minute };
}

export function formatTimeHHMM(hhmm: string): string {
  const { hour, minute } = parseTimeHHMM(hhmm);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function formatDateTimeShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const todayKey = getDateKey(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = getDateKey(tomorrow);
  const key = getDateKey(date);

  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (key === todayKey) return `Today · ${time}`;
  if (key === tomorrowKey) return `Tomorrow · ${time}`;
  const weekday = date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  return `${weekday} · ${time}`;
}

export function formatRelativeTime(iso: string): string {
  const target = new Date(iso).getTime();
  const diffMs = target - Date.now();
  const absMin = Math.round(Math.abs(diffMs) / 60000);
  if (absMin < 1) return diffMs >= 0 ? 'Now' : 'Just now';
  if (absMin < 60) return diffMs >= 0 ? `in ${absMin}m` : `${absMin}m ago`;
  const hrs = Math.floor(absMin / 60);
  const mins = absMin % 60;
  if (hrs < 24) {
    const label = mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
    return diffMs >= 0 ? `in ${label}` : `${label} ago`;
  }
  const days = Math.floor(hrs / 24);
  return diffMs >= 0 ? `in ${days}d` : `${days}d ago`;
}

export function formatTimerSeconds(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function daysUntilDate(dateStr?: string): number | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

export function isInQuietHours(date: Date, startHHMM: string, endHHMM: string): boolean {
  const s = parseTimeHHMM(startHHMM);
  const e = parseTimeHHMM(endHHMM);
  const start = s.hour * 60 + s.minute;
  const end = e.hour * 60 + e.minute;
  const current = minutesOfDay(date);

  if (start === end) return false;
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight window, e.g. 22:30 -> 07:30
  return current >= start || current < end;
}

export function shiftOutOfQuietHours(date: Date, startHHMM: string, endHHMM: string): Date {
  if (!isInQuietHours(date, startHHMM, endHHMM)) return date;
  const e = parseTimeHHMM(endHHMM);
  const shifted = new Date(date);
  const cur = minutesOfDay(date);
  const endMin = e.hour * 60 + e.minute;
  if (cur >= endMin) {
    shifted.setDate(shifted.getDate() + 1);
  }
  shifted.setHours(e.hour, e.minute, 0, 0);
  return shifted;
}

export function getGreeting(date: Date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function computeStreakDays(doneDateKeys: string[]): number {
  const set = new Set(doneDateKeys);
  if (set.size === 0) return 0;

  let streak = 0;
  const cursor = new Date();
  // Allow streak to continue if today isn't logged yet but yesterday was
  if (!set.has(getDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!set.has(getDateKey(cursor))) {
      return 0;
    }
  }
  while (set.has(getDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function isValidHHMM(value: string): boolean {
  return /^([01]?\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}
