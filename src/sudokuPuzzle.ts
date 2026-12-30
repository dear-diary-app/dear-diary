// Sudoku puzzles for the two-player page. A full grid is built with randomized
// backtracking, then cells are removed while the puzzle keeps a single solution.
export type Difficulty = "easy" | "medium" | "hard";
export const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];
const CLUES: Record<Difficulty, number> = { easy: 42, medium: 34, hard: 27 };
const ALL = 0x1ff;

const bit = (v: number) => 1 << (v - 1);
const rowOf = (i: number) => (i / 9) | 0;
const colOf = (i: number) => i % 9;
const boxOf = (i: number) => (((i / 9) | 0) / 3 | 0) * 3 + ((i % 9) / 3 | 0);

function masks(grid: number[]) {
  const rows = new Array(9).fill(0),
    cols = new Array(9).fill(0),
    boxes = new Array(9).fill(0);
  for (let i = 0; i < 81; i++) {
    const v = grid[i];
    if (!v) continue;
    rows[rowOf(i)] |= bit(v);
    cols[colOf(i)] |= bit(v);
    boxes[boxOf(i)] |= bit(v);
  }
  return { rows, cols, boxes };
}

function solve(grid: number[], limit: number, shuffle = false): number {
  const work = grid.slice(),
    { rows, cols, boxes } = masks(work);
  let found = 0;
  const options = (i: number) => {
    const used = rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)];
    const list: number[] = [];
    for (let v = 1; v <= 9; v++) if (!(used & bit(v))) list.push(v);
    return list;
  };
  const walk = (): boolean => {
    let best = -1,
      bestList: number[] | null = null;
    for (let i = 0; i < 81; i++) {
      if (work[i]) continue;
      const list = options(i);
      if (!list.length) return false;
      if (!bestList || list.length < bestList.length) {
        best = i;
        bestList = list;
        if (list.length === 1) break;
      }
    }
    if (best < 0) {
      found++;
      return found >= limit;
    }
    const list = bestList!;
    if (shuffle) for (let k = list.length - 1; k > 0; k--) {
      const j = (Math.random() * (k + 1)) | 0;
      [list[k], list[j]] = [list[j], list[k]];
    }
    const r = rowOf(best),
      c = colOf(best),
      b = boxOf(best);
    for (const v of list) {
      work[best] = v;
      rows[r] |= bit(v);
      cols[c] |= bit(v);
      boxes[b] |= bit(v);
      if (walk()) {
        work[best] = 0;
        rows[r] &= ~bit(v);
        cols[c] &= ~bit(v);
        boxes[b] &= ~bit(v);
        return true;
      }
      work[best] = 0;
      rows[r] &= ~bit(v);
      cols[c] &= ~bit(v);
      boxes[b] &= ~bit(v);
    }
    return false;
  };
  walk();
  return found;
}

export function solvedGrid(): number[] {
  const work = new Array(81).fill(0),
    { rows, cols, boxes } = masks(work);
  const fill = (): boolean => {
    let best = -1,
      bestList: number[] | null = null;
    for (let i = 0; i < 81; i++) {
      if (work[i]) continue;
      const used = rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)];
      const list: number[] = [];
      for (let v = 1; v <= 9; v++) if (!(used & bit(v))) list.push(v);
      if (!list.length) return false;
      if (!bestList || list.length < bestList.length) {
        best = i;
        bestList = list;
        if (list.length === 1) break;
      }
    }
    if (best < 0) return true;
    const list = bestList!;
    for (let k = list.length - 1; k > 0; k--) {
      const j = (Math.random() * (k + 1)) | 0;
      [list[k], list[j]] = [list[j], list[k]];
    }
    const r = rowOf(best),
      c = colOf(best),
      b = boxOf(best);
    for (const v of list) {
      work[best] = v;
      rows[r] |= bit(v);
      cols[c] |= bit(v);
      boxes[b] |= bit(v);
      if (fill()) return true;
      work[best] = 0;
      rows[r] &= ~bit(v);
      cols[c] &= ~bit(v);
      boxes[b] &= ~bit(v);
    }
    return false;
  };
  fill();
  return work;
}

export function countSolutions(grid: number[], limit = 2): number {
  return solve(grid, limit);
}

export function generate(difficulty: Difficulty): {
  puzzle: number[];
  solution: number[];
} {
  const solution = solvedGrid();
  const puzzle = solution.slice();
  const target = CLUES[difficulty];
  let clues = 81;
  const order = Array.from({ length: 81 }, (_, i) => i);
  for (let k = order.length - 1; k > 0; k--) {
    const j = (Math.random() * (k + 1)) | 0;
    [order[k], order[j]] = [order[j], order[k]];
  }
  for (const i of order) {
    if (clues <= target) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (countSolutions(puzzle, 2) !== 1) puzzle[i] = keep;
    else clues--;
  }
  return { puzzle, solution };
}
