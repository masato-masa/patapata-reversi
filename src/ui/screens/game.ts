import { getLevel, nextLevelId, worldIndexOf, ALL_LEVELS } from '../../levels.ts';
import { E, SLACK, WH, WORLD_TEXT, applyAt, compile, Explorer, flipsAt, hintFor, isGoal, legal, remaining, rulesOf, type Hint } from '../../logic.ts';
import { starPath, stoneSvg } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import type { Deps } from '../types.ts';


/** 画面の見出し用: 全ステージを通した番号（1 始まり） */
const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;
const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAX_T = 76; // 1 マスの最大（px）
const MIN_T = 30; // 1 マスの最小
const TAP_PX = 10; // これ以上 動いたら タップではない
const STEP_MS = 85; // ひっくり返しの 時間差（ねこ 1 匹ぶん）
const FLIP_MS = 520;
const SVGNS = 'http://www.w3.org/2000/svg';

interface Snap {
  s: Uint8Array;
  moves: number[];
}
interface StEl {
  g: SVGGElement;
  inner: SVGGElement;
  val: number;
  timer: number;
}

export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const { rows, cols } = level;
  const n = rows * cols;
  const wi = worldIndexOf(level.id);
  const next = nextLevelId(level.id);
  const noMotion = reduced();
  const R = rulesOf(level);
  const ex = new Explorer(R);
  const initial = compile(level);
  const three = level.grid.some((r) => r.includes('y'));
  const isMark = level.goal === 'mark';
  const teachDots = level.id === '1-1'; // 最初の 1 面だけ、置ける マスが ゆっくり ふくらむ
  const markSet = new Set(level.marks);

  // ---- 状態 ----
  let s: Uint8Array = initial.slice();
  let moves: number[] = [];
  let undoStack: Snap[] = [];
  let stash: { cur: Snap; undo: Snap[] } | null = null; // やりなおしを 取り消す用
  let cleared = false;
  let disposed = false;
  let hintsUsed = 0;
  let curHint: Hint | null = null;
  let hintTimer = 0;
  let noteTimer = 0;
  let overlayTimer = 0;
  let stuckNow = false; // もう そろえられない
  let softNow = false; // ぴったり（par）では とどかないが、ゆとりの 手数なら まだ とどく
  const timers = new Set<number>();
  let t = 60;
  const limit = level.par + SLACK;
  const left = (): number => limit - moves.length; // 打てる 手の のこり（ゆとり こみ）
  const parLeft = (): number => Math.max(0, level.par - moves.length);
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- DOM ----
  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="戻る">${iconBack()}</button></div>
          <h1 class="title">ステージ ${stageNo(level.id)}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-label">手数</span><span class="stat-num left-n">0</span><span class="stat-label">/ ${level.par}</span><span class="stat-extra" hidden></span></span>
          <span class="stat"><span class="stat-label">${isMark ? '☆ あと' : 'くろ'}</span><span class="stat-num rest-n">0</span><span class="stat-label">${isMark ? 'こ' : '匹'}</span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。● のマスをタップしてしろねこを置く"></svg></div></div>
      <p class="msg" aria-live="polite"></p>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <button class="tool undo-btn" type="button" aria-label="一つ戻す" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">${isMark ? '☆ が全部しろに！' : '全部ひっくり返った！'}</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">次へ</button>
            <button class="sheet-btn quiet again-btn" type="button">もう一度</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = root.querySelector<SVGSVGElement>('.board')!;
  const msgEl = q('.msg');
  const srEl = q('.sr-only');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  if (!next) q('.next-btn').setAttribute('hidden', '');

  const mk = (tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, String(v));
    parent?.appendChild(e);
    return e;
  };
  // レイヤー: 床 → 置ける印 → ねこ → ☆・ヒント → エフェクト
  const gBg = mk('g', { class: 'l-bg' }, board);
  const gDots = mk('g', { class: 'l-dots', 'pointer-events': 'none' }, board);
  const gSt = mk('g', { class: 'l-st', 'pointer-events': 'none' }, board);
  const gTop = mk('g', { class: 'l-top', 'pointer-events': 'none' }, board);
  const gPv = mk('g', { class: 'l-pv', 'pointer-events': 'none' }, board);
  const gFx = mk('g', { class: 'l-fx', 'pointer-events': 'none' }, board);
  const els = new Map<number, StEl>();
  const px = (i: number): number => (i % cols) * t;
  const py = (i: number): number => Math.floor(i / cols) * t;
  const cx = (i: number): number => px(i) + t / 2;
  const cy = (i: number): number => py(i) + t / 2;

  const faceHtml = (v: number): string => stoneSvg(v, three, 'st-art').replace('<svg ', `<svg width="${t}" height="${t}" `);

  // ---- ねこの 絵と 動き ----
  const makeEl = (cell: number, v: number, pop: boolean): StEl => {
    const g = mk('g', { class: `stg${pop ? ' pop' : ''}` }, gSt) as SVGGElement;
    g.style.transform = `translate(${px(cell)}px, ${py(cell)}px)`;
    const inner = mk('g', { class: 'stin' }, g) as SVGGElement;
    inner.innerHTML = faceHtml(v);
    const e: StEl = { g, inner, val: v, timer: 0 };
    els.set(cell, e);
    return e;
  };
  const dropEl = (cell: number, animate: boolean): void => {
    const e = els.get(cell);
    if (!e) return;
    els.delete(cell);
    window.clearTimeout(e.timer);
    if (animate && !noMotion) {
      e.g.classList.add('gone');
      later(() => e.g.remove(), 260);
    } else e.g.remove();
  };
  const flipEl = (cell: number, delay: number): void => {
    const e = els.get(cell);
    if (!e) return;
    window.clearTimeout(e.timer);
    const swap = (): void => {
      const cur = els.get(cell);
      if (!cur || cur !== e) return;
      e.val = s[cell]!;
      e.inner.innerHTML = faceHtml(e.val);
    };
    if (noMotion) {
      swap();
      return;
    }
    e.inner.classList.remove('flip');
    e.inner.style.setProperty('--d', `${delay}ms`);
    void e.inner.getBoundingClientRect();
    e.inner.classList.add('flip');
    e.timer = window.setTimeout(swap, delay + FLIP_MS * 0.4);
  };
  /** 画面の ねこを 論理の盤 s に そろえる。order = ひっくり返しの 順番（マス → 何番目） */
  const reconcile = (order?: Map<number, number>): void => {
    for (let i = 0; i < n; i++) {
      const v = s[i]!;
      const e = els.get(i);
      if (v === E) {
        if (e) dropEl(i, true);
      } else if (!e) makeEl(i, v, !noMotion);
      else if (e.val !== v) {
        e.val = v;
        flipEl(i, 110 + (order?.get(i) ?? 0) * STEP_MS);
      }
    }
  };
  const rebuildAll = (): void => {
    for (const e of els.values()) {
      window.clearTimeout(e.timer);
      e.g.remove();
    }
    els.clear();
    for (let i = 0; i < n; i++) if (s[i] !== E) makeEl(i, s[i]!, false);
  };

  // ---- 床・☆・置ける印 ----
  const drawFloor = (): void => {
    gBg.replaceChildren();
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      mk('rect', { x: c * t + 1, y: r * t + 1, width: t - 2, height: t - 2, rx: Math.max(4, t * 0.16), fill: markSet.has(i) ? '#fff0b8' : (r + c) % 2 ? '#f0e6cf' : '#f7f0de' }, gBg);
    }
  };
  const drawDots = (): void => {
    gDots.replaceChildren();
    if (cleared || left() <= 0) return;
    for (const m of legal(R, s)) {
      const g = mk('g', { class: teachDots ? 'dot pulse' : 'dot' }, gDots);
      mk('circle', { cx: cx(m.p), cy: cy(m.p), r: Math.max(5, t * 0.16), fill: '#735056', 'fill-opacity': 0.3 }, g);
      mk('circle', { cx: cx(m.p), cy: cy(m.p), r: Math.max(8, t * 0.27), fill: 'none', stroke: '#735056', 'stroke-opacity': 0.26, 'stroke-width': 2 }, g);
    }
  };
  /** 置く前の 予告: しろが 置かれる マス（うすい しろ）と、ひっくり返る ねこ（実線の わく）。指を 置いている あいだ / マウスを のせている あいだ だけ */
  let pvCell = -1;
  const preview = (cell: number): void => {
    if (cell === pvCell) return;
    pvCell = cell;
    gPv.replaceChildren();
    if (cell < 0 || cleared || left() <= 0 || s[cell] !== E) return;
    const fl = flipsAt(R, s, cell);
    if (!fl.length) return;
    const ghost = mk('g', { opacity: 0.5, transform: `translate(${px(cell)} ${py(cell)})` }, gPv);
    ghost.innerHTML = faceHtml(WH);
    const r = Math.max(5, t * 0.18);
    for (const f of fl) mk('rect', { x: px(f) + 2.5, y: py(f) + 2.5, width: t - 5, height: t - 5, rx: r, fill: '#3f8f7b', 'fill-opacity': 0.16, stroke: '#2f7a67', 'stroke-width': 3 }, gPv);
  };
  const drawMarks = (): void => {
    gTop.replaceChildren();
    for (const m of level.marks) {
      const R0 = Math.max(8, t * 0.21);
      const on = s[m] === WH;
      mk('polygon', { points: starPath(px(m) + R0 + 2, py(m) + R0 + 2, R0), fill: on ? '#ffc61a' : '#fff', stroke: '#b8860b', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, gTop);
    }
  };

  // ---- ヒント ----
  const clearHint = (): void => {
    window.clearTimeout(hintTimer);
    curHint = null;
    gFx.replaceChildren();
  };
  function drawHint(): void {
    gFx.replaceChildren();
    const h = curHint;
    if (!h || h.kind !== 'move') return;
    const col = '#ff9d2e';
    const r = Math.max(5, t * 0.18);
    for (const f of h.flips) mk('rect', { x: px(f) + 3, y: py(f) + 3, width: t - 6, height: t - 6, rx: r, fill: 'none', stroke: col, 'stroke-width': 3, 'stroke-dasharray': '6 5', class: 'hint-ring' }, gFx);
    mk('rect', { x: px(h.p) + 2, y: py(h.p) + 2, width: t - 4, height: t - 4, rx: r, fill: col, 'fill-opacity': 0.25, stroke: col, 'stroke-width': 3.6, class: 'hint-ring' }, gFx);
  }

  // ---- レイアウト（盤の大きさは JS が決める。操作では 1px も動かない）----
  const layout = (): void => {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    t = Math.max(MIN_T, Math.min(MAX_T, Math.floor(Math.min(w / cols, h / rows))));
    stage.style.width = `${cols * t}px`;
    stage.style.height = `${rows * t}px`;
    board.setAttribute('width', String(cols * t));
    board.setAttribute('height', String(rows * t));
    board.setAttribute('viewBox', `0 0 ${cols * t} ${rows * t}`);
    pvCell = -1;
    gPv.replaceChildren();
    drawFloor();
    drawDots();
    drawMarks();
    rebuildAll();
    drawHint();
  };

  // ---- 表示 ----
  const baseMsg = (): string => (level.id.endsWith('-1') ? WORLD_TEXT[wi]!.teach : isMark ? '☆ を全部しろにしよう' : 'くろを全部ひっくり返そう');
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(baseMsg()), ms);
  };
  const refresh = (): void => {
    q('.left-n').textContent = String(parLeft());
    const ex2 = q('.stat-extra');
    ex2.hidden = moves.length <= level.par;
    ex2.textContent = `ゆとり ${Math.max(0, moves.length - level.par)}/${SLACK}`;
    q('.rest-n').textContent = String(remaining(R, s));
    undoBtn.disabled = (undoStack.length === 0 && !stash) || cleared;
    undoBtn.classList.toggle('need', stuckNow && !cleared);
    pvCell = -1;
    gPv.replaceChildren();
    drawDots();
    drawMarks();
  };
  const persist = (): void => {
    if (cleared) return;
    if (moves.length === 0 && hintsUsed === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { m: moves.slice(), h: hintsUsed });
  };

  /** 手数が たりなくなったかを 調べて 穏やかに 知らせる（もう そろえられない = 「もどす」が 光る / ぴったりでは むり = 文だけ） */
  const checkStuck = (announce: boolean): void => {
    const wasStuck = stuckNow;
    const wasSoft = softNow;
    if (isGoal(R, s)) {
      stuckNow = false;
      softNow = false;
    } else {
      stuckNow = left() <= 0 || !ex.solvable(s, left());
      softNow = !stuckNow && (parLeft() <= 0 || !ex.solvable(s, parLeft()));
    }
    if (stuckNow && (announce || !wasStuck)) {
      if (announce) sfx.stuck();
      setMsg(left() <= 0 ? '手数をつかいきったよ。「戻す」で一つもどろう' : 'もう揃えられないよ。「戻す」で一つもどろう', true);
    } else if (softNow && (announce || !wasSoft)) {
      setMsg(`ぴったりでは届かないよ。あと ${left()} 手まで OK（★が 1 つへる）`, true);
    } else if (!stuckNow && !softNow && (wasStuck || wasSoft)) setMsg(baseMsg());
  };

  // ---- クリア ----
  const win = (): void => {
    cleared = true;
    clearHint();
    window.clearTimeout(noteTimer);
    setMsg('');
    const extra = Math.max(0, moves.length - level.par);
    const st = deps.store.record(level.id, hintsUsed, extra);
    refresh();
    board.classList.add('solved');
    root.classList.add('is-cleared');
    let k = 0;
    for (const [cell, e] of els) {
      if (s[cell] === WH) {
        e.g.classList.add('win');
        e.g.style.setProperty('--wd', `${(k++ % 7) * 70 + 500}ms`);
      }
    }
    later(() => sfx.clear(), noMotion ? 0 : 500);
    if (!noMotion) {
      for (let i = 0; i < 14; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${6 + Math.random() * 88}%`;
        sp.style.top = `${6 + Math.random() * 88}%`;
        sp.style.animationDelay = `${0.5 + Math.random() * 0.5}s`;
        sp.textContent = '✦';
        stage.appendChild(sp);
      }
    }
    srEl.textContent = isMark ? '☆ が全部しろになったよ' : 'くろねこが全部ひっくり返ったよ';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-stars').innerHTML = stars(st);
      q('.message-sub').textContent = [hintsUsed ? `ヒント ${hintsUsed} 回` : 'ヒントなし', extra ? `ゆとり ${extra} 手` : 'ぴったり'].join(' ・ ');
      q('.game-message').hidden = false;
    }, noMotion ? 300 : 1500);
  };

  // ---- 1 手 ----
  const snap = (): Snap => ({ s: s.slice(), moves: moves.slice() });
  const place = (cell: number, flips: number[]): void => {
    undoStack.push(snap());
    if (undoStack.length > 300) undoStack.shift();
    stash = null;
    clearHint();
    s = applyAt(s, cell, flips);
    moves.push(cell);
    // 置いた マスから 近い順に 時間差（同じ向きの ねこは 手前から 順に）
    const r0 = Math.floor(cell / cols);
    const c0 = cell % cols;
    const order = new Map<number, number>();
    for (const f of flips) order.set(f, Math.max(Math.abs(Math.floor(f / cols) - r0), Math.abs((f % cols) - c0)) - 1);
    reconcile(order);
    sfx.place(flips.length);
    srEl.textContent = `${Math.floor(cell / cols) + 1} 行 ${(cell % cols) + 1} 列においた。${flips.length} 匹ひっくり返った。残り ${Math.max(0, left())} 手`;
    persist();
    if (isGoal(R, s)) win();
    else checkStuck(true);
    refresh();
  };

  /** おけない マスを タップしたときの 合図。小さく 揺れる + 「×」の 印（動きを 切っていても・色が 見えなくても 分かる） */
  const miss = (cell: number): void => {
    const e = els.get(cell);
    if (e && !noMotion) {
      e.inner.classList.remove('shake');
      void e.inner.getBoundingClientRect();
      e.inner.classList.add('shake');
      later(() => e.inner.classList.remove('shake'), 400);
    }
    const g = mk('g', { class: 'miss-fx' }, gFx);
    const r = Math.max(5, t * 0.18);
    mk('rect', { x: px(cell) + 3, y: py(cell) + 3, width: t - 6, height: t - 6, rx: r, fill: '#e0526a', 'fill-opacity': 0.12, stroke: '#e0526a', 'stroke-width': 3, 'stroke-dasharray': '6 5' }, g);
    const fs = Math.max(16, t * 0.46);
    const x = mk('text', { x: cx(cell), y: cy(cell) + fs * 0.36, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 800, fill: '#7a6a62', stroke: '#fff', 'stroke-width': 4, 'paint-order': 'stroke', 'font-family': 'system-ui,sans-serif' }, g);
    x.textContent = '×';
    later(() => g.remove(), 700);
  };

  let lastPlace = { cell: -1, at: 0 };
  const tapCell = (cell: number): void => {
    if (cleared) return;
    // 置いた直後の 同じ マスへの 連打（ダブルタップ）は 無視する
    if (cell === lastPlace.cell && performance.now() - lastPlace.at < 160) return;
    if (curHint) clearHint();
    const v = s[cell]!;
    if (v !== E) {
      sfx.miss();
      miss(cell);
      setMsg(v === 9 ? 'かべには置けないよ' : 'そこには猫がいるよ', true, 1800);
      return;
    }
    if (left() <= 0) {
      sfx.miss();
      miss(cell);
      setMsg('手数がないよ。「戻す」でもどろう', true, 2200);
      return;
    }
    const fl = flipsAt(R, s, cell);
    if (!fl.length) {
      sfx.miss();
      miss(cell);
      setMsg('ここははさめないよ（● のマスにおこう）', true, 2200);
      return;
    }
    if (!stuckNow && msgEl.classList.contains('note')) setMsg(baseMsg());
    lastPlace = { cell, at: performance.now() };
    place(cell, fl);
  };

  // ---- ポインタ（タップだけ。10px 動いたら 取り消し）----
  let down: { id: number; x: number; y: number; cell: number; moved: boolean } | null = null;
  const cellAt = (ev: PointerEvent): number => {
    const r = board.getBoundingClientRect();
    const x = ev.clientX - r.left;
    const y = ev.clientY - r.top;
    if (x < 0 || y < 0 || x >= cols * t || y >= rows * t) return -1;
    return Math.floor(y / t) * cols + Math.floor(x / t);
  };
  const onDown = (ev: PointerEvent): void => {
    if (cleared || down || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const cell = cellAt(ev);
    if (cell < 0) return;
    ev.preventDefault();
    down = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, cell, moved: false };
    preview(cell);
  };
  const onMove = (ev: PointerEvent): void => {
    if (down && ev.pointerId === down.id) {
      if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > TAP_PX) {
        down.moved = true;
        preview(-1);
      }
    } else if (!down && ev.pointerType === 'mouse') preview(cellAt(ev));
  };
  const onLeave = (ev: PointerEvent): void => {
    if (ev.pointerType === 'mouse' && !down) preview(-1);
  };
  const onUp = (ev: PointerEvent): void => {
    const d = down;
    if (!d || ev.pointerId !== d.id) return;
    down = null;
    preview(-1);
    if (d.moved) return;
    if (cellAt(ev) !== d.cell) return;
    tapCell(d.cell);
  };
  const onCancel = (ev: PointerEvent): void => {
    if (down && ev.pointerId === down.id) down = null;
    preview(-1);
  };

  const restoreSnap = (sn: Snap): void => {
    s = sn.s.slice();
    moves = sn.moves.slice();
  };
  /** もどした / やりなおした あとの 見た目（変わった ねこは いっせいに 返る） */
  const afterRestore = (): void => {
    reconcile();
    stuckNow = false;
    softNow = false;
    checkStuck(false);
    if (!stuckNow && !softNow) setMsg(baseMsg());
    refresh();
    persist();
  };
  const undo = (): void => {
    if (cleared) return;
    clearHint();
    if (undoStack.length) restoreSnap(undoStack.pop()!);
    else if (stash) {
      restoreSnap(stash.cur);
      undoStack = stash.undo;
      stash = null;
    } else return;
    sfx.back();
    afterRestore();
  };
  const retry = (): void => {
    if (cleared) return;
    clearHint();
    if (moves.length === 0) return;
    stash = { cur: snap(), undo: undoStack };
    undoStack = [];
    s = initial.slice();
    moves = [];
    sfx.back();
    afterRestore();
  };
  const doHint = (): void => {
    if (cleared) return;
    clearHint();
    const h = hintFor(R, s, left(), ex, level.sol);
    if (h.kind === 'done') return;
    if (h.kind === 'stuck') {
      sfx.hint();
      setMsg(h.text, true);
      undoBtn.classList.add('need');
      return;
    }
    sfx.hint();
    hintsUsed++;
    curHint = h;
    drawHint();
    setMsg(`${h.name} ― ${h.text}`, true);
    persist();
    hintTimer = window.setTimeout(() => {
      clearHint();
      setMsg(baseMsg());
    }, 9000);
  };

  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    if (el.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (el.closest('.help-btn')) openHelpSheet();
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.undo-btn')) undo();
    else if (el.closest('.retry-btn')) retry();
    else if (el.closest('.hint-btn')) doHint();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (el.closest('.again-btn')) deps.go({ screen: 'play', levelId: level.id });
    else if (el.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  const noCtx = (ev: Event): void => ev.preventDefault();
  root.addEventListener('click', onClick);
  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onCancel);
  board.addEventListener('pointerleave', onLeave);
  board.addEventListener('contextmenu', noCtx);
  document.addEventListener('gesturestart', noCtx);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  window.addEventListener('orientationchange', layout);

  // ---- 開始（途中保存があれば 手を 順に 打ち直す。合わない手が あれば そこで やめる）----
  const saved = deps.store.progress(level.id);
  if (saved) {
    let cur = s;
    const done: number[] = [];
    for (const cell of saved.m) {
      if (done.length >= limit || cell < 0 || cell >= n) break;
      const fl = flipsAt(R, cur, cell);
      if (!fl.length) break;
      undoStack.push({ s: cur.slice(), moves: done.slice() });
      cur = applyAt(cur, cell, fl);
      done.push(cell);
      if (isGoal(R, cur)) break;
    }
    if (!isGoal(R, cur)) {
      s = cur;
      moves = done;
      hintsUsed = saved.h;
    } else undoStack = [];
  }
  layout();
  checkStuck(false);
  refresh();
  if (!stuckNow && !softNow) setMsg(baseMsg());

  return () => {
    disposed = true;
    window.clearTimeout(hintTimer);
    window.clearTimeout(noteTimer);
    window.clearTimeout(overlayTimer);
    for (const id of timers) window.clearTimeout(id);
    for (const e of els.values()) window.clearTimeout(e.timer);
    ro.disconnect();
    window.removeEventListener('orientationchange', layout);
    document.removeEventListener('gesturestart', noCtx);
    root.removeEventListener('click', onClick);
  };
}
