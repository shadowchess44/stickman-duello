/** Kodla üretilen PBR dokular (canvas tabanlı). Dış dosya indirilmez. */

import * as THREE from 'three';

export interface TextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  /** Opsiyonel: emissive map (neon set için) */
  emissiveMap?: THREE.CanvasTexture;
}

const _cache = new Map<string, TextureSet>();

export function getCachedTextureSet(name: string, build: () => TextureSet): TextureSet {
  if (_cache.has(name)) return _cache.get(name)!;
  const ts = build();
  _cache.set(name, ts);
  return ts;
}

// ---------- Gürültü yardımcıları ----------

function hash2(ix: number, iy: number, seed: number): number {
  let h = ix * 374761393 + iy * 668265263 + seed * 1442695041;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

/** Periodik (tileable) value noise. */
function vnoise(x: number, y: number, seed: number, period: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a * (1 - sx) * (1 - sy) + b * sx * (1 - sy) + c * (1 - sx) * sy + d * sx * sy;
}

function fbm(x: number, y: number, seed: number, oct: number, period: number): number {
  let v = 0;
  let a = 0.5;
  let f = 1;
  let p = period;
  for (let i = 0; i < oct; i++) {
    v += a * vnoise(x * f, y * f, seed + i * 100, p);
    f *= 2;
    a *= 0.5;
    p = Math.max(2, Math.floor(p / 2));
  }
  return v;
}

// ---------- Genel doku üretici ----------

type PixelFn = (u: number, v: number, ix: number, iy: number) => {
  r: number;
  g: number;
  b: number;
  h: number; // yükseklik 0..1 (normal map için)
  rough: number; // 0..1
  emissive?: number; // 0..1
};

function buildSet(size: number, fn: PixelFn, strength: number = 3.0, emissive = false): TextureSet {
  const w = size;
  const h = size;
  const albedo = new ImageData(w, h);
  const rough = new ImageData(w, h);
  const height = new Float32Array(w * h);
  const emis = emissive ? new ImageData(w, h) : null;

  let idx = 0;
  for (let iy = 0; iy < h; iy++) {
    for (let ix = 0; ix < w; ix++) {
      const u = ix / w;
      const v = iy / h;
      const out = fn(u, v, ix, iy);
      albedo.data[idx] = out.r;
      albedo.data[idx + 1] = out.g;
      albedo.data[idx + 2] = out.b;
      albedo.data[idx + 3] = 255;
      rough.data[idx] = Math.round(clamp01(out.rough) * 255);
      rough.data[idx + 1] = rough.data[idx];
      rough.data[idx + 2] = rough.data[idx];
      rough.data[idx + 3] = 255;
      height[iy * w + ix] = out.h;
      if (emis) {
        const e = Math.round(clamp01(out.emissive ?? 0) * 255);
        emis.data[idx] = e;
        emis.data[idx + 1] = e;
        emis.data[idx + 2] = e;
        emis.data[idx + 3] = 255;
      }
      idx += 4;
    }
  }

  // Normal map (sobel) — tileable
  const normal = new ImageData(w, h);
  for (let iy = 0; iy < h; iy++) {
    for (let ix = 0; ix < w; ix++) {
      const hL = height[iy * w + ((ix - 1 + w) % w)];
      const hR = height[iy * w + ((ix + 1) % w)];
      const hU = height[((iy - 1 + h) % h) * w + ix];
      const hD = height[((iy + 1) % h) * w + ix];
      // canvas y aşağı; UV v yukarı → dh/dv = hU - hD
      const dx = (hR - hL) * strength;
      const dy = (hU - hD) * strength;
      const nz = 1.0;
      const len = Math.hypot(dx, dy, nz) || 1;
      const nx = dx / len;
      const ny = dy / len;
      const nzv = nz / len;
      const i = (iy * w + ix) * 4;
      normal.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      normal.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal.data[i + 2] = Math.round((nzv * 0.5 + 0.5) * 255);
      normal.data[i + 3] = 255;
    }
  }

  const mkTex = (data: ImageData): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.putImageData(data, 0, 0);
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };

  const map = mkTex(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughMap = mkTex(rough);
  const normalMap = mkTex(normal);

  const set: TextureSet = { map, normalMap, roughnessMap: roughMap };
  if (emis) {
    const em = mkTex(emis);
    em.colorSpace = THREE.SRGBColorSpace;
    set.emissiveMap = em;
  }
  return set;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ---------- Doku setleri ----------

export function woodTextureSet(): TextureSet {
  return getCachedTextureSet('wood', () =>
    buildSet(512, (u, v, ix, iy) => {
      const period = 256;
      const planks = 4;
      const plank = Math.floor(v * planks);
      const localV = (v * planks) % 1;
      const seam = localV < 0.04 || localV > 0.96;
      // tahta damarı boyuna (u)
      const grain = fbm(u * 3, v * 22 + plank * 3, 10, 4, period);
      const knot = fbm(u * 8 + plank, v * 8, 20, 2, period);
      const crack = vnoise(u * 14, v * 6, 30, period) > 0.82 ? 0.4 : 0;
      const worn = fbm(u * 5, v * 5, 40, 2, period);
      // renk: koyu esmer ahşap → açık bal rengi
      const baseR = 0.34 + grain * 0.28 + worn * 0.12;
      const baseG = 0.22 + grain * 0.18 + worn * 0.08;
      const baseB = 0.12 + grain * 0.09 + worn * 0.05;
      const dark = seam ? 0.08 : 0;
      const r = (baseR - dark) * 255;
      const g = (baseG - dark * 0.9) * 255;
      const b = (baseB - dark * 0.7) * 255;
      // yükseklik: damar + çatlak + zımpara aşınması
      const h = 0.55 + grain * 0.25 - (seam ? 0.35 : 0) - crack * 0.4 + (worn > 0.6 ? 0.05 : 0);
      // roughness: aşınmış yerler daha parlak
      const rough = 0.78 - worn * 0.22 + (seam ? 0.15 : 0) - (knot > 0.7 ? 0.08 : 0);
      return {
        r: Math.round(clamp01(r / 255) * 255),
        g: Math.round(clamp01(g / 255) * 255),
        b: Math.round(clamp01(b / 255) * 255),
        h: clamp01(h),
        rough: clamp01(rough),
      };
    }, 3.2),
  );
}

export function stoneTextureSet(): TextureSet {
  return getCachedTextureSet('stone', () =>
    buildSet(512, (u, v, ix, iy) => {
      const period = 256;
      const cols = 4;
      const rows = 6;
      const row = Math.floor(v * rows);
      const offset = (row % 2) * 0.5 / cols;
      const col = Math.floor((u + offset) * cols);
      const localU = ((u + offset) * cols) % 1;
      const localV = (v * rows) % 1;
      const mw = 0.04;
      const seam = localU < mw || localU > 1 - mw || localV < mw || localV > 1 - mw;
      const brickHash = hash2(col + row * 7, row, 50);
      const pores = fbm(u * 12, v * 12, 60, 3, period);
      const stain = fbm(u * 3, v * 3, 70, 2, period);
      // taş rengi: sıcak gri-bej
      const warm = brickHash > 0.5;
      const baseR = warm ? 0.62 : 0.55;
      const baseG = warm ? 0.58 : 0.54;
      const baseB = warm ? 0.48 : 0.52;
      const variation = (brickHash - 0.5) * 0.12;
      const poreDark = pores > 0.72 ? -0.12 : 0;
      const mortar = seam ? 0.72 : 0;
      const r = (baseR + variation + poreDark + mortar + stain * 0.06) * 255;
      const g = (baseG + variation + poreDark + mortar + stain * 0.05) * 255;
      const b = (baseB + variation + poreDark + mortar + stain * 0.04) * 255;
      const h = seam ? 0.35 : 0.6 + pores * 0.25 + stain * 0.1;
      const rough = seam ? 0.95 : 0.82 + pores * 0.12 - stain * 0.05;
      return {
        r: Math.round(clamp01(r / 255) * 255),
        g: Math.round(clamp01(g / 255) * 255),
        b: Math.round(clamp01(b / 255) * 255),
        h: clamp01(h),
        rough: clamp01(rough),
      };
    }, 4.0),
  );
}

export function metalTextureSet(): TextureSet {
  return getCachedTextureSet('metal', () =>
    buildSet(512, (u, v, ix, iy) => {
      const period = 256;
      const brush = vnoise(u * 4, v * 64, 80, period);
      const scratch = vnoise(u * 20 + v * 4, v * 20, 90, period);
      const stain = fbm(u * 3, v * 3, 100, 3, period);
      const rivet = fbm(u * 16, v * 16, 110, 2, period) > 0.88 ? 0.18 : 0;
      const base = 0.42 + stain * 0.12;
      const r = (base + brush * 0.08 + scratch * 0.05 + rivet) * 255;
      const g = (base + 0.02 + brush * 0.09 + scratch * 0.05 + rivet) * 255;
      const b = (base + 0.06 + brush * 0.1 + scratch * 0.06 + rivet) * 255;
      const h = 0.5 + brush * 0.12 - (scratch > 0.8 ? 0.25 : 0) + rivet * 0.6;
      const rough = 0.22 + stain * 0.18 + (scratch > 0.75 ? 0.15 : 0) - rivet * 0.1;
      return {
        r: Math.round(clamp01(r / 255) * 255),
        g: Math.round(clamp01(g / 255) * 255),
        b: Math.round(clamp01(b / 255) * 255),
        h: clamp01(h),
        rough: clamp01(rough),
      };
    }, 2.6),
  );
}

export function fabricTextureSet(): TextureSet {
  return getCachedTextureSet('fabric', () =>
    buildSet(256, (u, v, ix, iy) => {
      const period = 128;
      const N = 24;
      const warp = Math.sin(u * Math.PI * 2 * N);
      const weft = Math.sin(v * Math.PI * 2 * N);
      const weave = (Math.floor(u * N) + Math.floor(v * N)) % 2 === 0 ? warp : weft;
      const stain = fbm(u * 6, v * 6, 120, 3, period);
      const baseR = 0.82 + weave * 0.06;
      const baseG = 0.78 + weave * 0.05;
      const baseB = 0.72 + weave * 0.04;
      const stainDark = stain > 0.6 ? -0.18 : 0;
      const r = (baseR + stainDark) * 255;
      const g = (baseG + stainDark) * 255;
      const b = (baseB + stainDark) * 255;
      const h = 0.45 + weave * 0.25 + (stain > 0.65 ? -0.1 : 0);
      const rough = 0.88 + (stain > 0.6 ? 0.08 : 0);
      return {
        r: Math.round(clamp01(r / 255) * 255),
        g: Math.round(clamp01(g / 255) * 255),
        b: Math.round(clamp01(b / 255) * 255),
        h: clamp01(h),
        rough: clamp01(rough),
      };
    }, 2.4),
  );
}

export function earthTextureSet(): TextureSet {
  return getCachedTextureSet('earth', () =>
    buildSet(256, (u, v, ix, iy) => {
      const period = 128;
      const soil = fbm(u * 5, v * 5, 130, 4, period);
      const grass = fbm(u * 7, v * 7, 140, 3, period);
      const grain = vnoise(u * 40, v * 40, 150, period);
      const isGrass = grass > 0.52;
      const r = isGrass ? (0.18 + grass * 0.12) * 255 : (0.38 + soil * 0.18) * 255;
      const g = isGrass ? (0.52 + grass * 0.22) * 255 : (0.28 + soil * 0.12) * 255;
      const b = isGrass ? (0.16 + grass * 0.08) * 255 : (0.16 + soil * 0.08) * 255;
      const h = (isGrass ? 0.5 : 0.4) + grain * 0.25 + (isGrass ? grass * 0.15 : soil * 0.2);
      const rough = 0.92 + grain * 0.06;
      return {
        r: Math.round(clamp01(r / 255) * 255),
        g: Math.round(clamp01(g / 255) * 255),
        b: Math.round(clamp01(b / 255) * 255),
        h: clamp01(h),
        rough: clamp01(rough),
      };
    }, 4.0),
  );
}

export function neonTextureSet(): TextureSet {
  return getCachedTextureSet('neon', () =>
    buildSet(
      256,
      (u, v, ix, iy) => {
        const period = 256;
        const gridX = 0.03;
        const gridY = 0.03;
        const lineX = Math.abs(((u % gridX) + gridX) % gridX - gridX / 2) < 0.006;
        const lineY = Math.abs(((v % gridY) + gridY) % gridY - gridY / 2) < 0.006;
        const line = lineX || lineY;
        const node = lineX && lineY;
        const r = line ? (node ? 1.0 : 0.25) * 255 : 0.08 * 255;
        const g = line ? (node ? 0.95 : 0.85) * 255 : 0.1 * 255;
        const b = line ? (node ? 1.0 : 0.9) * 255 : 0.16 * 255;
        const h = line ? 0.7 : 0.4;
        const rough = line ? 0.15 : 0.4;
        const em = line ? (node ? 1.0 : 0.75) : 0.0;
        return {
          r: Math.round(clamp01(r / 255) * 255),
          g: Math.round(clamp01(g / 255) * 255),
          b: Math.round(clamp01(b / 255) * 255),
          h: clamp01(h),
          rough: clamp01(rough),
          emissive: em,
        };
      },
      2.0,
      true,
    ),
  );
}

export function makeCanvasTexture(painter: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number, srgb = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  painter(ctx, w, h);
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function skyGradientTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0a1a4a');
    g.addColorStop(0.35, '#1d3a8a');
    g.addColorStop(0.62, '#3b6cb8');
    g.addColorStop(0.82, '#f59e42');
    g.addColorStop(1.0, '#fbbf77');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // güneş halesi
    const grd = ctx.createRadialGradient(w * 0.22, h * 0.78, 0, w * 0.22, h * 0.78, w * 0.45);
    grd.addColorStop(0, 'rgba(255,224,160,0.9)');
    grd.addColorStop(0.3, 'rgba(255,190,120,0.35)');
    grd.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);
  }, 512, 512);
}

export function dustSpriteTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, 64, 64);
}

export function bannerTexture(color: string, accent: string): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    // kumaş zemin
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, color);
    g.addColorStop(1, shade(color, -0.25));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // kenar bordürü
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    // amblem: çapraz iki kılıç + yuvarlak
    ctx.save();
    ctx.translate(w / 2, h * 0.42);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-36, -36);
    ctx.lineTo(36, 36);
    ctx.moveTo(36, -36);
    ctx.lineTo(-36, 36);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // alt süs
    ctx.fillStyle = accent;
    ctx.font = 'bold 26px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('DÜELLO', w / 2, h * 0.82);
  }, 128, 256);
}

function shade(hex: string, amt: number): string {
  const c = hex.replace('#', '');
  const num = parseInt(c, 16);
  let r = (num >> 16) & 255;
  let g = (num >> 8) & 255;
  let b = num & 255;
  r = Math.round(clamp01((r / 255 + amt)) * 255);
  g = Math.round(clamp01((g / 255 + amt)) * 255);
  b = Math.round(clamp01((b / 255 + amt)) * 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}
