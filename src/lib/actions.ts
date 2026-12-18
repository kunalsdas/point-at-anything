// Real-world actions the generated apps can run: reminders, timers, calls.

const pad = (n: number) => String(n).padStart(2, '0');
const icsDate = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');

/** Normalise "8:00", "08:00", "8 AM", "20:30" to "HH:MM"; null if unreadable. */
export function normTime(s: string): string | null {
  const m = String(s).trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2] ?? 0); const ap = m[3]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : null;
}

/** A calendar file with one daily-repeating event (and alarm) per time. */
export function reminderIcs(title: string, times: string[], days: number, note = '') {
  const start = new Date();
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Point//Reminders//EN', 'CALSCALE:GREGORIAN'];
  times.forEach((t, i) => {
    const [h, m] = t.split(':').map(Number);
    const d = new Date(start); d.setHours(h, m, 0, 0);
    if (d.getTime() < start.getTime() - 60_000) d.setDate(d.getDate() + 1); // first occurrence still ahead
    lines.push('BEGIN:VEVENT', `UID:${Date.now()}-${i}@point-at-anything`, `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(d)}`, `DURATION:PT10M`,
      `SUMMARY:${esc(title)}`, note ? `DESCRIPTION:${esc(note)}` : '', `RRULE:FREQ=DAILY;COUNT=${Math.max(1, Math.round(days))}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.filter(Boolean).join('\r\n');
}

export function downloadIcs(name: string, ics: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `${name.replace(/[^\w\- ]+/g, '').slice(0, 40) || 'reminders'}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function notify(title: string, body: string) {
  try {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission !== 'granted') return false;
    new Notification(title, { body, icon: '/favicon.svg' });
    navigator.vibrate?.([200, 100, 200]);
    return true;
  } catch { return false; }
}

/** While the page is open, fire today's remaining reminder times as notifications. */
export function scheduleToday(title: string, times: string[], note = '') {
  const now = Date.now();
  for (const t of times) {
    const [h, m] = t.split(':').map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    const ms = d.getTime() - now;
    if (ms > 0 && ms < 24 * 3_600_000) setTimeout(() => notify(title, note || `It's ${t}`), ms);
  }
}

// ----------------------------------------------------------------- timer ---
export interface RunningTimer { label: string; endsAt: number; minutes: number; thingId?: string }
const TKEY = 'point.timer.v1';
export const readTimer = (): RunningTimer | null => { try { return JSON.parse(localStorage.getItem(TKEY) || 'null'); } catch { return null; } };
export const writeTimer = (t: RunningTimer | null) => (t ? localStorage.setItem(TKEY, JSON.stringify(t)) : localStorage.removeItem(TKEY));
