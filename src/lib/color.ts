/** Pick a readable accent colour from the object's photo (its most saturated hue). */
export async function accentFromPhoto(dataUrl: string): Promise<string> {
  const img = new Image(); img.src = dataUrl; await img.decode();
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 64, 64);
  const px = g.getImageData(0, 0, 64, 64).data;
  const bins = new Array(24).fill(0); const sat = new Array(24).fill(0);
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255, gg = px[i + 1] / 255, b = px[i + 2] / 255;
    const max = Math.max(r, gg, b), min = Math.min(r, gg, b), d = max - min;
    const l = (max + min) / 2; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (s < 0.35 || l < 0.15 || l > 0.85) continue;
    let h = 0;
    if (max === r) h = ((gg - b) / d) % 6; else if (max === gg) h = (b - r) / d + 2; else h = (r - gg) / d + 4;
    const bin = Math.floor((((h * 60) + 360) % 360) / 15);
    bins[bin] += s; sat[bin] += 1;
  }
  const best = bins.indexOf(Math.max(...bins));
  if (bins[best] < 20) return '#1f2a24'; // mostly grey/white objects: keep the ink accent
  const hue = best * 15 + 7;
  return `hsl(${hue} 70% 36%)`; // dark enough for white text on buttons
}
