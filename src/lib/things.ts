// "My things": every object you point at is kept on this device with its app,
// its live state (ticked doses, chosen options) and its reminders.

export interface Reminder { title: string; times: string[]; days: number; note?: string; from: number }
export interface Thing {
  id: string;
  title: string;
  thumb: string; // small JPEG data URL
  photo: string; // larger JPEG base64 for follow-up questions
  program: string;
  lang: string;
  stickerId?: string;
  state?: Record<string, unknown>;
  reminders?: Reminder[];
  createdAt: number;
  updatedAt: number;
}

const KEY = 'point.things.v1';
const MAX = 24;

function read(): Thing[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
function write(list: Thing[]) {
  // Keep the newest; drop the oldest if storage is full.
  let l = list.slice(0, MAX);
  for (;;) {
    try { localStorage.setItem(KEY, JSON.stringify(l)); return; } catch {
      if (l.length <= 1) return; l = l.slice(0, -1);
    }
  }
}

export const listThings = () => read().sort((a, b) => b.updatedAt - a.updatedAt);
export const getThing = (id: string) => read().find((t) => t.id === id);

export function upsertThing(t: Partial<Thing> & { id: string }) {
  const list = read();
  const i = list.findIndex((x) => x.id === t.id);
  const now = Date.now();
  if (i >= 0) list[i] = { ...list[i], ...t, updatedAt: now };
  else list.unshift({ createdAt: now, updatedAt: now, title: '', thumb: '', photo: '', program: '', lang: 'en', ...t } as Thing);
  write(list);
}

export function removeThing(id: string) { write(read().filter((t) => t.id !== id)); }

export const newThingId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Today's doses still to come, as "HH:MM" strings, across a thing's reminders. */
export function upcomingToday(t: Thing): string[] {
  const now = new Date(); const hm = now.getHours() * 60 + now.getMinutes();
  const out: string[] = [];
  for (const r of t.reminders ?? []) {
    const dayIdx = Math.floor((now.getTime() - new Date(r.from).setHours(0, 0, 0, 0)) / 86_400_000);
    if (dayIdx < 0 || dayIdx >= r.days) continue;
    for (const s of r.times) { const [h, m] = s.split(':').map(Number); if (h * 60 + m >= hm) out.push(s); }
  }
  return out.sort();
}
