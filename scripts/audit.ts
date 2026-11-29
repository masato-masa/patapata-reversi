// 全面の監査。  npm test   （--quick で ランダム試行の数を減らす）
//
//  A 構造      40 面（8 ワールド × 5）・盤 4×4〜7×7・使える文字だけ・解の長さ = par・par 1〜8
//  B 解の存在  記録した解が 規則どおり（実装 A: 数字の配列 と 実装 B: 文字の盤 の 両方で）、par 手ちょうどで 目的に とどく
//  C 一致      実装 A（深さ優先 + メモ  src/logic.ts）と 実装 B（幅優先の 層ごと  このファイル）で
//              最少手数・最短手順の本数・でたらめ成功率・盤の数・最初の手ごとの値が 一致。記録した値とも 一致
//  D 単調      ワールドの中で 盤の広さ・par・盤の数が 減らず、でたらめ成功率が 増えない
//  E ヒント    ヒントだけで 全面を 最初から 完走（毎手 最少手数が 1 ずつ へる。実装 B で 数え直す）。
//              途中から・でたらめに 打った後（解けなくなったら「もどす」の 案内）でも 正しい
//  F 詰み検出  でたらめに 打った 盤で A の「この手数で 解ける」と B が 一致
//  G 新要素    各ワールドの 1 面目に 新しい 要素が あり、その 要素を 取り去ると 結果が かわる（本当に 効いている）
//  H でたらめ  成功率（厳密）が モンテカルロと 合う。2〜5 面目の 算術・幾何平均が ワールド順に 下がる
//  I 手筋      2〜5 面目は 最初の手に「置けるが 最短を 逃す 手」が ある。かどの ワールドは 最初の手が かど、かべの ワールドは はし
//  J 再現      面の seed から 同じ盤・同じ測定値が 作り直せる
//  K 規模      たどる 盤の数と 時間（遊んでいる間に 止まらない）
import { readFileSync } from 'node:fs';
import { Explorer, SLACK, applyAt, compile, flipsAt, hintFor, isGoal, keyOf, legal, makeRules, rulesOf, starsOf, stats, type LevelDef } from '../src/logic.ts';
import { mulberry32 } from '../src/rng.ts';
import { WCONF, make } from './gen-levels.ts';

const quick = process.argv.includes('--quick');
const data = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { name: string; levels: LevelDef[] }[];
let fails = 0;
const fail = (m: string): void => {
  fails++;
  console.log('  NG:', m);
};
const check = (c: boolean, m: string): void => {
  if (!c) fail(m);
};
const levels = data.flatMap((w) => w.levels);
const section = (s: string): void => console.log(`\n${s}`);
const t0 = Date.now();

// ---------------------------------------------------------------- 実装 B（文字の盤。logic.ts を使わない）
type B = string[][]; // 'o' しろ 'x' くろ 'y' みけ 'L' かぎ '#' かべ '.' 空き
const boardB = (l: LevelDef): B => l.grid.map((r) => r.split(''));
const keyB = (b: B): string => b.map((r) => r.join('')).join('/');
const dirsB = (m: string): [number, number][] => {
  const all: [number, number][] = [];
  for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) if (a || c) all.push([a, c]);
  return m === 'a' ? all : m === 'o' ? all.filter(([a, c]) => !a || !c) : all.filter(([a, c]) => a && c);
};
/** (r, c) に しろを 置く。ひっくり返らないなら null */
function playB(b: B, r: number, c: number, mode: string): B | null {
  if (b[r]![c] !== '.') return null;
  const H = b.length;
  const Wd = b[0]!.length;
  const flip: [number, number][] = [];
  for (const [dr, dc] of dirsB(mode)) {
    const run: [number, number][] = [];
    let y = r + dr;
    let x = c + dc;
    while (y >= 0 && y < H && x >= 0 && x < Wd) {
      const ch = b[y]![x]!;
      if (ch === 'x' || ch === 'y') run.push([y, x]);
      else if (ch !== 'L') {
        if (ch === 'o') flip.push(...run);
        break;
      }
      y += dr;
      x += dc;
    }
  }
  if (!flip.length) return null;
  const nb = b.map((row) => row.slice());
  nb[r]![c] = 'o';
  for (const [y, x] of flip) nb[y]![x] = nb[y]![x] === 'y' ? 'x' : 'o';
  return nb;
}
const movesB = (b: B, mode: string): { cell: number; nb: B }[] => {
  const out: { cell: number; nb: B }[] = [];
  const Wd = b[0]!.length;
  for (let r = 0; r < b.length; r++) {
    for (let c = 0; c < Wd; c++) {
      const nb = playB(b, r, c, mode);
      if (nb) out.push({ cell: r * Wd + c, nb });
    }
  }
  return out;
};
const goalB = (b: B, l: { goal: string; marks: number[] }): boolean => {
  const Wd = b[0]!.length;
  if (l.goal === 'mark') return l.marks.every((m) => b[Math.floor(m / Wd)]![m % Wd] === 'o');
  return b.every((row) => row.every((ch) => ch !== 'x' && ch !== 'y'));
};
interface BInfo {
  par: number;
  sols: number;
  rate: number;
  states: number;
  first: { cell: number; rate: number; sols: number }[];
}
/** 幅優先で 層ごとに たどる。最初の手ごとに 本数（路の数）と 成功の 質量を 数える */
function analyzeB(l: Pick<LevelDef, 'grid' | 'dirs' | 'goal' | 'marks'>, par: number, cap = 1e6): BInfo | null {
  const b0 = l.grid.map((r) => r.split(''));
  const g = (b: B): boolean => goalB(b, l);
  const seen = new Set<string>([keyB(b0)]);
  const first: BInfo['first'] = [];
  // 最少手数: 層ごとに 目的に とどく 盤が あるか（par − 1 層までに 無いことを 確かめる）
  let layer = new Map<string, B>([[keyB(b0), b0]]);
  let minPar = -1;
  for (let d = 0; d <= par; d++) {
    if ([...layer.values()].some(g)) {
      minPar = d;
      break;
    }
    if (d === par) break;
    const nx = new Map<string, B>();
    for (const b of layer.values()) for (const m of movesB(b, l.dirs)) nx.set(keyB(m.nb), m.nb);
    layer = nx;
    if (nx.size > cap) return null;
  }
  if (minPar !== par) return { par: minPar, sols: 0, rate: 0, states: 0, first: [] };
  const states = new Set<string>();
  states.add(keyB(b0));
  for (const m of movesB(b0, l.dirs)) {
    let cur = new Map<string, { b: B; cnt: number; mass: number }>([[keyB(m.nb), { b: m.nb, cnt: 1, mass: 1 }]]);
    let sols = 0;
    let rate = 0;
    for (let d = 1; d <= par; d++) {
      const nx = new Map<string, { b: B; cnt: number; mass: number }>();
      for (const [k, v] of cur) {
        if (g(v.b)) {
          sols += v.cnt;
          rate += v.mass;
          continue;
        }
        if (d === par) continue;
        states.add(k);
        const ms = movesB(v.b, l.dirs);
        for (const x of ms) {
          const kk = keyB(x.nb);
          const hit = nx.get(kk);
          if (hit) {
            hit.cnt += v.cnt;
            hit.mass += v.mass / ms.length;
          } else nx.set(kk, { b: x.nb, cnt: v.cnt, mass: v.mass / ms.length });
        }
        if (nx.size > cap) return null;
      }
      cur = nx;
    }
    first.push({ cell: m.cell, rate, sols });
  }
  const tot = first.reduce((a, f) => a + f.rate, 0) / first.length;
  return { par: minPar, sols: first.reduce((a, f) => a + f.sols, 0), rate: tot, states: states.size, first };
}
/** 実装 B: left 手のこして 目的に とどけるか（幅優先） */
function reachB(b: B, l: Pick<LevelDef, 'dirs' | 'goal' | 'marks'>, left: number): boolean {
  let layer = new Map<string, B>([[keyB(b), b]]);
  for (let d = 0; d <= left; d++) {
    if ([...layer.values()].some((x) => goalB(x, l))) return true;
    if (d === left) break;
    const nx = new Map<string, B>();
    for (const x of layer.values()) for (const m of movesB(x, l.dirs)) nx.set(keyB(m.nb), m.nb);
    layer = nx;
  }
  return false;
}
/** 実装 B: 最少手数（cap まで） */
function distB(b: B, l: Pick<LevelDef, 'dirs' | 'goal' | 'marks'>, cap: number): number {
  for (let k = 0; k <= cap; k++) if (reachB(b, l, k)) return k;
  return -1;
}

// ---------------------------------------------------------------- A 構造
section('A 構造');
check(data.length === 8 && data.every((w) => w.levels.length === 5), '8 ワールド × 5 面');
check(levels.length === 40, '全 40 面');
const sizes = new Set<string>();
let pMin = 99;
let pMax = 0;
for (const l of levels) {
  check(l.rows >= 4 && l.rows <= 7 && l.cols >= 4 && l.cols <= 7 && l.cols <= l.rows, `${l.id} 盤の大きさ ${l.rows}×${l.cols}`);
  sizes.add(`${l.rows}×${l.cols}`);
  check(l.grid.length === l.rows && l.grid.every((r) => r.length === l.cols && /^[.oxyL#]+$/.test(r)), `${l.id} 文字`);
  check(l.sol.length === l.par && l.par >= 1, `${l.id} 解の長さ ${l.sol.length} / par ${l.par}`);
  check(l.goal === 'clear' ? l.marks.length === 0 : l.marks.length >= 3 && l.marks.every((m) => m >= 0 && m < l.rows * l.cols), `${l.id} 目的と ☆`);
  check(/^[1-8]-[1-5]$/.test(l.id), `${l.id} 番号`);
  pMin = Math.min(pMin, l.par);
  pMax = Math.max(pMax, l.par);
}
console.log(`  40 面・盤 ${[...sizes].sort().join(' ')}・par ${pMin}〜${pMax}`);

// ---------------------------------------------------------------- B 解の存在
section('B 解の存在（2 つの実装）');
for (const l of levels) {
  const R = rulesOf(l);
  let s = compile(l);
  let okA = true;
  for (let i = 0; i < l.sol.length; i++) {
    if (isGoal(R, s)) okA = false;
    const f = flipsAt(R, s, l.sol[i]!);
    if (!f.length) {
      okA = false;
      break;
    }
    s = applyAt(s, l.sol[i]!, f);
  }
  check(okA && isGoal(R, s), `${l.id} 実装 A で 解が とおらない`);
  let b = boardB(l);
  const Wd = l.cols;
  let okB = true;
  for (let i = 0; i < l.sol.length; i++) {
    if (goalB(b, l)) okB = false;
    const nb = playB(b, Math.floor(l.sol[i]! / Wd), l.sol[i]! % Wd, l.dirs);
    if (!nb) {
      okB = false;
      break;
    }
    b = nb;
  }
  check(okB && goalB(b, l), `${l.id} 実装 B で 解が とおらない`);
}

// ---------------------------------------------------------------- C 一致
section('C 一致（par・本数・成功率・盤の数・最初の手）');
const infoB = new Map<string, BInfo>();
let maxStates = 0;
let maxMs = 0;
for (const l of levels) {
  const R = rulesOf(l);
  const t1 = Date.now();
  const ex = new Explorer(R);
  const d = ex.dist(compile(l), l.par);
  check(d === l.par, `${l.id} A の 最少手数 ${d} ≠ par ${l.par}`);
  check(ex.dist(compile(l), l.par - 1) === -1, `${l.id} par − 1 手で 解けてしまう`);
  const a = stats(R, compile(l), l.par);
  const bb = analyzeB(l, l.par);
  maxMs = Math.max(maxMs, Date.now() - t1);
  if (!bb) {
    fail(`${l.id} B が 大きすぎる`);
    continue;
  }
  infoB.set(l.id, bb);
  maxStates = Math.max(maxStates, a.states);
  check(bb.par === l.par, `${l.id} B の 最少手数 ${bb.par} ≠ ${l.par}`);
  check(a.sols === bb.sols && a.sols === l.sols, `${l.id} 本数 A=${a.sols} B=${bb.sols} 記録=${l.sols}`);
  check(Math.abs(a.rate - bb.rate) < 1e-12 && Math.abs(a.rate - l.rate) < 1e-12, `${l.id} 成功率 A=${a.rate} B=${bb.rate} 記録=${l.rate}`);
  check(a.states === bb.states && a.states === l.states, `${l.id} 盤の数 A=${a.states} B=${bb.states} 記録=${l.states}`);
  const fa = new Map(a.first.map((f) => [f.p, f]));
  check(fa.size === bb.first.length && bb.first.every((f) => fa.has(f.cell) && fa.get(f.cell)!.sols === f.sols && Math.abs(fa.get(f.cell)!.rate - f.rate) < 1e-12), `${l.id} 最初の手ごとの 値`);
}
console.log(`  40 面ぶん 一致を 確認`);

// ---------------------------------------------------------------- D 単調
section('D 単調（ワールドの中）');
data.forEach((w, wi) => {
  for (let i = 1; i < 5; i++) {
    const p = w.levels[i - 1]!;
    const c = w.levels[i]!;
    check(c.rows * c.cols >= p.rows * p.cols, `${c.id} 盤が 小さくなる`);
    check(c.par >= p.par, `${c.id} par が へる`);
    check(c.states >= p.states, `${c.id} 盤の数が へる ${p.states} → ${c.states}`);
    check(c.rate <= p.rate * 1.0000001, `${c.id} でたらめ成功率が 上がる ${p.rate} → ${c.rate}`);
  }
  void wi;
});

// ---------------------------------------------------------------- E ヒント
section('E ヒント（全面を ヒントだけで 完走・毎手 1 へる）');
let hintSteps = 0;
for (const l of levels) {
  const R = rulesOf(l);
  const ex = new Explorer(R);
  let s = compile(l);
  let b = boardB(l);
  let left = l.par;
  let d = l.par;
  let ok = true;
  while (!isGoal(R, s)) {
    const h = hintFor(R, s, left, ex, l.sol);
    if (h.kind !== 'move') {
      ok = false;
      break;
    }
    const s2 = applyAt(s, h.p, flipsAt(R, s, h.p));
    const b2 = playB(b, Math.floor(h.p / l.cols), h.p % l.cols, l.dirs);
    if (!b2 || distB(b2, l, left - 1) !== d - 1) {
      ok = false;
      break;
    }
    s = s2;
    b = b2;
    left--;
    d--;
    hintSteps++;
  }
  check(ok && left === 0, `${l.id} ヒントで 完走できない`);
}
// 途中から・でたらめに 打ったあと
{
  const rng = mulberry32(777);
  const N = quick ? 4 : 12;
  let stuckSeen = 0;
  let cont = 0;
  for (const l of levels) {
    const R = rulesOf(l);
    const ex = new Explorer(R);
    for (let t = 0; t < N; t++) {
      let s = compile(l);
      let left = l.par;
      const steps = Math.floor(rng() * l.par);
      for (let k = 0; k < steps && !isGoal(R, s); k++) {
        const ms = legal(R, s);
        if (!ms.length) break;
        const m = ms[Math.floor(rng() * ms.length)]!;
        s = applyAt(s, m.p, m.flips);
        left--;
      }
      const h = hintFor(R, s, left, ex, l.sol);
      const sv = reachB(sToB(R, s, l.rows, l.cols), l, left);
      if (isGoal(R, s)) {
        check(h.kind === 'done', `${l.id} 目的に とどいたのに done でない`);
      } else if (sv) {
        check(h.kind === 'move', `${l.id} 解ける 盤で ヒントが 手を 返さない`);
        if (h.kind === 'move') {
          const s2 = applyAt(s, h.p, flipsAt(R, s, h.p));
          check(ex.dist(s2, left - 1) === ex.dist(s, left) - 1, `${l.id} 途中から ヒント後の 最少手数`);
          cont++;
        }
      } else {
        check(h.kind === 'stuck', `${l.id} 解けない 盤で stuck でない`);
        stuckSeen++;
      }
    }
  }
  console.log(`  ヒントだけで 全面 完走（${hintSteps} 手）・途中から ${cont} 回・解けない盤で 「もどす」案内 ${stuckSeen} 回`);
}
function sToB(R: ReturnType<typeof rulesOf>, s: Uint8Array, rows: number, cols: number): B {
  const ch = ['.', 'o', 'x', 'y', '', '', '', '', 'L', '#'];
  const out: B = [];
  for (let r = 0; r < rows; r++) out.push(Array.from(s.slice(r * cols, (r + 1) * cols), (v) => ch[v]!));
  void R;
  return out;
}

// ---------------------------------------------------------------- F 詰み検出
section('F 詰み検出（A の「解ける」と B が 一致）');
{
  const rng = mulberry32(4242);
  const N = quick ? 6 : 30;
  let n = 0;
  let unsolv = 0;
  let slackSaved = 0;
  for (const l of levels) {
    const R = rulesOf(l);
    const ex = new Explorer(R);
    for (let t = 0; t < N; t++) {
      let s = compile(l);
      let left = l.par;
      const steps = 1 + Math.floor(rng() * l.par);
      for (let k = 0; k < steps && !isGoal(R, s); k++) {
        const ms = legal(R, s);
        if (!ms.length) break;
        const m = ms[Math.floor(rng() * ms.length)]!;
        s = applyAt(s, m.p, m.flips);
        left--;
      }
      const a = ex.solvable(s, left);
      const bb = reachB(sToB(R, s, l.rows, l.cols), l, left);
      check(a === bb, `${l.id} 詰み判定が 食い違う A=${a} B=${bb}`);
      // ゆとり（par + SLACK 手まで）でも 同じ
      const a2 = ex.solvable(s, left + SLACK);
      const b2 = reachB(sToB(R, s, l.rows, l.cols), l, left + SLACK);
      check(a2 === b2, `${l.id} ゆとり つきの 詰み判定が 食い違う A=${a2} B=${b2}`);
      check(!a || a2, `${l.id} par で 解けるのに ゆとりで 解けない`);
      n++;
      if (!a) unsolv++;
      if (!a && a2) slackSaved++;
    }
  }
  console.log(`  ${n} 盤を 比べた（par では 解けない盤 ${unsolv}・うち ゆとり（+${SLACK} 手）で 救われる盤 ${slackSaved}）`);
  // ★: ぴったり・ヒントなし = 3 / どちらか 1 つ = 2 / 両方・ヒント 3 回以上 = 1
  const T: [number, number, number][] = [[0, 0, 3], [1, 0, 2], [2, 0, 2], [3, 0, 1], [0, 1, 2], [0, 2, 2], [1, 1, 1], [3, 2, 1]];
  for (const [h, e, want] of T) check(starsOf(h, e) === want, `★ ヒント ${h} ゆとり ${e} → ${starsOf(h, e)}（期待 ${want}）`);
}

// ---------------------------------------------------------------- G 新要素
section('G 新要素（1 面目に 新しい 要素が あり、取り去ると 結果が かわる）');
{
  const sig = (l: Pick<LevelDef, 'grid' | 'dirs' | 'goal' | 'marks' | 'par'>, cap: number): string => {
    const b = analyzeB(l, cap);
    if (!b) return 'big';
    return `${b.par}|${b.sols}|${b.first.length}`;
  };
  const sigFree = (l: Pick<LevelDef, 'grid' | 'dirs' | 'goal' | 'marks'>): string => {
    const b0 = l.grid.map((r) => r.split(''));
    const d = distB(b0, l, 6);
    const a = analyzeB(l, d > 0 ? d : 1);
    return `${d}|${a ? a.sols : '-'}|${movesB(b0, l.dirs).length}`;
  };
  void sig;
  const first = data.map((w) => w.levels[0]!);
  const rep = (l: LevelDef, f: (g: string) => string): LevelDef => ({ ...l, grid: l.grid.map(f) });
  const has = (l: LevelDef, re: RegExp): boolean => l.grid.some((r) => re.test(r));
  const diff = (l: LevelDef, alt: LevelDef, name: string): void => check(sigFree(l) !== sigFree(alt), `${l.id} ${name} を 取り去っても 結果が かわらない`);
  check(first[0]!.dirs === 'a' && !has(first[0]!, /[#Ly]/) && first[0]!.goal === 'clear', '1-1 は 基本だけ');
  check(first[1]!.dirs === 'a' && !has(first[1]!, /[#Ly]/) && isCornerCell(first[1]!, first[1]!.sol[0]!), '2-1 は かどから');
  check(first[2]!.dirs === 'd' && !has(first[2]!, /[#Ly]/), '3-1 は ななめだけ');
  diff(first[2]!, { ...first[2]!, dirs: 'a' }, 'ななめ');
  check(first[3]!.dirs === 'a' && has(first[3]!, /#/) && !has(first[3]!, /[Ly]/), '4-1 は かべ');
  diff(first[3]!, rep(first[3]!, (g) => g.replace(/#/g, '.')), 'かべ');
  check(first[4]!.dirs === 'a' && has(first[4]!, /L/) && !has(first[4]!, /[#y]/), '5-1 は かぎ');
  diff(first[4]!, rep(first[4]!, (g) => g.replace(/L/g, '#')), 'かぎ（またげる）');
  check(first[5]!.dirs === 'o' && !has(first[5]!, /[#Ly]/), '6-1 は たてよこだけ');
  diff(first[5]!, { ...first[5]!, dirs: 'a' }, 'たてよこだけ');
  check(first[6]!.goal === 'mark' && !has(first[6]!, /[#Ly]/), '7-1 は ☆');
  diff(first[6]!, { ...first[6]!, goal: 'clear', marks: [] }, '☆');
  check(first[7]!.dirs === 'a' && has(first[7]!, /y/) && !has(first[7]!, /[#L]/), '8-1 は みけ');
  diff(first[7]!, rep(first[7]!, (g) => g.replace(/y/g, 'x')), 'みけ');
  // 前の ワールドの 要素は 後ろにも ある（かべ・かぎ・みけ・たてよこ・ななめ）
  check(data[3]!.levels.every((l) => has(l, /#/)), 'かべの ワールドは 全面に かべ');
  check(data[4]!.levels.every((l) => has(l, /L/)), 'かぎの ワールドは 全面に かぎ');
  check(data[7]!.levels.every((l) => has(l, /y/)), 'みけの ワールドは 全面に みけ');
  check(data[5]!.levels.every((l) => l.dirs === 'o'), 'たてよこの ワールド');
  check(data[2]!.levels.every((l) => l.dirs === 'd'), 'ななめの ワールド');
  check(data[6]!.levels.every((l) => l.goal === 'mark'), 'ほしの ワールドは 全面 ☆');
  console.log('  W1 基本 / W2 かどから / W3 ななめ / W4 かべ / W5 かぎ / W6 たてよこ / W7 ☆ / W8 みけ');
}
function isCornerCell(l: LevelDef, p: number): boolean {
  const c = p % l.cols;
  return (c === 0 || c === l.cols - 1) && (p < l.cols || p >= l.rows * l.cols - l.cols);
}

// ---------------------------------------------------------------- H でたらめ
section('H でたらめ成功率（厳密 = モンテカルロ・ワールド順に 下がる）');
{
  const rng = mulberry32(99);
  const TR = quick ? 3000 : 20000;
  let worst = 0;
  for (const l of levels) {
    let ok = 0;
    for (let t = 0; t < TR; t++) {
      let b = boardB(l);
      for (let k = 0; k < l.par && !goalB(b, l); k++) {
        const ms = movesB(b, l.dirs);
        if (!ms.length) break;
        b = ms[Math.floor(rng() * ms.length)]!.nb;
      }
      if (goalB(b, l)) ok++;
    }
    const mc = ok / TR;
    const sd = Math.sqrt((l.rate * (1 - l.rate)) / TR);
    const z = Math.abs(mc - l.rate) / (sd || 1e-9);
    worst = Math.max(worst, Math.abs(mc - l.rate) <= 1e-9 ? 0 : z);
    check(Math.abs(mc - l.rate) <= 4.5 * sd + 1e-3, `${l.id} モンテカルロ ${mc.toFixed(4)} ≠ 厳密 ${l.rate.toFixed(4)}`);
  }
  console.log(`  モンテカルロ ${TR} 回 × 40 面と 一致（最大のずれ ${worst.toFixed(1)}σ）`);
  const arith: number[] = [];
  const geo: number[] = [];
  data.forEach((w) => {
    const r = w.levels.slice(1).map((l) => l.rate);
    arith.push(r.reduce((a, b) => a + b, 0) / r.length);
    geo.push(Math.exp(r.reduce((a, b) => a + Math.log(b), 0) / r.length));
  });
  console.log('  ワールド  ' + data.map((w, i) => `W${i + 1}`).join('       '));
  console.log('  算術      ' + arith.map((x) => x.toFixed(4)).join('   '));
  console.log('  幾何      ' + geo.map((x) => x.toFixed(4)).join('   '));
  for (let i = 1; i < 8; i++) {
    check(arith[i]! < arith[i - 1]!, `W${i + 1} の 算術平均が W${i} より 下がらない`);
    check(geo[i]! < geo[i - 1]!, `W${i + 1} の 幾何平均が W${i} より 下がらない`);
  }
}

// ---------------------------------------------------------------- I 手筋
section('I 手筋（2〜5 面目）');
{
  let traps = 0;
  data.forEach((w, wi) => {
    w.levels.forEach((l, li) => {
      const bb = infoB.get(l.id);
      if (!bb) return;
      if (li >= 1) {
        const trap = bb.first.filter((f) => f.sols === 0).length;
        check(trap > 0, `${l.id} 最初の手に 逃す手が ない`);
        traps += trap;
        check(l.tech.includes('chain') || l.par < 2, `${l.id} ひっくり返した 石を 足がかりに する手が ない`);
      }
      const tech = WCONF[wi]!.tech;
      if (tech === 'corner1') check(isCornerCell(l, l.sol[0]!), `${l.id} 最初の手が かどでない`);
      if (tech === 'edge1') check(l.sol[0]! % l.cols === 0 || l.sol[0]! % l.cols === l.cols - 1 || l.sol[0]! < l.cols || l.sol[0]! >= l.rows * l.cols - l.cols, `${l.id} 最初の手が はしでない`);
    });
  });
  console.log(`  2〜5 面目 32 面すべてに 逃す手あり（のべ ${traps} 手）。かどの W2 は 全面 かどから、かべの W4 は 全面 はしから`);
}

// ---------------------------------------------------------------- J 再現
section('J 再現（seed から 同じ盤）');
for (const l of levels) {
  const [w, i] = l.id.split('-').map(Number) as [number, number];
  const c = make(w - 1, i - 1, l.seed);
  check(!!c && c.def.grid.join('/') === l.grid.join('/') && c.def.marks.join() === l.marks.join() && c.def.par === l.par && c.def.sols === l.sols && Math.abs(c.def.rate - l.rate) < 1e-15, `${l.id} seed ${l.seed} から 作り直せない`);
}
console.log('  40 面 作り直して 一致');

// ---------------------------------------------------------------- K 規模
section('K 規模');
check(maxStates <= 60000, `盤の数が 多すぎる ${maxStates}`);
{
  let worst = 0;
  for (const l of levels) {
    const R = rulesOf(l);
    const s = compile(l);
    const t = Date.now();
    const ex = new Explorer(R);
    hintFor(R, s, l.par, ex, l.sol);
    // 1 手 まちがえた あとの 判定
    const ms = legal(R, s);
    for (const m of ms.slice(0, 6)) {
      const s1 = applyAt(s, m.p, m.flips);
      ex.solvable(s1, l.par - 1);
      ex.solvable(s1, l.par - 1 + SLACK);
    }
    worst = Math.max(worst, Date.now() - t);
  }
  check(worst < 1500, `ヒント・詰み判定が 遅い ${worst}ms`);
  console.log(`  たどる 盤の数 最大 ${maxStates}・ヒント+詰み判定 最大 ${worst}ms・1 面の 検証 最大 ${maxMs}ms`);
}

void makeRules;
void keyOf;
console.log(`\n${fails ? `NG ${fails} 件` : 'すべて OK'}（${((Date.now() - t0) / 1000).toFixed(1)}s）`);
process.exit(fails ? 1 : 0);
