// 面を 作る。  npm run levels   （world 番号を 付けると その ワールドだけ: npm run levels -- 3）
//
// 逆向きに 作る: ゴール（くろが ぜんぶ しろ / ☆ が ぜんぶ しろ）の 盤から、「しろを 1 つ 取り除き、
// その 手で ひっくり返った 石を くろに もどす」を par 回 くりかえす。かならず 解ける。
// そのうえで 本当の 最少手数を 数えなおし（par と 一致する 盤だけ 残す）、でたらめ成功率・最短手順の本数・手筋を 測る。
// ワールド・面・seed → 同じ盤。「この 目標の成功率に 近い」ものを 重みで 選ぶ（条件では 縛らない）。
import { writeFileSync } from 'node:fs';
import {
  BL, CHR, E, Explorer, LK, MI, WALL, WH, applyAt, flipsAt, isCorner, isEdge, legal, makeRules, stats, TooBig,
  type DirMode, type Goal, type LevelDef, type Rules,
} from '../src/logic.ts';
import { hash2, mulberry32 } from '../src/rng.ts';

export interface WConf {
  dirs: DirMode[];
  goal: Goal;
  three: boolean;
  sizes: [number, number][]; // [rows, cols]
  pars: number[];
  walls: number[];
  locks: number[];
  fill: number; // ゴールの盤で しろが ある 確率
  rate: number; // 目標の でたらめ成功率（2 面目の値）
  tech: string; // このワールドの 手筋（corner1 = かどから / edge1 = はしから）
}
const R5 = <T>(x: T): T[] => [x, x, x, x, x];
export const WCONF: WConf[] = [
  { dirs: R5<DirMode>('a'), goal: 'clear', three: false, sizes: [[4, 4], [5, 4], [5, 4], [5, 5], [5, 5]], pars: [1, 2, 2, 3, 3], walls: [0, 0, 0, 0, 0], locks: [0, 0, 0, 0, 0], fill: 0.55, rate: 0.22, tech: '' },
  { dirs: R5<DirMode>('a'), goal: 'clear', three: false, sizes: [[5, 5], [5, 5], [6, 5], [6, 6], [6, 6]], pars: [2, 3, 3, 4, 4], walls: [0, 0, 0, 0, 0], locks: [0, 0, 0, 0, 0], fill: 0.5, rate: 0.19, tech: 'corner1' },
  { dirs: R5<DirMode>('d'), goal: 'clear', three: false, sizes: [[5, 5], [6, 5], [6, 6], [6, 6], [7, 6]], pars: [3, 3, 4, 4, 5], walls: [0, 0, 0, 0, 0], locks: [0, 0, 0, 0, 0], fill: 0.55, rate: 0.125, tech: '' },
  { dirs: R5<DirMode>('a'), goal: 'clear', three: false, sizes: [[5, 5], [6, 5], [6, 5], [6, 6], [6, 6]], pars: [3, 4, 4, 5, 5], walls: [2, 2, 3, 3, 4], locks: [0, 0, 0, 0, 0], fill: 0.55, rate: 0.09, tech: 'edge1' },
  { dirs: R5<DirMode>('a'), goal: 'clear', three: false, sizes: [[5, 5], [6, 5], [6, 6], [6, 6], [6, 6]], pars: [3, 4, 4, 5, 5], walls: [0, 1, 1, 2, 2], locks: [1, 2, 2, 3, 3], fill: 0.55, rate: 0.062, tech: '' },
  { dirs: R5<DirMode>('o'), goal: 'clear', three: false, sizes: [[5, 5], [6, 5], [6, 6], [6, 6], [7, 6]], pars: [3, 4, 5, 5, 6], walls: [0, 1, 2, 2, 3], locks: [0, 0, 1, 1, 2], fill: 0.55, rate: 0.042, tech: '' },
  { dirs: ['a', 'a', 'o', 'a', 'd'], goal: 'mark', three: false, sizes: [[6, 6], [6, 6], [7, 6], [7, 6], [7, 7]], pars: [3, 4, 5, 5, 6], walls: [0, 1, 2, 2, 3], locks: [0, 1, 1, 2, 2], fill: 0.55, rate: 0.026, tech: '' },
  { dirs: R5<DirMode>('a'), goal: 'clear', three: true, sizes: [[6, 6], [7, 6], [7, 7], [7, 7], [7, 7]], pars: [5, 6, 6, 7, 8], walls: [0, 1, 2, 2, 3], locks: [0, 0, 1, 1, 2], fill: 0.6, rate: 0.012, tech: '' },
];

/** 目標の でたらめ成功率（ワールドごとに 決めた 値から、ワールドの中では 面ごとに 0.8 倍） */
export const targetRate = (wi: number, li: number): number => {
  const base = WCONF[wi]!.rate;
  return li === 0 ? Math.min(0.6, base * 2.4) : base * Math.pow(0.8, li - 1);
};

export interface Cand {
  def: LevelDef;
  score: number;
}

function shuffle<T>(rng: () => number, a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** 1 手 もどす（p の しろを 取り除き、その 手で ひっくり返った 石を もどす） */
function revStep(rng: () => number, R: Rules, S: Uint8Array, three: boolean, pr: number): { P: Uint8Array; p: number } | null {
  const cells: number[] = [];
  for (let p = 0; p < R.n; p++) if (S[p] === WH) cells.push(p);
  shuffle(rng, cells);
  for (const p of cells.slice(0, 8)) {
    const opts: { ray: number[]; ends: number[] }[] = [];
    for (const ray of R.rays[p]!) {
      const ends: number[] = [];
      let has = false;
      for (let k = 0; k < ray.length; k++) {
        const v = S[ray[k]!]!;
        if (v === WH && has) ends.push(k);
        if (v === WH || (three && v === BL)) has = true;
        else if (v === LK) continue;
        else break;
      }
      if (ends.length) opts.push({ ray, ends });
    }
    if (!opts.length) continue;
    for (let tries = 0; tries < 6; tries++) {
      const chosen = opts.filter(() => rng() < pr);
      if (!chosen.length) chosen.push(opts[Math.floor(rng() * opts.length)]!);
      const P = S.slice();
      P[p] = E;
      const want: number[] = [];
      for (const { ray, ends } of chosen) {
        const e = ends[Math.floor(rng() * ends.length)]!;
        for (let k = 0; k < e; k++) {
          const i = ray[k]!;
          if (S[i] === WH) {
            P[i] = BL;
            want.push(i);
          } else if (S[i] === BL) {
            P[i] = MI;
            want.push(i);
          }
        }
      }
      const fl = flipsAt(R, P, p);
      if (fl.length !== want.length || !want.every((x) => fl.includes(x))) continue;
      const back = applyAt(P, p, fl);
      if (back.some((v, i) => v !== S[i])) continue;
      return { P, p };
    }
  }
  return null;
}

/** 手筋の ラベル用: 解の 手 j が 以前の 手で ひっくり返した（または 置いた）石を 足がかりに しているか */
function usesChain(R: Rules, s0: Uint8Array, sol: number[]): boolean {
  let s = s0;
  const mine = new Set<number>(); // これまでの 手で 置いた・ひっくり返した マス
  for (const p of sol) {
    const fl = flipsAt(R, s, p);
    for (const ray of R.rays[p]!) {
      const run: number[] = [];
      for (const i of ray) {
        const v = s[i]!;
        if (v === BL || v === MI) run.push(i);
        else if (v === LK) continue;
        else {
          if (v === WH && run.length && mine.has(i)) return true;
          break;
        }
      }
    }
    s = applyAt(s, p, fl);
    mine.add(p);
    for (const f of fl) mine.add(f);
  }
  return false;
}

const CAP = 200000;
/** 1 つの 候補（作れなければ null）。seed が 同じなら 同じ盤。 */
export function make(wi: number, li: number, seed: number): Cand | null {
  const c = WCONF[wi]!;
  const [rows, cols] = c.sizes[li]!;
  const par = c.pars[li]!;
  const dirs = c.dirs[li]!;
  const rng = mulberry32(hash2(wi * 100 + li + 1, seed));
  const R = makeRules({ rows, cols, dirs, goal: c.goal, marks: [] });
  const n = rows * cols;
  // ゴールの盤
  let S: Uint8Array<ArrayBufferLike> = new Uint8Array(n);
  const order = shuffle(rng, [...Array(n).keys()]);
  let oi = 0;
  const putSpecial = (v: number, k: number): void => {
    for (let j = 0; j < k; j++) S[order[oi++]!] = v;
  };
  const fill = c.fill + (rng() - 0.5) * 0.3;
  const pr = 0.3 + rng() * 0.45;
  putSpecial(WALL, c.walls[li]!);
  putSpecial(LK, c.locks[li]!);
  for (let i = 0; i < n; i++) {
    if (S[i] !== 0) continue;
    const r = rng();
    if (r < fill) S[i] = WH;
    else if (c.goal === 'mark' && r < fill + 0.12) S[i] = BL;
  }
  const final = S.slice();

  const touched = new Set<number>();
  const steps = c.goal === 'mark' ? par + Math.floor(rng() * 3) : par;
  for (let k = 0; k < steps; k++) {
    const st = revStep(rng, R, S, c.three, pr);
    if (!st) return null;
    S = st.P as Uint8Array<ArrayBuffer>;
    touched.add(st.p);
  }
  for (let i = 0; i < n; i++) if (S[i] !== final[i]) touched.add(i);
  let marks: number[] = [];
  let RR = R;
  if (c.goal === 'mark') {
    const t = shuffle(rng, [...touched].filter((i) => final[i] === WH));
    const m = Math.min(t.length, 3 + Math.floor(rng() * 4));
    if (m < 3) return null;
    marks = t.slice(0, m).sort((a, b) => a - b);
    RR = makeRules({ rows, cols, dirs, goal: 'mark', marks });
  }
  const mv0 = legal(RR, S);
  if (mv0.length < 2) return null;
  const ex = new Explorer(RR);
  if (ex.dist(S, par) !== par) return null;
  let st;
  try {
    st = stats(RR, S, par, CAP);
  } catch (e) {
    if (e instanceof TooBig) return null;
    throw e;
  }
  if (st.sols < 1) return null;
  const sol = ex.line(S, par)!;
  const grid: string[] = [];
  for (let r = 0; r < rows; r++) grid.push(Array.from(S.slice(r * cols, (r + 1) * cols), (v) => CHR[v]!).join(''));
  const trap = st.first.some((f) => f.sols === 0);
  const chain = usesChain(RR, S, sol);
  const tech: string[] = [];
  if (trap) tech.push('trap');
  if (chain) tech.push('chain');
  if (isCorner(RR, sol[0]!)) tech.push('corner1');
  if (isEdge(RR, sol[0]!)) tech.push('edge1');
  const def: LevelDef = { id: `${wi + 1}-${li + 1}`, seed, rows, cols, grid, dirs, goal: c.goal, marks, par, sol, sols: st.sols, rate: st.rate, states: st.states, tech };
  // 重み
  const target = targetRate(wi, li);
  let score = Math.abs(Math.log(Math.max(st.rate, 1e-9) / target)) + 0.12 * Math.log(st.sols);
  if (li >= 1 && !trap) score += 3;
  if (li >= 1 && par >= 2 && !chain) score += 0.8;
  if (c.tech && !tech.includes(c.tech)) score += 1.5;
  if (li === 0 && wi >= 2) {
    // 1 面目は 新しい 要素が 本当に 効いている（取り去ると 結果が かわる）盤を えらぶ
    const alt: { grid: string[]; dirs: DirMode; goal: Goal; marks: number[] } = { grid, dirs, goal: c.goal, marks };
    if (wi === 2 || wi === 5) alt.dirs = 'a';
    else if (wi === 3) alt.grid = grid.map((g) => g.replace(/#/g, '.'));
    else if (wi === 4) alt.grid = grid.map((g) => g.replace(/L/g, '#'));
    else if (wi === 6) {
      alt.goal = 'clear';
      alt.marks = [];
    } else if (wi === 7) alt.grid = grid.map((g) => g.replace(/y/g, 'x'));
    if (sigOf(def) === sigOf(alt)) score += 3;
  }
  return { def, score };
}

/** 新要素を 取り去った 盤と くらべる ための 指紋（最少手数 | 最短手順の本数 | 最初に 置ける マスの数） */
function sigOf(l: { grid: string[]; dirs: DirMode; goal: Goal; marks: number[] }): string {
  const rows = l.grid.length;
  const cols = l.grid[0]!.length;
  const R = makeRules({ rows, cols, dirs: l.dirs, goal: l.goal, marks: l.marks });
  const s = Uint8Array.from(l.grid.join('').split('').map((ch) => ({ '.': 0, o: 1, x: 2, y: 3, L: 8, '#': 9 })[ch]!));
  const ex = new Explorer(R);
  const d = ex.dist(s, 6);
  let sols = 0;
  if (d > 0) {
    try {
      sols = stats(R, s, d, 300000).sols;
    } catch {
      sols = -1;
    }
  }
  return `${d}|${sols}|${legal(R, s).length}`;
}

