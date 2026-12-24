import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { HALL, SCREEN, SCREEN_CENTER_Y } from './geometry';
import { drawFabric, drawHalo, drawPool, useCanvasTexture } from './textures';

export interface ScreenInfo { poster?: string; title: string; meta?: string }

const W = 1024, H = 576;

function wrap(c: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width > maxWidth) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

/** The picture on the screen before the trailer shows: poster, title and "now showing". */
function drawIdle(c: CanvasRenderingContext2D, info: ScreenInfo, img?: HTMLImageElement) {
  const bg = c.createRadialGradient(W * 0.3, H * 0.4, 30, W / 2, H / 2, W * 0.85);
  bg.addColorStop(0, '#22345c'); bg.addColorStop(1, '#04060c');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);

  const ph = H * 0.8, pw = ph * 2 / 3, px = W * 0.08, py = (H - ph) / 2;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.75)'; c.shadowBlur = 40; c.fillStyle = '#0a0c12';
  c.fillRect(px, py, pw, ph);
  c.restore();
  if (img && img.naturalWidth) {
    const s = Math.max(pw / img.naturalWidth, ph / img.naturalHeight);
    const sw = pw / s, sh = ph / s;
    c.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, px, py, pw, ph);
  } else {
    c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 3; c.strokeRect(px, py, pw, ph);
  }

  const tx = px + pw + W * 0.06;
  const maxW = W - tx - W * 0.06;
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#f5a623';
  c.font = `700 ${H * 0.042}px Inter, system-ui, sans-serif`;
  c.fillText('NOW SHOWING', tx, H * 0.34);
  c.fillStyle = '#ffffff';
  c.font = `800 ${H * 0.115}px Inter, system-ui, sans-serif`;
  const lines = wrap(c, info.title.toUpperCase(), maxW);
  lines.forEach((l, i) => c.fillText(l, tx, H * 0.34 + H * 0.14 * (i + 1)));
  if (info.meta) {
    c.fillStyle = 'rgba(255,255,255,0.65)';
    c.font = `500 ${H * 0.05}px Inter, system-ui, sans-serif`;
    c.fillText(info.meta, tx, H * 0.34 + H * 0.14 * (lines.length + 1) + H * 0.02);
  }
  // soft vignette
  const v = c.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.7);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}

/** The colour the poster leans towards, lifted so it works as light. Falls back to a cool blue. */
function lightTint(img: HTMLImageElement): string {
  try {
    const el = document.createElement('canvas');
    el.width = el.height = 8;
    const c = el.getContext('2d')!;
    c.drawImage(img, 0, 0, 8, 8);
    const d = c.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    const hsl = { h: 0, s: 0, l: 0 };
    new THREE.Color(r / n / 255, g / n / 255, b / n / 255).getHSL(hsl);
    return `#${new THREE.Color().setHSL(hsl.h, Math.max(hsl.s, 0.45), 0.62).getHexString()}`;
  } catch {
    return '#8fb0ff'; // a poster from another site can refuse to be read; that is fine
  }
}

function useIdleScreen(info: ScreenInfo) {
  const { tex, ctx } = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = W; el.height = H;
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return { tex: t, ctx: el.getContext('2d')! };
  }, []);
  const [tint, setTint] = useState('#8fb0ff');

  useEffect(() => {
    drawIdle(ctx, info);
    tex.needsUpdate = true;
    if (!info.poster) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      drawIdle(ctx, info, img);
      tex.needsUpdate = true;
      setTint(lightTint(img));
    };
    img.src = info.poster;
    return () => { cancelled = true; };
  }, [ctx, tex, info.poster, info.title, info.meta]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => tex.dispose(), [tex]);
  return { tex, tint };
}

/**
 * Everything on the screen wall: the lit screen, its frame, the glow behind it, the stage, and the picture's
 * light spilling onto the floor and into the room. The light follows the lights: strongest when the hall is dark.
 */
export function ScreenWall({ info, lightsOn, dimmed, lite }: { info: ScreenInfo; lightsOn: boolean; dimmed: boolean; lite: boolean }) {
  const { tex, tint } = useIdleScreen(info);
  const fabric = useCanvasTexture(128, drawFabric, [20, 1]);
  const halo = useCanvasTexture(128, drawHalo, [1, 1], false);
  const pool = useCanvasTexture(128, drawPool, [1, 1], false);

  const near = useRef<THREE.PointLight>(null);
  const far = useRef<THREE.PointLight>(null);
  const glows = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const strip = useRef<THREE.MeshBasicMaterial>(null);
  const level = useRef(0.6);

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const target = lightsOn ? 0.3 : dimmed ? 1 : 0.62;
    level.current = THREE.MathUtils.damp(level.current, target, 3, delta);
    // the picture changes all the time, so the light it throws does too
    const flicker = 0.9 + 0.1 * Math.sin(t * 1.9) * Math.sin(t * 0.7 + 1.3);
    const k = level.current * flicker;
    if (near.current) near.current.intensity = 70 * k;
    if (far.current) far.current.intensity = 34 * k;
    glows.current.forEach((m, i) => { if (m) m.opacity = (i === 0 ? 0.55 : 0.6) * k; });
    if (strip.current) strip.current.opacity = Math.min(1, 0.35 + 0.65 * level.current);
  });

  const stageW = SCREEN.width + 3.2;
  const stageD = 2.4;
  const top = SCREEN_CENTER_Y + SCREEN.height / 2;
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false } as const;

  return (
    <group>
      {/* wall behind the screen: dark acoustic fabric, so the glow has something to fall on */}
      <mesh position={[0, HALL.ceiling / 2, HALL.frontZ]}>
        <planeGeometry args={[HALL.halfWidth * 2, HALL.ceiling + 1]} />
        <meshStandardMaterial map={fabric} color="#4a4a52" roughness={1} />
      </mesh>

      {/* glow around the screen, like bias lighting behind a TV */}
      <mesh position={[0, SCREEN_CENTER_Y, HALL.frontZ + 0.02]}>
        <planeGeometry args={[SCREEN.width + 9, SCREEN.height + 6.5]} />
        <meshBasicMaterial ref={m => { glows.current[0] = m; }} map={halo} color={tint} opacity={0.55} {...additive} />
      </mesh>
      {/* light running up the wall above the screen */}
      <mesh position={[0, top + 1.6, HALL.frontZ + 0.02]} rotation={[0, 0, Math.PI]}>
        <planeGeometry args={[SCREEN.width + 2, 5]} />
        <meshBasicMaterial ref={m => { glows.current[1] = m; }} map={pool} color={tint} opacity={0.6} {...additive} />
      </mesh>

      {/* screen frame (black masking) and the picture */}
      <mesh position={[0, SCREEN_CENTER_Y, -0.12]}>
        <boxGeometry args={[SCREEN.width + 0.5, SCREEN.height + 0.4, 0.2]} />
        <meshBasicMaterial color="#020203" />
      </mesh>
      <mesh position={[0, SCREEN_CENTER_Y, 0]}>
        <planeGeometry args={[SCREEN.width, SCREEN.height]} />
        <meshBasicMaterial map={tex} toneMapped={false} />
      </mesh>

      {/* low stage in front of the screen, with a light along its edge */}
      <mesh position={[0, -0.31 + 0.2, HALL.frontZ + stageD / 2]}>
        <boxGeometry args={[stageW, 0.4, stageD]} />
        <meshStandardMaterial color="#17130f" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.03, HALL.frontZ + stageD + 0.012]}>
        <boxGeometry args={[stageW, 0.035, 0.03]} />
        <meshBasicMaterial ref={strip} color={tint} toneMapped={false} transparent />
      </mesh>

      {/* the picture's light on the floor in front of the screen */}
      <mesh position={[0, -0.28, HALL.frontZ + stageD + 4.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[SCREEN.width * 1.5, 9.5]} />
        <meshBasicMaterial ref={m => { glows.current[2] = m; }} map={pool} color={tint} opacity={0.6} {...additive} />
      </mesh>

      {/* the same light reaching the seats */}
      <pointLight ref={near} position={[0, SCREEN_CENTER_Y, 3.2]} intensity={50} distance={24} color={tint} />
      {!lite && <pointLight ref={far} position={[0, SCREEN_CENTER_Y + 1.5, 13]} intensity={24} distance={22} color={tint} />}
    </group>
  );
}
