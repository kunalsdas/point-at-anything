import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, user } from './firebase';

export interface SavedApp {
  title: string;
  program: string;
  lang: string;
  thumb: string; // small JPEG data URL, so the shared app can keep answering
  uid: string;
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const shortId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHABET[b % ALPHABET.length]).join('');

/** Save an object's app; returns its short id for the link and QR sticker. */
export async function saveApp(a: Omit<SavedApp, 'uid'>): Promise<string> {
  const u = await user;
  const id = shortId();
  await setDoc(doc(db, 'pointApps', id), { ...a, uid: u.uid, createdAt: serverTimestamp() });
  return id;
}

export async function loadApp(id: string): Promise<SavedApp | null> {
  await user;
  const s = await getDoc(doc(db, 'pointApps', id));
  return s.exists() ? (s.data() as SavedApp) : null;
}

// Stickers always link to the public site (the saved apps live in the same Firestore),
// so a QR printed from a local build still works when scanned.
const PUBLIC_ORIGIN = 'https://point-at-anything.web.app';
export const appUrl = (id: string) => `${['localhost', '127.0.0.1'].includes(location.hostname) ? PUBLIC_ORIGIN : location.origin}/a/${id}`;

/** Downscale an image (file, blob or element) to a JPEG; returns base64 without the data: prefix. */
export async function toJpeg(src: Blob | HTMLImageElement | HTMLVideoElement, max = 1024, quality = 0.85): Promise<string> {
  let el: CanvasImageSource, w: number, h: number;
  if (src instanceof Blob) {
    const bmp = await createImageBitmap(src);
    el = bmp; w = bmp.width; h = bmp.height;
  } else if (src instanceof HTMLVideoElement) {
    el = src; w = src.videoWidth; h = src.videoHeight;
  } else { el = src; w = src.naturalWidth; h = src.naturalHeight; }
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality).split(',')[1];
}
