import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, user } from './firebase';

/** One thing that happened on a shared object, seen by everyone who scans its sticker. */
export interface LiveEvent { kind: 'timer' | 'remind' | 'note'; text: string; at: number; who: string; endsAt?: number; label?: string }
export interface Live { state: Record<string, unknown>; events: LiveEvent[]; by: string; updatedAt: number }

/** A short, friendly name for this device, so others see who did what ("Kitchen phone"). */
export function deviceName(): string {
  let n = localStorage.getItem('point.device');
  if (!n) {
    const kind = /Android|iPhone|iPad/i.test(navigator.userAgent) ? 'phone' : 'laptop';
    const tag = ['Blue', 'Green', 'Amber', 'Coral', 'Teal', 'Plum', 'Sky', 'Olive'][Math.floor(Math.random() * 8)];
    n = `${tag} ${kind}`;
    localStorage.setItem('point.device', n);
  }
  return n;
}
const myId = (() => { let i = sessionStorage.getItem('point.tab'); if (!i) { i = crypto.randomUUID().slice(0, 8); sessionStorage.setItem('point.tab', i); } return i; })();

export function watchLive(id: string, cb: (l: Live, mine: boolean) => void): () => void {
  let stop = () => {};
  let dead = false;
  user.then(() => {
    if (dead) return;
    stop = onSnapshot(doc(db, 'pointLive', id), (s) => {
      if (!s.exists() || s.metadata.hasPendingWrites) return;
      const l = s.data() as Live;
      cb(l, l.by === myId);
    }, () => {});
  });
  return () => { dead = true; stop(); };
}

export async function pushLive(id: string, state: Record<string, unknown>, events: LiveEvent[]) {
  await user;
  const clean = JSON.parse(JSON.stringify(state ?? {}));
  await setDoc(doc(db, 'pointLive', id), { state: clean, events: events.slice(-20), by: myId, updatedAt: Date.now() });
}
