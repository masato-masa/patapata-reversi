// ぱたぱたリバーシ の ルールと 解き方（実装 A: 数字の配列 + 光線の表）。
//
// ひとり遊びの リバーシ。しろねこを 置くと、しろで はさんだ くろねこ が しろに ひっくり返る。
// 相手の番は 無い。決められた 手数（= 最少手数 par）の中で 目的を かなえる。
//   目的 clear : ひっくり返せる くろ（みけ）が 盤から 1 つも なくなる
//   目的 mark  : ☆ の マスが ぜんぶ しろに なる
// 置けるのは「1 つ以上 ひっくり返せる 空きマス」だけ。
//
// マスの値
//   0 空き  1 しろ  2 くろ  3 みけ（はさまれるたびに 1 段 しろへ: みけ → くろ → しろ）
//   8 かぎ（ひっくり返らない くろ。その上を またいで はさめる）  9 かべ（置けない・ひっくり返らない・はさめない）
export const E = 0;
export const WH = 1;
export const BL = 2;
export const MI = 3;
export const LK = 8;
export const WALL = 9;

export type DirMode = 'a' | 'o' | 'd'; // a: 8 方向  o: たて・よこ  d: ななめ
export type Goal = 'clear' | 'mark';

export interface LevelDef {
  id: string; // '1-1'〜'8-5'
  seed: number;
  rows: number;
  cols: number;
  grid: string[]; // '.' 空き 'o' しろ 'x' くろ 'y' みけ 'L' かぎ '#' かべ
  dirs: DirMode;
  goal: Goal;
  marks: number[]; // ☆ のマス（goal = mark のとき）
  par: number; // 最少手数 = 使える手数
  sol: number[]; // 最短の 1 つ（置く マスの順）
  sols: number; // 最短手順の 本数
  rate: number; // でたらめに 置いた人が par 手で 目的を かなえる 確率（厳密）
  states: number; // par 手まで たどれる 盤の数
  tech: string[]; // 手筋の ラベル
}

export const CH: Record<string, number> = { '.': E, o: WH, x: BL, y: MI, L: LK, '#': WALL };
export const CHR = ['.', 'o', 'x', 'y', '', '', '', '', 'L', '#'];

const D8: [number, number][] = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const dirList = (m: DirMode): [number, number][] => D8.filter(([a, b]) => (m === 'a' ? true : m === 'o' ? a === 0 || b === 0 : a !== 0 && b !== 0));

export interface Rules {
  rows: number;
  cols: number;
  n: number;
  rays: number[][][]; // rays[p] = その マスから 出る 光線（マス番号の列）
  goal: Goal;
  marks: number[];
}

export function makeRules(d: { rows: number; cols: number; dirs: DirMode; goal: Goal; marks: number[] }): Rules {
  const { rows, cols } = d;
  const ds = dirList(d.dirs);
  const rays: number[][][] = [];
  for (let p = 0; p < rows * cols; p++) {
    const r0 = Math.floor(p / cols);
    const c0 = p % cols;
    const list: number[][] = [];
    for (const [dr, dc] of ds) {
      const ray: number[] = [];
      let r = r0 + dr;
      let c = c0 + dc;
      while (r >= 0 && r < rows && c >= 0 && c < cols) {
        ray.push(r * cols + c);
        r += dr;
        c += dc;
      }
      if (ray.length >= 2) list.push(ray);
    }
    rays.push(list);
  }
  return { rows, cols, n: rows * cols, rays, goal: d.goal, marks: d.marks };
}

export const rulesOf = (l: LevelDef): Rules => makeRules(l);
export const compile = (l: LevelDef): Uint8Array => Uint8Array.from(l.grid.join('').split('').map((ch) => CH[ch]!));
export const keyOf = (s: Uint8Array): string => String.fromCharCode.apply(null, s as unknown as number[]);

/** p に しろを 置いたとき ひっくり返る マス（空なら 置けない） */
export function flipsAt(R: Rules, s: Uint8Array, p: number): number[] {
  const out: number[] = [];
  if (s[p] !== E) return out;
  for (const ray of R.rays[p]!) {
    const run: number[] = [];
    for (const i of ray) {
      const v = s[i]!;
      if (v === BL || v === MI) run.push(i);
      else if (v === LK) continue;
      else {
        if (v === WH && run.length) for (const x of run) out.push(x);
        break;
      }
    }
  }
  return out;
}
export function applyAt(s: Uint8Array, p: number, flips: number[]): Uint8Array {
  const t = s.slice();
  t[p] = WH;
  for (const f of flips) t[f] = t[f] === MI ? BL : WH;
  return t;
}
export function legal(R: Rules, s: Uint8Array): { p: number; flips: number[] }[] {
  const out: { p: number; flips: number[] }[] = [];
  for (let p = 0; p < R.n; p++) {
    if (s[p] !== E) continue;
    const f = flipsAt(R, s, p);
    if (f.length) out.push({ p, flips: f });
  }
  return out;
}
export function isGoal(R: Rules, s: Uint8Array): boolean {
  if (R.goal === 'mark') return R.marks.every((m) => s[m] === WH);
  for (let i = 0; i < R.n; i++) if (s[i] === BL || s[i] === MI) return false;
  return true;
}
/** あと いくつ（くろ・みけ の数 / ☆ の のこり） */
export function remaining(R: Rules, s: Uint8Array): number {
  if (R.goal === 'mark') return R.marks.filter((m) => s[m] !== WH).length;
  let k = 0;
  for (let i = 0; i < R.n; i++) if (s[i] === BL || s[i] === MI) k++;
  return k;
}
export const emptyCount = (s: Uint8Array): number => s.reduce((a, v) => a + (v === E ? 1 : 0), 0);

// ---------------------------------------------------------------- 最少手数
export class Explorer {
  private lo = new Map<string, number>(); // この盤の 最少手数は lo 以上
  private ub = new Map<string, number>(); // この盤は ub 手で 解ける
  nodes = 0;
  R: Rules;
  constructor(R: Rules) {
    this.R = R;
  }

  /** k 手以内で 目的を かなえられるか */
  win(s: Uint8Array, k: number): boolean {
    if (isGoal(this.R, s)) return true;
    if (k <= 0) return false;
    const key = keyOf(s);
    if ((this.lo.get(key) ?? 0) > k) return false;
    if ((this.ub.get(key) ?? 1e9) <= k) return true;
    this.nodes++;
    for (const m of legal(this.R, s)) {
      if (this.win(applyAt(s, m.p, m.flips), k - 1)) {
        this.ub.set(key, Math.min(this.ub.get(key) ?? 1e9, k));
        return true;
      }
    }
    this.lo.set(key, k + 1);
    return false;
  }
  /** 最少手数（cap を こえるなら -1） */
  dist(s: Uint8Array, cap: number): number {
    for (let k = 0; k <= cap; k++) if (this.win(s, k)) return k;
    return -1;
  }
  /** left 手のこして 解ける盤か */
  solvable(s: Uint8Array, left: number): boolean {
    return this.win(s, left);
  }
  /** 最短の 1 本（置く マスの列） */
  line(s: Uint8Array, cap: number): number[] | null {
    const d = this.dist(s, cap);
    if (d < 0) return null;
    const out: number[] = [];
    let cur = s;
    for (let k = d; k > 0; k--) {
      let found = false;
      for (const m of legal(this.R, cur)) {
        const nx = applyAt(cur, m.p, m.flips);
        if (this.win(nx, k - 1)) {
          out.push(m.p);
          cur = nx;
          found = true;
          break;
        }
      }
      if (!found) return null;
    }
    return out;
  }
}

// ---------------------------------------------------------------- でたらめ成功率・最短手順の本数
export interface Stats {
  par: number;
  rate: number;
  sols: number;
  states: number;
  /** 最初の手ごとの （成功率, 最短手順の本数） */
  first: { p: number; rate: number; sols: number }[];
}
export class TooBig extends Error {}
/** s0 から par 手で 目的を かなえる 確率（でたらめ）と 本数。盤の数が cap を こえたら TooBig */
export function stats(R: Rules, s0: Uint8Array, par: number, cap = 600000): Stats {
  const memo = new Map<string, [number, number]>();
  const go = (s: Uint8Array, left: number): [number, number] => {
    if (isGoal(R, s)) return [1, 1];
    if (left === 0) return [0, 0];
    const key = keyOf(s);
    const hit = memo.get(key);
    if (hit) return hit;
    if (memo.size > cap) throw new TooBig();
    const mv = legal(R, s);
    let p = 0;
    let c = 0;
    for (const m of mv) {
      const r = go(applyAt(s, m.p, m.flips), left - 1);
      p += r[0];
      c += r[1];
    }
    const res: [number, number] = [mv.length ? p / mv.length : 0, c];
    memo.set(key, res);
    return res;
  };
  const mv = legal(R, s0);
  const first = mv.map((m) => {
    const r = go(applyAt(s0, m.p, m.flips), par - 1);
    return { p: m.p, rate: r[0], sols: r[1] };
  });
  const rate = first.length ? first.reduce((a, f) => a + f.rate, 0) / first.length : 0;
  return { par, rate, sols: first.reduce((a, f) => a + f.sols, 0), states: memo.size + 1, first };
}

// ---------------------------------------------------------------- ヒント
/** ゆとり: par の ほかに もう これだけ 手を 打てる（★ が へる）。でたらめ成功率・最少手数は par ちょうどのまま 測る。 */
export const SLACK = 2;
/** ★: ヒントなし・ぴったり（par 手）= 3。ヒント 1〜2 回 / ゆとりを 使った = 1 つ へる。ヒント 3 回以上は 2 つ へる（最低 1） */
export const starsOf = (hints: number, extra = 0): 1 | 2 | 3 => {
  const pen = (hints === 0 ? 0 : hints <= 2 ? 1 : 2) + (extra > 0 ? 1 : 0);
  return Math.max(1, 3 - pen) as 1 | 2 | 3;
};

export type Hint =
  | { kind: 'done' }
  | { kind: 'stuck'; text: string }
  | { kind: 'move'; p: number; flips: number[]; name: string; text: string };

export const isCorner = (R: Rules, p: number): boolean => (p % R.cols === 0 || p % R.cols === R.cols - 1) && (p < R.cols || p >= R.n - R.cols);
export const isEdge = (R: Rules, p: number): boolean => p % R.cols === 0 || p % R.cols === R.cols - 1 || p < R.cols || p >= R.n - R.cols;

/** いまの盤から 次の 1 手（最少手数が 1 へる 手）。left 手では 解けない盤なら 'stuck'。 */
export function hintFor(R: Rules, s: Uint8Array, left: number, ex: Explorer, sol?: number[]): Hint {
  if (isGoal(R, s)) return { kind: 'done' };
  const d = left > 0 ? ex.dist(s, left) : -1;
  if (d < 0) return { kind: 'stuck', text: 'もう そろえられないよ。「もどす」で ひとつ もどろう' };
  const ms = legal(R, s);
  const good = ms.filter((m) => ex.win(applyAt(s, m.p, m.flips), d - 1));
  if (!good.length) return { kind: 'stuck', text: 'もう そろえられないよ。「もどす」で ひとつ もどろう' };
  const pick = good.find((m) => sol?.[0] === m.p) ?? good[0]!;
  const name = isCorner(R, pick.p) ? 'かど' : isEdge(R, pick.p) ? 'はし' : 'まんなか';
  const trap = good.length < ms.length;
  return {
    kind: 'move',
    p: pick.p,
    flips: pick.flips,
    name,
    text: `ここに おくと ${pick.flips.length} こ ひっくり返る${trap ? '。ほかの 手では 手数が ふえるよ' : ''}`,
  };
}

// ---------------------------------------------------------------- ワールドの 説明
export interface WorldText {
  name: string;
  teach: string;
}
export const WORLD_TEXT: WorldText[] = [
  { name: 'はさむ', teach: 'しろを おくと、しろで はさんだ くろが ひっくり返る。● は おける所' },
  { name: 'かど', teach: 'かどに おくと 3 方向を ねらえるよ。かどから はじめよう' },
  { name: 'ななめ', teach: 'ここでは ななめだけ はさめる。たて・よこは ダメ' },
  { name: 'かべ', teach: 'かべには おけない。かべを またいで はさむのも ダメ' },
  { name: 'かぎ', teach: 'かぎの ねこは ひっくり返らない。上は またいで はさめる' },
  { name: 'たてよこ', teach: 'ここでは たてと よこだけ はさめる。ななめは ダメ' },
  { name: 'ほし', teach: '☆ を ぜんぶ しろに すれば クリア。くろは のこって OK' },
  { name: 'みけ', teach: 'みけは 2 回 はさむと しろ。1 回だと くろに かわる' },
];
