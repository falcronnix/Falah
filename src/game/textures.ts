import * as THREE from 'three';
import { MapId } from './types';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGroundTextureSet(
  mapId: MapId,
  maxAnisotropy: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const [albedoCanvas, ctx] = createCanvas(size);
  const [bumpCanvas, bctx] = createCanvas(size);
  const rand = mulberry32(mapId.length * 9173 + mapId.charCodeAt(0) * 97);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  if (mapId === 'tropical_island') {
    ctx.fillStyle = '#4e7f3a';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 36; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 24 + rand() * 54;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, rad);
      if (i % 3 === 0) {
        grad.addColorStop(0, 'rgba(202, 180, 128, 0.42)');
        grad.addColorStop(1, 'rgba(202, 180, 128, 0)');
      } else if (i % 2 === 0) {
        grad.addColorStop(0, 'rgba(104, 152, 62, 0.48)');
        grad.addColorStop(1, 'rgba(104, 152, 62, 0)');
      } else {
        grad.addColorStop(0, 'rgba(54, 96, 36, 0.45)');
        grad.addColorStop(1, 'rgba(54, 96, 36, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 5600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 2 + rand() * 4;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(122, 174, 76, 0.45)' : 'rgba(42, 78, 28, 0.42)';
      ctx.fillRect(x, y, 1.8, len);
      const bv = rand() > 0.5 ? 168 : 98;
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, len);
    }
  } else if (mapId === 'modern_city') {
    ctx.fillStyle = '#272d36';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 28; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 28 + rand() * 64;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, rad);
      grad.addColorStop(0, i % 2 === 0 ? 'rgba(20, 26, 36, 0.42)' : 'rgba(66, 76, 92, 0.25)');
      grad.addColorStop(1, 'rgba(30, 36, 46, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 7200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = 30 + Math.floor(rand() * 38);
      ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
      ctx.fillRect(x, y, 1.8, 1.8);
      const bv = 110 + Math.floor(rand() * 45);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 2);
    }
    ctx.strokeStyle = 'rgba(12, 17, 26, 0.65)';
    ctx.lineWidth = 2.5;
    bctx.strokeStyle = '#3a3a3a';
    bctx.lineWidth = 3;
    for (let g = 0; g < size; g += 128) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();

      bctx.beginPath();
      bctx.moveTo(g, 0);
      bctx.lineTo(g, size);
      bctx.moveTo(0, g);
      bctx.lineTo(size, g);
      bctx.stroke();
    }
  } else if (mapId === 'military_base') {
    ctx.fillStyle = '#474f43';
    ctx.fillRect(0, 0, size, size);
    for (let gx = 0; gx < size; gx += 128) {
      for (let gy = 0; gy < size; gy += 128) {
        const shade = 65 + Math.floor(rand() * 18);
        ctx.fillStyle = `rgb(${shade},${shade + 7},${shade - 2})`;
        ctx.fillRect(gx + 2, gy + 2, 124, 124);
        ctx.strokeStyle = 'rgba(24, 28, 22, 0.72)';
        ctx.lineWidth = 4;
        ctx.strokeRect(gx, gy, 128, 128);
        bctx.strokeStyle = '#383838';
        bctx.lineWidth = 4;
        bctx.strokeRect(gx, gy, 128, 128);
      }
    }
    for (let i = 0; i < 4800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(98,108,92,0.32)' : 'rgba(34,38,32,0.35)';
      ctx.fillRect(x, y, 2, 2);
      const bv = 108 + Math.floor(rand() * 44);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 2);
    }
  } else if (mapId === 'snow_outpost') {
    ctx.fillStyle = '#d7e6f5';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 38; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 26 + rand() * 58;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, rad);
      grad.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.65)' : 'rgba(148,184,218,0.4)');
      grad.addColorStop(1, 'rgba(220,235,248,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 5000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(140,175,210,0.3)';
      ctx.fillRect(x, y, 2, 2);
      const bv = 120 + Math.floor(rand() * 45);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 2);
    }
  } else if (mapId === 'cyber_metro') {
    ctx.fillStyle = '#111328';
    ctx.fillRect(0, 0, size, size);
    for (let gx = 0; gx < size; gx += 64) {
      for (let gy = 0; gy < size; gy += 64) {
        ctx.fillStyle = (gx + gy) % 128 === 0 ? '#181b38' : '#13162e';
        ctx.fillRect(gx + 1, gy + 1, 62, 62);
      }
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    for (let g = 0; g < size; g += 128) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(232, 121, 249, 0.28)';
    ctx.lineWidth = 1.5;
    for (let g = 64; g < size; g += 128) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }
  } else if (mapId === 'emerald_forest') {
    ctx.fillStyle = '#334d34';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 42; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 20 + rand() * 46;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, rad);
      grad.addColorStop(0, i % 3 === 0 ? 'rgba(92, 74, 48, 0.5)' : 'rgba(64, 118, 56, 0.45)');
      grad.addColorStop(1, 'rgba(40, 70, 38, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 6000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(96, 148, 72, 0.42)' : 'rgba(52, 42, 26, 0.42)';
      ctx.fillRect(x, y, 2.2, 2.2);
      const bv = rand() > 0.5 ? 162 : 95;
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 2);
    }
  } else if (mapId === 'harbor_port') {
    ctx.fillStyle = '#3c4654';
    ctx.fillRect(0, 0, size, size);
    for (let gx = 0; gx < size; gx += 128) {
      for (let gy = 0; gy < size; gy += 128) {
        const s = 54 + Math.floor(rand() * 18);
        ctx.fillStyle = `rgb(${s},${s + 8},${s + 16})`;
        ctx.fillRect(gx + 2, gy + 2, 124, 124);
        ctx.strokeStyle = 'rgba(18, 24, 34, 0.72)';
        ctx.lineWidth = 3;
        ctx.strokeRect(gx, gy, 128, 128);
      }
    }
    ctx.fillStyle = 'rgba(245, 158, 11, 0.36)';
    ctx.fillRect(0, 250, size, 8);
    for (let i = 0; i < 4500; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(90,104,120,0.3)' : 'rgba(26,32,42,0.35)';
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    // desert_arena
    ctx.fillStyle = '#cc975c';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const wave = Math.sin((y / size) * Math.PI * 16) * 0.5 + 0.5;
      const alpha = 0.14 + wave * 0.14;
      ctx.fillStyle = wave > 0.5 ? `rgba(242, 206, 152, ${alpha})` : `rgba(165, 110, 56, ${alpha})`;
      ctx.fillRect(0, y, size, 1);
      const bv = Math.round(112 + wave * 42);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(0, y, size, 1);
    }
    for (let i = 0; i < 4800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = rand() > 0.9 ? 3 : 1.8;
      ctx.fillStyle = rand() > 0.48 ? 'rgba(245,216,172,0.38)' : 'rgba(138,88,42,0.38)';
      ctx.fillRect(x, y, r, r);
      const bv = rand() > 0.5 ? 162 : 95;
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, r, r);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(22, 22);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(22, 22);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export type StructureTexKind = 'concrete' | 'wood' | 'metal' | 'sandstone' | 'hazard' | 'facade' | 'ice' | 'cyber' | 'container';

export function createStructureTextureSet(
  kind: StructureTexKind,
  maxAnisotropy: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const [canvas, ctx] = createCanvas(size);
  const [bCanvas, bctx] = createCanvas(size);
  const rand = mulberry32(kind.length * 4129 + kind.charCodeAt(0) * 131);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  if (kind === 'concrete') {
    ctx.fillStyle = '#8b939e';
    ctx.fillRect(0, 0, size, size);
    for (let gy = 0; gy < size; gy += 128) {
      for (let gx = 0; gx < size; gx += 128) {
        const v = 132 + Math.floor(rand() * 20);
        ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
        ctx.fillRect(gx + 2, gy + 2, 124, 124);
        ctx.strokeStyle = 'rgba(34,40,48,0.58)';
        ctx.lineWidth = 3;
        ctx.strokeRect(gx, gy, 128, 128);
        bctx.strokeStyle = '#363636';
        bctx.lineWidth = 4;
        bctx.strokeRect(gx, gy, 128, 128);
      }
    }
    for (let i = 0; i < 4000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = 105 + Math.floor(rand() * 60);
      ctx.fillStyle = `rgba(${v},${v},${v + 4},0.28)`;
      ctx.fillRect(x, y, 2, 2);
    }
  } else if (kind === 'wood') {
    ctx.fillStyle = '#7c5231';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 32) {
      const tone = Math.floor(rand() * 24);
      ctx.fillStyle = `rgb(${115 + tone},${76 + Math.floor(tone * 0.7)},${44 + Math.floor(tone * 0.5)})`;
      ctx.fillRect(0, y + 1, size, 30);
      ctx.fillStyle = 'rgba(42,24,12,0.75)';
      ctx.fillRect(0, y, size, 2.5);
      bctx.fillStyle = '#333333';
      bctx.fillRect(0, y, size, 3);
    }
  } else if (kind === 'metal') {
    ctx.fillStyle = '#4e5966';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(20, 26, 34, 0.78)';
    ctx.lineWidth = 4;
    bctx.strokeStyle = '#303030';
    bctx.lineWidth = 4;
    for (let p = 0; p < size; p += 128) {
      ctx.strokeRect(p + 2, 2, 124, size - 4);
      ctx.strokeRect(2, p + 2, size - 4, 124);
      bctx.strokeRect(p + 2, 2, 124, size - 4);
      bctx.strokeRect(2, p + 2, size - 4, 124);
    }
  } else if (kind === 'sandstone') {
    ctx.fillStyle = '#c99862';
    ctx.fillRect(0, 0, size, size);
    const rowH = 64;
    const colW = 128;
    for (let row = 0; row < size / rowH; row++) {
      const offset = (row % 2) * (colW / 2);
      for (let col = -1; col < size / colW + 1; col++) {
        const bx = col * colW + offset;
        const by = row * rowH;
        const warm = Math.floor(rand() * 24);
        ctx.fillStyle = `rgb(${190 + warm},${144 + Math.floor(warm * 0.7)},${90 + Math.floor(warm * 0.5)})`;
        ctx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);
        ctx.strokeStyle = 'rgba(112, 72, 34, 0.52)';
        ctx.lineWidth = 3;
        ctx.strokeRect(bx, by, colW, rowH);
      }
    }
  } else if (kind === 'facade') {
    ctx.fillStyle = '#182235';
    ctx.fillRect(0, 0, size, size);
    for (let gy = 0; gy < size; gy += 64) {
      for (let gx = 0; gx < size; gx += 64) {
        const litRoll = rand();
        if (litRoll > 0.62) {
          ctx.fillStyle = litRoll > 0.85 ? '#38bdf8' : '#fbbf24';
          ctx.globalAlpha = 0.55 + rand() * 0.35;
        } else {
          ctx.fillStyle = '#24344d';
          ctx.globalAlpha = 0.9;
        }
        ctx.fillRect(gx + 7, gy + 9, 50, 44);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, gy, size, 6);
    }
  } else if (kind === 'ice') {
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rand() * size, rand() * size);
      ctx.lineTo(rand() * size, rand() * size);
      ctx.stroke();
    }
  } else if (kind === 'cyber') {
    ctx.fillStyle = '#17153b';
    ctx.fillRect(0, 0, size, size);
    for (let gy = 0; gy < size; gy += 64) {
      for (let gx = 0; gx < size; gx += 64) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
        ctx.strokeRect(gx + 2, gy + 2, 60, 60);
        if (rand() > 0.68) {
          ctx.fillStyle = rand() > 0.5 ? '#e879f9' : '#22d3ee';
          ctx.fillRect(gx + 16, gy + 26, 32, 8);
        }
      }
    }
  } else if (kind === 'container') {
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 24) {
      ctx.fillStyle = x % 48 === 0 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.08)';
      ctx.fillRect(x, 0, 12, size);
      bctx.fillStyle = x % 48 === 0 ? '#505050' : '#b8b8b8';
      bctx.fillRect(x, 0, 12, size);
    }
    ctx.strokeStyle = '#450a0a';
    ctx.lineWidth = 14;
    ctx.strokeRect(0, 0, size, size);
  } else {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#18181b';
    for (let i = -size; i < size * 2; i += 48) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 24, 0);
      ctx.lineTo(i - size + 24, size);
      ctx.lineTo(i - size, size);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 22;
    ctx.strokeRect(0, 0, size, size);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createStructureTexture(
  kind: StructureTexKind,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  return createStructureTextureSet(kind, maxAnisotropy).map;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = createCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
  grad.addColorStop(0.52, 'rgba(0, 0, 0, 0.3)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
