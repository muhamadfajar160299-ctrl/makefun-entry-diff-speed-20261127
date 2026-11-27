// solve.js — an original, dependency-free implementation of the
// makefun-diff 1.0.0 patch format.
//
// A text is split into lines after every '\n' (the only separator; a '\r'
// belongs to its line). Two lines are equal only when their code units are
// identical, newline included.
//
// The edit script keeps the common prefix of lines, then the common suffix
// of what is left. Between them runs Myers' greedy search from the first
// lines: on each diagonal the path reaching furthest into the old text is
// kept, and when a deletion and an insertion reach the same point the
// deletion wins. No path ever moves past either text's end, no edge
// diagonal is pruned, and every run of lines equal in both texts is
// followed as far as it goes. The first path to reach both ends is the
// script.
//
// The patch starts with:
//   makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I
// then per hunk a line "@ os ol ns nl" (os is one more than the old lines
// before the hunk, ol the old lines it covers, ns and nl the same for the
// new text) and one line per line it covers, prefixed '=' when kept, '-'
// when deleted, '+' when inserted. Within each run of changes the deletions
// come before the insertions. Up to 3 kept lines are shown before and after
// each run, and two runs at most 6 kept lines apart share one hunk. A line
// that ends its text without a newline is written with one newline added
// and followed by a line '%'. Identical texts produce the header alone.
//
// This file was written from the prose specification only. No public diff
// library is used or copied.

const KEEP = 0;
const DEL = 1;
const INS = 2;

// Split a text into lines, each keeping its trailing '\n' when present.
// The empty text has no lines; a trailing line without '\n' is a line too.
function splitLines(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const idx = text.indexOf('\n', start);
    if (idx === -1) break;
    lines.push(text.slice(start, idx + 1));
    start = idx + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

export function run(input) {
  const oldText = input.old;
  const newText = input.new;

  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const N = oldLines.length;
  const M = newLines.length;

  // Intern every distinct line to a small integer so the hot search
  // compares integers instead of strings. One fresh table per case.
  const ids = new Map();
  const oldIds = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const line = oldLines[i];
    let id = ids.get(line);
    if (id === undefined) {
      id = ids.size;
      ids.set(line, id);
    }
    oldIds[i] = id;
  }
  const newIds = new Int32Array(M);
  for (let i = 0; i < M; i++) {
    const line = newLines[i];
    let id = ids.get(line);
    if (id === undefined) {
      id = ids.size;
      ids.set(line, id);
    }
    newIds[i] = id;
  }

  // Common prefix of lines, then common suffix of what is left.
  let a0 = 0;
  let b0 = 0;
  while (a0 < N && b0 < M && oldIds[a0] === newIds[b0]) {
    a0++;
    b0++;
  }
  let a1 = N;
  let b1 = M;
  while (a1 > a0 && b1 > b0 && oldIds[a1 - 1] === newIds[b1 - 1]) {
    a1--;
    b1--;
  }
  const n = a1 - a0;
  const m = b1 - b0;
  const prefixLen = a0;
  const suffixLen = N - a1;

  // Op arrays for the whole texts: op / old line / new line per step.
  // Length is at most N + M (keeps + deletions + insertions).
  const op = new Int8Array(N + M);
  const opOld = new Int32Array(N + M);
  const opNew = new Int32Array(N + M);

  for (let i = 0; i < prefixLen; i++) {
    op[i] = KEEP;
    opOld[i] = i;
    opNew[i] = i;
  }

  let midLen = 0;

  if (n === 0) {
    // Only insertions in the middle.
    for (let j = 0; j < m; j++) {
      op[prefixLen + j] = INS;
      opOld[prefixLen + j] = -1;
      opNew[prefixLen + j] = b0 + j;
    }
    midLen = m;
  } else if (m === 0) {
    // Only deletions in the middle.
    for (let i = 0; i < n; i++) {
      op[prefixLen + i] = DEL;
      opOld[prefixLen + i] = a0 + i;
      opNew[prefixLen + i] = -1;
    }
    midLen = n;
  } else {
    midLen = myersMiddle(oldIds, newIds, a0, b0, n, m, op, opOld, opNew, prefixLen);
  }

  // Common suffix lines are kept.
  const suffixStart = prefixLen + midLen;
  for (let t = 0; t < suffixLen; t++) {
    op[suffixStart + t] = KEEP;
    opOld[suffixStart + t] = a1 + t;
    opNew[suffixStart + t] = b1 + t;
  }
  const L = suffixStart + suffixLen;

  return renderPatch(oldLines, newLines, N, M, op, opOld, opNew, L);
}

// Myers' greedy search over the middle regions oldIds[a0 .. a0+n) and
// newIds[b0 .. b0+m). Writes the middle ops into op/opOld/opNew starting
// at `at` and returns how many ops were written.
function myersMiddle(oldIds, newIds, a0, b0, n, m, op, opOld, opNew, at) {
  const A = oldIds.subarray(a0, a0 + n);
  const B = newIds.subarray(b0, b0 + m);
  const maxD = n + m;

  // vs[d] is the V array after d edits: vs[d][k + d] is the furthest x
  // reached on diagonal k (k = x - y) with d edits.
  const vs = new Array(maxD + 1);
  const v0 = new Int32Array(1);
  v0[0] = 0;
  vs[0] = v0;
  let vPrev = v0;

  let D = -1;
  let K = 0;
  for (let d = 1; d <= maxD; d++) {
    const vd = new Int32Array(2 * d + 1);
    let done = false;
    for (let j = 0; j <= 2 * d; j += 2) {
      // k = j - d. vPrev holds d - 1, indexed by kk + (d - 1):
      // diagonal k - 1 sits at j - 2, diagonal k + 1 at j.
      let x;
      if (j === 0) {
        // k == -d: only an insertion can reach this diagonal.
        x = vPrev[0];
      } else if (j === 2 * d) {
        // k == d: only a deletion can reach this diagonal.
        x = vPrev[2 * d - 2] + 1;
      } else if (vPrev[j - 2] + 1 < vPrev[j]) {
        // The insertion reaches strictly further.
        x = vPrev[j];
      } else {
        // The deletion reaches at least as far; on a tie it wins.
        x = vPrev[j - 2] + 1;
      }
      let y = x + d - j; // y = x - k
      // Follow the run of equal lines as far as it goes.
      while (x < n && y < m && A[x] === B[y]) {
        x++;
        y++;
      }
      vd[j] = x;
      if (x >= n && y >= m) {
        D = d;
        K = j - d;
        done = true;
        break;
      }
    }
    vs[d] = vd;
    vPrev = vd;
    if (done) break;
  }

  // Walk the winning path back from (n, m), collecting ops in reverse.
  const rOp = [];
  const rOld = [];
  const rNew = [];
  let x = n;
  let y = m;
  let d = D;
  let k = K;
  while (d > 0) {
    const vPrevD = vs[d - 1];
    const off = d - 1;
    let prevK;
    if (k === -d || (k !== d && vPrevD[k - 1 + off] + 1 < vPrevD[k + 1 + off])) {
      // The step into this diagonal was an insertion: it came from k + 1.
      prevK = k + 1;
    } else {
      // The step into this diagonal was a deletion: it came from k - 1.
      prevK = k - 1;
    }
    const prevX = vPrevD[prevK + off];
    const prevY = prevX - prevK;
    if (prevK === k + 1) {
      // Insertion from (prevX, prevY) to (prevX, prevY + 1), then a run
      // of equal lines from there to (x, y).
      for (let i = x - 1; i >= prevX; i--) {
        rOp.push(KEEP);
        rOld.push(a0 + i);
        rNew.push(b0 + (prevY + 1 + (i - prevX)));
      }
      rOp.push(INS);
      rOld.push(-1);
      rNew.push(b0 + prevY);
    } else {
      // Deletion from (prevX, prevY) to (prevX + 1, prevY), then a run
      // of equal lines from there to (x, y).
      for (let i = x - 1; i >= prevX + 1; i--) {
        rOp.push(KEEP);
        rOld.push(a0 + i);
        rNew.push(b0 + (prevY + (i - (prevX + 1))));
      }
      rOp.push(DEL);
      rOld.push(a0 + prevX);
      rNew.push(-1);
    }
    x = prevX;
    y = prevY;
    k = prevK;
    d--;
  }
  // Any equal run left before the first edit.
  for (let i = x - 1; i >= 0; i--) {
    rOp.push(KEEP);
    rOld.push(a0 + i);
    rNew.push(b0 + i);
  }

  const midLen = rOp.length;
  for (let t = 0; t < midLen; t++) {
    const s = midLen - 1 - t;
    op[at + t] = rOp[s];
    opOld[at + t] = rOld[s];
    opNew[at + t] = rNew[s];
  }
  return midLen;
}

// Render the op sequence as the patch text.
function renderPatch(oldLines, newLines, N, M, op, opOld, opNew, L) {
  // Count deletions and insertions.
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < L; i++) {
    if (op[i] === DEL) deleted++;
    else if (op[i] === INS) inserted++;
  }

  // Group change runs into hunks: runs at most 6 kept lines apart share
  // one hunk, and each hunk shows up to 3 kept lines around its runs.
  const hunks = [];
  let i = 0;
  while (i < L) {
    if (op[i] === KEEP) {
      i++;
      continue;
    }
    let s = i;
    while (i < L && op[i] !== KEEP) i++;
    const e = i;
    let hs = s;
    let c = 0;
    while (hs > 0 && c < 3 && op[hs - 1] === KEEP) {
      hs--;
      c++;
    }
    let he = e;
    c = 0;
    while (he < L && c < 3 && op[he] === KEEP) {
      he++;
      c++;
    }
    if (hunks.length > 0) {
      const prev = hunks[hunks.length - 1];
      if (s - prev.runEnd <= 6) {
        prev.he = he;
        prev.runEnd = e;
        continue;
      }
    }
    hunks.push({ hs, he, runEnd: e });
  }

  // Prefix counts of old/new lines, so each hunk header is O(1).
  const oldBefore = new Int32Array(L + 1);
  const newBefore = new Int32Array(L + 1);
  for (let t = 0; t < L; t++) {
    oldBefore[t + 1] = oldBefore[t] + (op[t] !== INS ? 1 : 0);
    newBefore[t + 1] = newBefore[t] + (op[t] !== DEL ? 1 : 0);
  }

  const parts = [];
  parts.push(
    'makefun-diff/1 old=' + N + ' new=' + M +
    ' hunks=' + hunks.length +
    ' deleted=' + deleted + ' inserted=' + inserted + '\n',
  );
  if (hunks.length === 0) return parts.join('');

  for (let h = 0; h < hunks.length; h++) {
    const { hs, he } = hunks[h];
    const os = 1 + oldBefore[hs];
    const ol = oldBefore[he] - oldBefore[hs];
    const ns = 1 + newBefore[hs];
    const nl = newBefore[he] - newBefore[hs];
    parts.push('@ ' + os + ' ' + ol + ' ' + ns + ' ' + nl + '\n');
    let t = hs;
    while (t < he) {
      if (op[t] === KEEP) {
        parts.push(emitLine('=', oldLines[opOld[t]]));
        t++;
      } else {
        let j = t;
        while (j < he && op[j] !== KEEP) j++;
        // Deletions before insertions inside the run.
        for (let u = t; u < j; u++) {
          if (op[u] === DEL) parts.push(emitLine('-', oldLines[opOld[u]]));
        }
        for (let u = t; u < j; u++) {
          if (op[u] === INS) parts.push(emitLine('+', newLines[opNew[u]]));
        }
        t = j;
      }
    }
  }
  return parts.join('');
}

// One patch line: the prefix, the line itself, and, when the line ends its
// text with no newline, one added newline plus a '%' line.
function emitLine(prefix, line) {
  if (line.charCodeAt(line.length - 1) === 10) return prefix + line;
  return prefix + line + '\n%\n';
}
