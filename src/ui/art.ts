// 絵はすべてコード製の SVG（画像ファイルは持たない）。
// しろ / くろ / みけ は 色だけでなく 顔の形でも 見分けられる:
//   しろねこ = まるい 黒目・ほっぺ・ピンクの耳     くろねこ = 黄色い 細目（たて長の 瞳）・ひたいの しま
//   みけ     = ぶち もよう（だいだい と 茶）・おでこの ◇  ＋ 右下に「あと何回」の 点（みけ 2・くろ 1）
//   かぎ     = くろねこに 金の 南京錠           かべ = 石がき（ねこでは ない）
import { CHR } from '../logic.ts';

const INK = '#3b2a3c';
const wrap = (body: string, cls = ''): string => `<svg viewBox="0 0 100 100" aria-hidden="true" class="${cls}">${body}</svg>`;

export type Kind = 'w' | 'b' | 'm';

const whiskers = (c: string): string => `<path d="M17 62 l-12 -3 M17 68 l-12 3 M83 62 l12 -3 M83 68 l12 3" stroke="${c}" stroke-width="2.4" stroke-linecap="round" />`;

function whiteCat(mood: 'normal' | 'happy'): string {
  const eyes =
    mood === 'happy'
      ? `<path d="M26 58 q8 -10 16 0 M58 58 q8 -10 16 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" />`
      : `<circle cx="34" cy="57" r="6.6" fill="${INK}" /><circle cx="66" cy="57" r="6.6" fill="${INK}" /><circle cx="36.2" cy="54.6" r="2.4" fill="#fff" /><circle cx="68.2" cy="54.6" r="2.4" fill="#fff" />`;
  return (
    `<path d="M14 48 L18 10 L46 30 Z M86 48 L82 10 L54 30 Z" fill="#fffdf8" stroke="#6d5a78" stroke-width="4" stroke-linejoin="round" />` +
    `<path d="M23 36 L24 21 L37 30 Z M77 36 L76 21 L63 30 Z" fill="#ffc6cf" />` +
    `<ellipse cx="50" cy="60" rx="39" ry="33" fill="#fffdf8" stroke="#6d5a78" stroke-width="4" />` +
    `<ellipse cx="24" cy="68" rx="7.5" ry="5" fill="#ffc6cf" opacity=".85" /><ellipse cx="76" cy="68" rx="7.5" ry="5" fill="#ffc6cf" opacity=".85" />` +
    eyes +
    `<path d="M45 66 h10 l-5 5 z" fill="#f08aa0" />` +
    `<path d="M50 71 q-4 6 -9 3 M50 71 q4 6 9 3" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round" />` +
    whiskers('#9a8aa6')
  );
}

function blackCat(mood: 'normal' | 'happy'): string {
  const eyes =
    mood === 'happy'
      ? `<path d="M26 58 q8 -10 16 0 M58 58 q8 -10 16 0" fill="none" stroke="#ffd84a" stroke-width="4" stroke-linecap="round" />`
      : `<ellipse cx="34" cy="57" rx="8" ry="7" fill="#ffd84a" /><ellipse cx="66" cy="57" rx="8" ry="7" fill="#ffd84a" /><rect x="32.4" y="50.5" width="3.2" height="13" rx="1.6" fill="#1b1722" /><rect x="64.4" y="50.5" width="3.2" height="13" rx="1.6" fill="#1b1722" />`;
  return (
    `<path d="M14 48 L18 8 L46 30 Z M86 48 L82 8 L54 30 Z" fill="#3a3446" stroke="#1b1722" stroke-width="4" stroke-linejoin="round" />` +
    `<path d="M23 36 L24 20 L37 30 Z M77 36 L76 20 L63 30 Z" fill="#8a6f86" />` +
    `<ellipse cx="50" cy="60" rx="39" ry="33" fill="#3a3446" stroke="#1b1722" stroke-width="4" />` +
    `<path d="M50 30 v10 M40 33 l2.5 8 M60 33 l-2.5 8" stroke="#8a82a4" stroke-width="3.4" stroke-linecap="round" />` +
    eyes +
    `<path d="M45 66 h10 l-5 5 z" fill="#f08aa0" />` +
    `<path d="M50 71 q-4 6 -9 3 M50 71 q4 6 9 3" fill="none" stroke="#d8cfe6" stroke-width="2.8" stroke-linecap="round" />` +
    whiskers('#cfc6dc')
  );
}

function calico(mood: 'normal' | 'happy'): string {
  const eyes =
    mood === 'happy'
      ? `<path d="M26 60 q8 -10 16 0 M58 60 q8 -10 16 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" />`
      : `<circle cx="34" cy="59" r="5.4" fill="${INK}" /><circle cx="66" cy="59" r="5.4" fill="${INK}" /><circle cx="35.8" cy="57" r="1.9" fill="#fff" /><circle cx="67.8" cy="57" r="1.9" fill="#fff" />`;
  return (
    `<defs><clipPath id="mkface"><ellipse cx="50" cy="60" rx="39" ry="33" /></clipPath></defs>` +
    `<path d="M14 48 L18 10 L46 30 Z" fill="#f2a65a" stroke="#7a4a22" stroke-width="4" stroke-linejoin="round" />` +
    `<path d="M86 48 L82 10 L54 30 Z" fill="#6b4a36" stroke="#7a4a22" stroke-width="4" stroke-linejoin="round" />` +
    `<ellipse cx="50" cy="60" rx="39" ry="33" fill="#f8efdc" />` +
    `<g clip-path="url(#mkface)"><path d="M6 20 L52 20 L40 56 L6 72 Z" fill="#f2a65a" /><path d="M64 24 L98 24 L98 62 L78 74 Z" fill="#6b4a36" /><circle cx="30" cy="88" r="14" fill="#f2a65a" /></g>` +
    `<ellipse cx="50" cy="60" rx="39" ry="33" fill="none" stroke="#7a4a22" stroke-width="4" />` +
    `<path d="M50 30 l5 6 l-5 6 l-5 -6 z" fill="#fff6e6" stroke="#7a4a22" stroke-width="2" stroke-linejoin="round" />` +
    eyes +
    `<path d="M45 68 h10 l-5 5 z" fill="#f08aa0" />` +
    `<path d="M50 73 q-4 6 -9 3 M50 73 q4 6 9 3" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round" />` +
    whiskers('#a8845c')
  );
}

/** 南京錠（かぎ）。右下の 丸バッジ */
const lockBadge = (): string =>
  `<circle cx="80" cy="80" r="17" fill="#ffd45a" stroke="#7a5600" stroke-width="3.4" />` +
  `<path d="M73.5 78 v-4.5 a6.5 6.5 0 0 1 13 0 v4.5" fill="none" stroke="#7a5600" stroke-width="3.4" stroke-linecap="round" />` +
  `<rect x="71" y="77" width="18" height="13" rx="3" fill="#7a5600" /><circle cx="80" cy="83" r="2.3" fill="#ffd45a" /><rect x="79" y="83" width="2" height="4" fill="#ffd45a" />`;

/** 「あと 何回 はさむか」の 点（右下） */
const pips = (n: number): string => {
  const w = n * 12 + 8;
  let d = '';
  for (let i = 0; i < n; i++) d += `<circle cx="${96 - w + 10 + i * 12}" cy="84" r="3.8" fill="${INK}" />`;
  return `<rect x="${96 - w}" y="74" width="${w}" height="20" rx="10" fill="#fff" stroke="${INK}" stroke-width="2.6" />${d}`;
};

/** ねこ 1 匹（1 マスに 入る）。 */
export function catSvg(kind: Kind, o: { pips?: number; locked?: boolean; happy?: boolean; cls?: string } = {}): string {
  const mood = o.happy ? 'happy' : 'normal';
  const body = kind === 'w' ? whiteCat(mood) : kind === 'b' ? blackCat(mood) : calico(mood);
  return wrap(body + (o.locked ? lockBadge() : o.pips ? pips(o.pips) : ''), o.cls ?? 'st-art');
}

/** かべ（石がき） */
export function wallSvg(cls = 'st-art'): string {
  return wrap(
    `<rect x="4" y="4" width="92" height="92" rx="14" fill="#b3a58b" stroke="#6f6350" stroke-width="4" />` +
      `<path d="M6 36 H94 M6 66 H94 M36 8 V36 M68 36 V66 M36 66 V92" stroke="#6f6350" stroke-width="3.4" fill="none" stroke-linecap="round" />` +
      `<path d="M10 14 l14 0 M44 44 l16 0 M12 76 l14 0 M74 76 l12 0" stroke="#d6cab2" stroke-width="3" stroke-linecap="round" opacity=".8" />`,
    cls,
  );
}

/** ☆ のしるし（マスの 左上の バッジ。ひっくり返した あとは 金色に なる） */
export function starPath(cx: number, cy: number, R: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? R * 0.46 : R;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(' ');
}

/** 盤の 値 → 絵（空きは ''） */
export function stoneSvg(v: number, three: boolean, cls = 'st-art'): string {
  if (v === 1) return catSvg('w', { cls });
  if (v === 2) return catSvg('b', { cls, pips: three ? 1 : 0 });
  if (v === 3) return catSvg('m', { cls, pips: 2 });
  if (v === 8) return catSvg('b', { cls, locked: true });
  if (v === 9) return wallSvg(cls);
  return '';
}

/** あそびかた用: 5 マスの 横ならび（置く前 → 置いた後） */
export function demoRows(): string {
  const cs = 34;
  const row = (vs: string[], y: number): string => {
    let o = '';
    vs.forEach((v, i) => {
      o += `<rect x="${i * cs + 1}" y="${y + 1}" width="${cs - 2}" height="${cs - 2}" rx="6" fill="${i % 2 ? '#f0e6cf' : '#f7f0de'}" />`;
      if (v === 'o' || v === 'x') o += `<svg x="${i * cs + 1}" y="${y + 1}" width="${cs - 2}" height="${cs - 2}" viewBox="0 0 100 100">${v === 'o' ? whiteCat('normal') : blackCat('normal')}</svg>`;
      else if (v === '*') o += `<circle cx="${i * cs + cs / 2}" cy="${y + cs / 2}" r="6" fill="#735056" opacity=".28" />`;
    });
    return o;
  };
  const w = cs * 4;
  return (
    `<svg viewBox="0 0 ${w} ${cs * 2 + 22}" class="demo" aria-hidden="true">` +
    row(['o', 'x', 'x', '*'], 0) +
    `<path d="M${w / 2} ${cs + 3} v10 m-5 -4 l5 5 l5 -5" fill="none" stroke="#735056" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` +
    row(['o', 'o', 'o', 'o'], cs + 20) +
    `</svg>`
  );
}

/** アプリアイコン: しろねこが くろねこを はさむ */
export function iconSvg(): string {
  const tile = (x: number, y: number, body: string): string => `<g transform="translate(${x} ${y}) scale(.4)">${body}</g>`;
  return (
    `<rect width="100" height="100" fill="#f6f5ef" />` +
    `<rect x="7" y="22" width="86" height="56" rx="12" fill="#f0e6cf" stroke="#d4c6a4" stroke-width="3" />` +
    tile(7, 30, whiteCat('normal')) +
    tile(32, 30, whiteCat('happy')) +
    tile(57, 30, whiteCat('normal'))
  );
}

/** ホームの絵: 3×3 の盤で ねこが ぱたぱた ひっくり返る（CSS） */
export function heroHtml(): string {
  const t = 100;
  const grid = ['owb', 'bwo', 'obw'].map((r) => r.replace(/w/g, 'f'));
  // f = ひっくり返る マス（しろ ↔ くろ）、o = しろ、b = くろ
  let bg = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) bg += `<rect x="${c * t + 4}" y="${r * t + 4}" width="${t - 8}" height="${t - 8}" rx="14" fill="${(r + c) % 2 ? '#efe5cc' : '#f7f0de'}" />`;
  let pcs = '';
  let k = 0;
  grid.forEach((row, r) =>
    row.split('').forEach((ch, c) => {
      const tr = `translate(${c * t} ${r * t})`;
      if (ch === 'f') {
        pcs += `<g transform="${tr}"><g class="hf hf-a" style="animation-delay:${(k % 3) * 0.35}s">${whiteCat('normal')}</g><g class="hf hf-b" style="animation-delay:${(k % 3) * 0.35}s">${blackCat('normal')}</g></g>`;
        k++;
      } else pcs += `<g transform="${tr}">${ch === 'o' ? whiteCat('normal') : blackCat('normal')}</g>`;
    }),
  );
  return `<div class="hero" role="img" aria-label="しろねこと くろねこが ひっくり返る 盤の絵"><svg class="hero-svg" viewBox="0 0 300 300">${bg}${pcs}</svg></div>`;
}

export const fromChar = (ch: string): number => CHR.indexOf(ch);
