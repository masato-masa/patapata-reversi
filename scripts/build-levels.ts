// 面を 作って src/levels.json に 書く。  npm run levels   （ワールドだけ: npm run levels -- 3）
import { readFileSync, writeFileSync } from 'node:fs';
import { WORLD_TEXT, type LevelDef } from '../src/logic.ts';
import { make, targetRate, type Cand } from './gen-levels.ts';

const world = process.argv.includes('--') ? Number(process.argv[process.argv.indexOf('--') + 1]) : Number(process.argv[2] ?? 0);
const only = Number.isFinite(world) && world > 0 ? world - 1 : -1;
{
  const NSEED = Number(process.env.NSEED ?? 2500);
  const NAMES = WORLD_TEXT.map((w) => w.name);
  const out: { name: string; levels: LevelDef[] }[] = [];
  let prevData: { name: string; levels: LevelDef[] }[] = [];
  try {
    prevData = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8'));
  } catch {
    prevData = [];
  }
  for (let wi = 0; wi < 8; wi++) {
    if (only >= 0 && wi !== only) {
      out.push(prevData[wi] ?? { name: NAMES[wi]!, levels: [] });
      continue;
    }
    const pools: Cand[][] = [];
    for (let li = 0; li < 5; li++) {
      const pool: Cand[] = [];
      for (let seed = 0; seed < NSEED; seed++) {
        const cd = make(wi, li, seed);
        if (cd) pool.push(cd);
      }
      pool.sort((x, y) => x.score - y.score);
      pools.push(pool);
    }
    // 面ごとに 点数の よい順に 選び、ひとつ前の面より 易しくならない（状態数が へらない・成功率が 上がらない）ものだけ つなぐ。行き詰まったら 戻る。
    const pick = (li: number, prev: LevelDef | null): LevelDef[] | null => {
      if (li === 5) return [];
      let tried = 0;
      for (const cd of pools[li]!) {
        const d = cd.def;
        if (prev && (d.states < prev.states || d.rate > prev.rate * 1.0001)) continue;
        if (++tried > 25) break;
        const rest = pick(li + 1, d);
        if (rest) return [d, ...rest];
      }
      return null;
    };
    const levels = pick(0, null);
    if (!levels) {
      console.log(`W${wi + 1}: つなげられない（候補 ${pools.map((p) => p.length).join(',')}）`);
      process.exit(1);
    }
    for (const d of levels) console.log(`${d.id} ${d.rows}x${d.cols} par=${d.par} rate=${d.rate.toExponential(2)} (目標 ${targetRate(wi, Number(d.id.split('-')[1]) - 1).toExponential(2)}) sols=${d.sols} states=${d.states} tech=${d.tech.join(',')} seed=${d.seed} 候補=${pools[Number(d.id.split('-')[1]) - 1]!.length}`);
    out.push({ name: NAMES[wi]!, levels });
  }
  writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
  console.log('levels.json を 書きました');
}
