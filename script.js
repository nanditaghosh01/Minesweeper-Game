'use strict';
const DIFFICULTIES = {
  easy: { rows : 9,  cols : 9,  mines : 10 },
  medium: { rows : 16, cols : 16, mines : 40 },
  hard: { rows : 16, cols : 30, mines : 99 },
};
let state = {
  rows : 9, cols : 9, mines : 10, board: [], revealed: 0, flagCount: 0, gameOver: false, won: false, 
  started: false, timerVal: 0, timerInterval: null, difficulty: 'easy', focusRow: 0, focusCol: 0,
};
const boardEl = document.getElementById('board');
const mineCounterEl = document.getElementById('mine-counter');
const timerEl = document.getElementById('timer');
const overlayEl = document.getElementById('overlay');
const overlayIcon = document.getElementById('overlay-icon');
const overlayTitle = document.getElementById('overlay-title');
const overlayMsg = document.getElementById('overlay-msg');
const overlayRetry = document.getElementById('overlay-retry');
const overlayClose = document.getElementById('overlay-close');
const diffBtns = document.querySelectorAll('.diff-btn');
const customInputs = document.getElementById('custom-inputs');
const cellSizeInput = document.getElementById('cell-size');
const resetBtn = document.getElementById('reset-btn');
const newGameBtn = document.getElementById('new-game-btn');
const resetStatsBtn = document.getElementById('reset-stats-btn');
const lbList = document.getElementById('lb-list');
const lbTabs = document.querySelectorAll('.lb-tab');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function neighbours(r, c) {
  const dirs = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  return dirs.map(([dr,dc]) => [r+dr, c+dc])
             .filter(([nr,nc]) => nr >= 0 && nr < state.rows && nc >= 0 && nc < state.cols);
}
function createEmptyBoard(rows, cols) {
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      r, c, mine: false, count: 0, revealed: false, flagged: false, question: false,
    }))
  );
}
function placeMines(safeR, safeC) {
  const { rows, cols, mines, board } = state;
  const safeSet = new Set(
    [[safeR, safeC], ...neighbours(safeR, safeC)].map(([r,c]) => `${r},${c}`)
  );
  let placed = 0;
  while (placed < mines) {
    const r = Math.floor(Math.random() * rows);
    const c = Math.floor(Math.random() * cols);
    const key = `${r},${c}`;
    if (!board[r][c].mine && !safeSet.has(key)) {
      board[r][c].mine = true;
      placed++;
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!board[r][c].mine) {
        board[r][c].count = neighbours(r, c).filter(([nr,nc]) => board[nr][nc].mine).length;
      }
    }
  }
}
function renderBoard() {
  const size = parseInt(cellSizeInput.value, 10);
  document.documentElement.style.setProperty('--cell-size', size + 'px');
  boardEl.style.gridTemplateColumns = `repeat(${state.cols}, var(--cell-size))`;
  boardEl.innerHTML = '';
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const cell = state.board[r][c];
      const el = document.createElement('div');
      el.className = 'cell';
      el.dataset.r = r;
      el.dataset.c = c;
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', `Row ${r+1} Col ${c+1}`);
      updateCellEl(el, cell);
      el.addEventListener('click', () => handleReveal(r, c));
      el.addEventListener('contextmenu', e  => { e.preventDefault(); handleFlag(r, c); });
      el.addEventListener('keydown', e  => handleKeyDown(e, r, c));
      boardEl.appendChild(el);
    }
  }
}
function getCellEl(r, c) {
  return boardEl.querySelector(`[data-r="${r}"][data-c="${c}"]`);
}
function updateCellEl(el, cell) {
  el.className = 'cell';
  el.textContent = '';
  if (cell.revealed) {
    el.classList.add('revealed');
    if (cell.mine) {
      el.classList.add('mine');
      el.textContent = '💣';
    } else if (cell.count > 0) {
      el.textContent = cell.count;
      el.classList.add(`n${cell.count}`);
    }
  } else if (cell.flagged) {
    el.classList.add('flagged');
    el.textContent = '🚩';
  } else if (cell.question) {
    el.classList.add('question');
    el.textContent = '❓';
  } else {
    el.classList.add('hidden-cell');
  }
}
function refreshCell(r, c) {
  const el = getCellEl(r, c);
  if (el) updateCellEl(el, state.board[r][c]);
}
function updateHUD() {
  mineCounterEl.textContent = String(state.mines - state.flagCount).padStart(3, '0');
  timerEl.textContent = String(state.timerVal).padStart(3, '0');
}
function startTimer() {
  if (state.timerInterval) return;
  state.timerInterval = setInterval(() => {
    if (state.timerVal < 999) state.timerVal++;
    timerEl.textContent = String(state.timerVal).padStart(3, '0');
  }, 1000);
}
function stopTimer() {
  clearInterval(state.timerInterval);
  state.timerInterval = null;
}
function handleReveal(r, c) {
  const { board, gameOver, won } = state;
  if (gameOver || won) return;
  const cell = board[r][c];
  if (cell.flagged || cell.question || cell.revealed) {
    // chord: if revealed number cell, check flags
    if (cell.revealed && cell.count > 0) chordReveal(r, c);
    return;
  }
  if (!state.started) {
    placeMines(r, c);
    state.started = true;
    startTimer();
  }
  if (cell.mine) {
    cell.revealed = true;
    const el = getCellEl(r, c);
    if (el) { el.classList.add('mine-hit'); el.textContent = '💣'; }
    triggerGameOver(r, c);
    return;
  }
  floodReveal(r, c);
  checkWin();
}
function floodReveal(startR, startC) {
  const { board } = state;
  const queue = [[startR, startC]];
  const visited = new Set();
  while (queue.length) {
    const [r, c] = queue.shift();
    const key = `${r},${c}`;
    if (visited.has(key)) continue;
    visited.add(key);
    const cell = board[r][c];
    if (cell.revealed || cell.flagged || cell.mine) continue;
    cell.revealed = true;
    state.revealed++;
    refreshCell(r, c);
    if (cell.count === 0) {
      for (const [nr, nc] of neighbours(r, c)) {
        const nkey = `${nr},${nc}`;
        if (!visited.has(nkey) && !board[nr][nc].revealed) {
          queue.push([nr, nc]);
        }
      }
    }
  }
}
function chordReveal(r, c) {
  const { board, gameOver, won } = state;
  if (gameOver || won) return;
  const cell = board[r][c];
  const nbrs = neighbours(r, c);
  const flaggedCount = nbrs.filter(([nr,nc]) => board[nr][nc].flagged).length;
  if (flaggedCount !== cell.count) return;
  for (const [nr, nc] of nbrs) {
    const nb = board[nr][nc];
    if (!nb.revealed && !nb.flagged) {
      if (nb.mine) {
        nb.revealed = true;
        const el = getCellEl(nr, nc);
        if (el) { el.classList.add('mine-hit'); el.textContent = '💣'; }
        triggerGameOver(nr, nc);
        return;
      }
      floodReveal(nr, nc);
    }
  }
  checkWin();
}
function handleFlag(r, c) {
  const { board, gameOver, won } = state;
  if (gameOver || won) return;
  const cell = board[r][c];
  if (cell.revealed) return;
  if (!cell.flagged && !cell.question) {
    cell.flagged = true;
    state.flagCount++;
  } else if (cell.flagged) {
    cell.flagged = false;
    cell.question = true;
    state.flagCount--;
  } else {
    cell.question = false;
  }
  refreshCell(r, c);
  updateHUD();
}
function triggerGameOver(hitR, hitC) {
  state.gameOver = true;
  stopTimer();
  const { board, rows, cols } = state;
  const mines = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c].mine && !(r === hitR && c === hitC)) mines.push([r, c]);
    }
  }
  mines.forEach(([r, c], i) => {
    setTimeout(() => {
      const cell = board[r][c];
      const el = getCellEl(r, c);
      if (!el) return;
      if (cell.flagged) {
        el.className = 'cell mine-flagged';
        el.textContent = '🚩';
      } else {
        cell.revealed = true;
        el.className = 'cell mine';
        el.textContent = '💣';
      }
    }, i * 60);
  });
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = board[r][c];
      if (cell.flagged && !cell.mine) {
        const el = getCellEl(r, c);
        if (el) { el.className = 'cell wrong-flag'; el.textContent = '❌'; }
      }
    }
  }
  const delay = Math.min(mines.length * 60 + 400, 4000);
  setTimeout(() => showOverlay(false), delay);
  updateStats(false);
}
function checkWin() {
  const nonMine = state.rows * state.cols - state.mines;
  if (state.revealed >= nonMine) {
    state.won = true;
    stopTimer();
    showOverlay(true);
    updateStats(true);
    updateLeaderboard(state.difficulty, state.timerVal);
  }
}
function showOverlay(won) {
  overlayIcon.textContent = won ? '🎉' : '💥';
  overlayTitle.textContent = won ? 'YOU WIN!' : 'BOOM!';
  overlayMsg.textContent = won
    ? `Cleared in ${state.timerVal}s. Well played!`
    : 'A mine was triggered. Better luck next time.';
  overlayEl.classList.remove('hidden');
}
overlayRetry.addEventListener('click', () => {
  overlayEl.classList.add('hidden');
  initGame();
});
overlayClose.addEventListener('click', () => overlayEl.classList.add('hidden'));
function initGame(keepDiff = true) {
  stopTimer();
  if (!keepDiff) {
    if (state.difficulty === 'custom') {
      state.rows = clamp(parseInt(document.getElementById('custom-rows').value, 10), 5, 30);
      state.cols = clamp(parseInt(document.getElementById('custom-cols').value, 10), 5, 50);
      state.mines = clamp(parseInt(document.getElementById('custom-mines').value, 10), 1, state.rows * state.cols - 9);
    } else {
      const d = DIFFICULTIES[state.difficulty];
      state.rows = d.rows; state.cols = d.cols; state.mines = d.mines;
    }
  }
  state.board = createEmptyBoard(state.rows, state.cols);
  state.revealed = 0;
  state.flagCount = 0;
  state.gameOver = false;
  state.won = false;
  state.started = false;
  state.timerVal = 0;
  state.timerInterval = null;
  state.focusRow = 0;
  state.focusCol = 0;
  renderBoard();
  updateHUD();
  overlayEl.classList.add('hidden');
}
function handleKeyDown(e, r, c) {
  const { rows, cols } = state;
  let nr = r, nc = c;
  switch (e.key) {
    case 'ArrowUp': nr = r - 1; break;
    case 'ArrowDown': nr = r + 1; break;
    case 'ArrowLeft': nc = c - 1; break;
    case 'ArrowRight': nc = c + 1; break;
    case 'Enter': handleReveal(r, c); return;
    case ' ': e.preventDefault(); handleFlag(r, c); return;
    default: return;
  }
  e.preventDefault();
  nr = clamp(nr, 0, rows - 1);
  nc = clamp(nc, 0, cols - 1);
  getCellEl(nr, nc)?.focus();
}
diffBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    diffBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.difficulty = btn.dataset.diff;
    customInputs.classList.toggle('visible', state.difficulty === 'custom');
    initGame(false);
  });
});
resetBtn.addEventListener('click', () => initGame(true));
newGameBtn.addEventListener('click', () => initGame(false));
cellSizeInput.addEventListener('input', () => {
  const size = parseInt(cellSizeInput.value, 10);
  document.documentElement.style.setProperty('--cell-size', size + 'px');
});
function loadStats() {
  return JSON.parse(localStorage.getItem('ms_stats') || '{"played":0,"won":0}');
}
function saveStats(s) { localStorage.setItem('ms_stats', JSON.stringify(s)); }
function updateStats(won) {
  const s = loadStats();
  s.played++;
  if (won) s.won++;
  saveStats(s);
  renderStats(s);
}
function renderStats(s) {
  s = s || loadStats();
  document.getElementById('stat-played').textContent = s.played;
  document.getElementById('stat-won').textContent    = s.won;
  const rate = s.played > 0 ? Math.round(s.won / s.played * 100) : 0;
  document.getElementById('stat-rate').textContent   = rate + '%';
}
resetStatsBtn.addEventListener('click', () => {
  if (!confirm('Reset all stats and leaderboard?')) return;
  localStorage.removeItem('ms_stats');
  localStorage.removeItem('ms_lb');
  renderStats({ played: 0, won: 0 });
  renderLeaderboard('easy');
});
function loadLB() {
  return JSON.parse(localStorage.getItem('ms_lb') || '{"easy":[],"medium":[],"hard":[]}');
}
function saveLB(lb) { localStorage.setItem('ms_lb', JSON.stringify(lb)); }
let activeLBTab = 'easy';
function updateLeaderboard(diff, time) {
  if (diff === 'custom') return; // no lb for custom
  const lb = loadLB();
  if (!lb[diff]) lb[diff] = [];
  lb[diff].push(time);
  lb[diff].sort((a, b) => a - b);
  lb[diff] = lb[diff].slice(0, 3);
  saveLB(lb);
  renderLeaderboard(activeLBTab);
}
function renderLeaderboard(diff) {
  const lb = loadLB();
  const entries = lb[diff] || [];
  lbList.innerHTML = '';
  if (entries.length === 0) {
    const li = document.createElement('li');
    li.className = 'lb-empty';
    li.textContent = 'No records yet. Play and win!';
    lbList.appendChild(li);
    return;
  }
  entries.forEach((t, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="lb-rank">#${i+1}</span><span class="lb-time">${t}s</span>`;
    lbList.appendChild(li);
  });
}
lbTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    lbTabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    activeLBTab = tab.dataset.lb;
    renderLeaderboard(activeLBTab);
  });
});
renderStats();
renderLeaderboard('easy');
initGame(false);