import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/** A texture drawn once on a canvas (no image files to download). */
export function useCanvasTexture(
  size: number | [number, number],
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat: [number, number] = [1, 1],
  tile = true,
) {
  const tex = useMemo(() => {
    const [w, h] = typeof size === 'number' ? [size, size] : size;
    const el = document.createElement('canvas');
    el.width = w; el.height = h;
    draw(el.getContext('2d')!, w, h);
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    t.anisotropy = 8;
    return t;
    // textures are generated once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/** Dark carpet with a small repeating orange spark. */
export function drawCarpet(c: CanvasRenderingContext2D, w: number, s = w) {
  c.fillStyle = '#2b2a33'; c.fillRect(0, 0, w, s);
  for (let i = 0; i < 2200; i++) {
    c.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.22)';
    c.fillRect(Math.random() * w, Math.random() * s, 2, 2);
  }
  c.fillStyle = '#e8742c';
  for (const [x, y] of [[w * 0.25, s * 0.25], [w * 0.75, s * 0.75]]) {
    c.beginPath();
    c.moveTo(x, y - 11); c.lineTo(x + 5, y); c.lineTo(x, y + 11); c.lineTo(x - 5, y);
    c.closePath(); c.fill();
  }
}

/** Vertical fabric ribs for the acoustic walls. */
export function drawFabric(c: CanvasRenderingContext2D, w: number, s = w) {
  c.fillStyle = '#3a3a42'; c.fillRect(0, 0, w, s);
  for (let x = 0; x < w; x += 4) {
    c.fillStyle = `rgba(255,255,255,${Math.random() * 0.09})`;
    c.fillRect(x, 0, 2, s);
  }
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, 0, 3, s);
}

/** Soft pool of light, brightest along the top edge: wall washes, sconce glows and the cove glow. */
export function drawPool(c: CanvasRenderingContext2D, s: number) {
  const g = c.createRadialGradient(s / 2, 0, 0, s / 2, 0, s);
  g.addColorStop(0, 'rgba(255,238,210,0.75)');
  g.addColorStop(0.45, 'rgba(255,230,195,0.2)');
  g.addColorStop(1, 'rgba(255,220,180,0)');
  c.fillStyle = g; c.fillRect(0, 0, s, s);
}

/** Cone of light under a downlight. */
export function drawBeam(c: CanvasRenderingContext2D, s: number) {
  const g = c.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, 'rgba(255,240,215,0.5)');
  g.addColorStop(1, 'rgba(255,240,215,0)');
  c.fillStyle = g; c.fillRect(0, 0, s, s);
}

/** White glow that fades to nothing at the edge: halos, spill and the glow under selected seats. */
export function drawHalo(c: CanvasRenderingContext2D, s: number) {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, s, s);
}

/** Dark soft blob: the contact shadow under a seat. */
export function drawBlob(c: CanvasRenderingContext2D, s: number) {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.9)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, s, s);
}

/** Projector beam: dense at the booth, thinner towards the screen, soft at the sides. */
export function drawShaft(c: CanvasRenderingContext2D, w: number, h: number) {
  const v = c.createLinearGradient(0, 0, 0, h);   // top of the canvas is the screen end
  v.addColorStop(0, 'rgba(255,255,255,0.1)');
  v.addColorStop(1, 'rgba(255,255,255,1)');
  c.fillStyle = v; c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'destination-in';
  const u = c.createLinearGradient(0, 0, w, 0);
  u.addColorStop(0, 'rgba(0,0,0,0)'); u.addColorStop(0.3, 'rgba(0,0,0,1)');
  u.addColorStop(0.7, 'rgba(0,0,0,1)'); u.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = u; c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'source-over';
}
