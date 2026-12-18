import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

/** Full-screen viewfinder. Calls onShot with a JPEG blob, onGallery to fall back to the file picker. */
export function Camera({ onShot, onGallery, onClose }: { onShot: (b: Blob) => void; onGallery: () => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [ready, setReady] = useState(false);
  const [flash, setFlash] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let dead = false;
    setReady(false);
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (dead) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        if (video.current) { video.current.srcObject = s; video.current.play().then(() => setReady(true)).catch(() => setReady(true)); }
      })
      .catch(() => setError('Point can\u2019t use the camera here. Choose a photo instead.'));
    return () => { dead = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [facing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);

  const shoot = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    setFlash(true);
    navigator.vibrate?.(30);
    c.toBlob((b) => { if (b) setTimeout(() => onShot(b), 180); }, 'image/jpeg', 0.9);
  };

  return (
    <div className="cam" role="dialog" aria-modal="true" aria-label="Camera">
      <video ref={video} playsInline muted className={facing === 'user' ? 'mirror' : ''} />
      {flash && <div className="cam-flash" />}
      <div className="cam-top">
        <button className="cam-round" onClick={onClose} aria-label="Close camera"><Icon name="x" size={20} /></button>
        <span className="glass-pill"><span className="live-dot" />Point at anything</span>
        <span style={{ width: 44 }} />
      </div>
      <div className="cam-frame" aria-hidden="true"><i className="tl" /><i className="tr" /><i className="bl" /><i className="br" /></div>
      <p className="cam-hint">{error || (ready ? 'Fill the frame with the object and its labels' : 'Starting the camera…')}</p>
      <div className="cam-bar">
        <button className="cam-round" onClick={onGallery} aria-label="Choose a photo"><Icon name="image" size={22} /></button>
        <button className="cam-shutter" onClick={shoot} disabled={!ready} aria-label="Take the photo"><i /></button>
        <button className="cam-round" onClick={() => setFacing(facing === 'environment' ? 'user' : 'environment')} aria-label="Switch camera"><Icon name="flip" size={21} /></button>
      </div>
    </div>
  );
}
