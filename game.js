const COLS = 10;
const ROWS = 20;
const CELL = 30;
const PREVIEW_CELL = 24;

const COLORS = {
  I: "#00d1ff",
  O: "#ffd84d",
  T: "#b07cff",
  S: "#57d887",
  Z: "#ff6b6b",
  J: "#5ca0ff",
  L: "#ffab5e",
  GHOST: "rgba(255,255,255,0.2)",
};

const SHAPES = {
  I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
  O: [[1,1],[1,1]],
  T: [[0,1,0],[1,1,1],[0,0,0]],
  S: [[0,1,1],[1,1,0],[0,0,0]],
  Z: [[1,1,0],[0,1,1],[0,0,0]],
  J: [[1,0,0],[1,1,1],[0,0,0]],
  L: [[0,0,1],[1,1,1],[0,0,0]],
};

const KICKS = {
  normal: {
    "0>1": [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
    "1>0": [[0,0],[1,0],[1,-1],[0,2],[1,2]],
    "1>2": [[0,0],[1,0],[1,-1],[0,2],[1,2]],
    "2>1": [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
    "2>3": [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
    "3>2": [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
    "3>0": [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
    "0>3": [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
  },
  I: {
    "0>1": [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
    "1>0": [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
    "1>2": [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
    "2>1": [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
    "2>3": [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
    "3>2": [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
    "3>0": [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
    "0>3": [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
  },
};

const boardCanvas = document.getElementById("board");
const holdCanvas = document.getElementById("hold");
const nextCanvas = document.getElementById("next");
const boardCtx = boardCanvas.getContext("2d");
const holdCtx = holdCanvas.getContext("2d");
const nextCtx = nextCanvas.getContext("2d");

const scoreEl = document.getElementById("score");
const levelEl = document.getElementById("level");
const linesEl = document.getElementById("lines");
const goalEl = document.getElementById("goal");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlaySub = document.getElementById("overlay-sub");

const startLevelInput = document.getElementById("start-level");
const ghostToggleInput = document.getElementById("ghost-toggle");
document.getElementById("new-game").addEventListener("click", () => startGame(true));

const state = {
  board: [],
  bag: [],
  queue: [],
  current: null,
  hold: null,
  holdLocked: false,
  score: 0,
  lines: 0,
  level: 1,
  startLevel: 1,
  dropTimer: 0,
  dropInterval: 1000,
  paused: false,
  over: false,
  showGhost: true,
  lastTime: 0,
};

function emptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function clone(matrix) {
  return matrix.map((row) => [...row]);
}

function rotate(matrix, dir) {
  const N = matrix.length;
  const out = Array.from({ length: N }, () => Array(N).fill(0));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      out[y][x] = dir > 0 ? matrix[N - 1 - x][y] : matrix[x][N - 1 - y];
    }
  }
  return out;
}

function refillBag() {
  const pieces = ["I", "O", "T", "S", "Z", "J", "L"];
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  state.bag.push(...pieces);
}

function ensureQueue() {
  while (state.queue.length < 5) {
    if (state.bag.length === 0) refillBag();
    state.queue.push(state.bag.shift());
  }
}

function makePiece(type) {
  const matrix = clone(SHAPES[type]);
  const x = Math.floor((COLS - matrix[0].length) / 2);
  return { type, matrix, x, y: -1, rot: 0 };
}

function collide(piece, dx = 0, dy = 0, matrix = piece.matrix) {
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (!matrix[y][x]) continue;
      const nx = piece.x + x + dx;
      const ny = piece.y + y + dy;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && state.board[ny][nx]) return true;
    }
  }
  return false;
}

function lockPiece() {
  const p = state.current;
  p.matrix.forEach((row, y) => row.forEach((v, x) => {
    if (!v) return;
    const by = p.y + y;
    if (by < 0) {
      gameOver();
      return;
    }
    state.board[by][p.x + x] = p.type;
  }));
  clearLines();
  spawn();
  state.holdLocked = false;
}

function clearLines() {
  let count = 0;
  outer:
  for (let y = ROWS - 1; y >= 0; y--) {
    for (let x = 0; x < COLS; x++) {
      if (!state.board[y][x]) continue outer;
    }
    state.board.splice(y, 1);
    state.board.unshift(Array(COLS).fill(null));
    count++;
    y++;
  }
  if (!count) return;

  const scoreBy = [0, 100, 300, 500, 800];
  state.score += scoreBy[count] * state.level;
  state.lines += count;

  const newLevel = state.startLevel + Math.floor(state.lines / 10);
  if (newLevel > state.level) state.level = Math.min(newLevel, 20);
  state.dropInterval = Math.max(80, 1000 - (state.level - 1) * 45);
}

function spawn() {
  ensureQueue();
  state.current = makePiece(state.queue.shift());
  ensureQueue();
  if (collide(state.current)) gameOver();
}

function hardDrop() {
  let dist = 0;
  while (!collide(state.current, 0, 1)) {
    state.current.y++;
    dist++;
  }
  state.score += dist * 2;
  lockPiece();
}

function holdPiece() {
  if (state.holdLocked || state.over || state.paused) return;
  if (!state.hold) {
    state.hold = state.current.type;
    spawn();
  } else {
    const temp = state.hold;
    state.hold = state.current.type;
    state.current = makePiece(temp);
  }
  state.holdLocked = true;
}

function tryRotate(dir) {
  if (state.current.type === "O") return;
  const from = state.current.rot;
  const to = (from + (dir > 0 ? 1 : 3)) % 4;
  const rotated = rotate(state.current.matrix, dir);
  const key = `${from}>${to}`;
  const table = state.current.type === "I" ? KICKS.I[key] : KICKS.normal[key];

  for (const [kx, ky] of table) {
    if (!collide(state.current, kx, -ky, rotated)) {
      state.current.x += kx;
      state.current.y -= ky;
      state.current.matrix = rotated;
      state.current.rot = to;
      return;
    }
  }
}

function getGhostY() {
  let y = state.current.y;
  while (!collide(state.current, 0, y - state.current.y + 1)) y++;
  return y;
}

function move(dx, dy) {
  if (!collide(state.current, dx, dy)) {
    state.current.x += dx;
    state.current.y += dy;
    return true;
  }
  if (dy === 1) lockPiece();
  return false;
}

function gameOver() {
  state.over = true;
  state.paused = false;
  overlay.classList.remove("hidden");
  overlayTitle.textContent = "游戏结束";
  overlaySub.textContent = "按 R 重新开始";
}

function togglePause() {
  if (state.over) return;
  state.paused = !state.paused;
  overlay.classList.toggle("hidden", !state.paused);
  overlayTitle.textContent = "暂停";
  overlaySub.textContent = "按 P 继续";
}

function drawCell(ctx, x, y, color, size = CELL) {
  ctx.fillStyle = color;
  ctx.fillRect(x * size, y * size, size, size);
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.strokeRect(x * size + 0.5, y * size + 0.5, size - 1, size - 1);
}

function drawBoard() {
  boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
  state.board.forEach((row, y) => row.forEach((t, x) => {
    if (t) drawCell(boardCtx, x, y, COLORS[t]);
  }));

  if (state.current && state.showGhost && !state.over) {
    const gy = getGhostY();
    state.current.matrix.forEach((row, y) => row.forEach((v, x) => {
      if (!v) return;
      const by = gy + y;
      if (by >= 0) drawCell(boardCtx, state.current.x + x, by, COLORS.GHOST);
    }));
  }

  if (state.current) {
    state.current.matrix.forEach((row, y) => row.forEach((v, x) => {
      if (!v) return;
      const by = state.current.y + y;
      if (by >= 0) drawCell(boardCtx, state.current.x + x, by, COLORS[state.current.type]);
    }));
  }
}

function drawMini(ctx, type, oy = 0) {
  if (!type) return;
  const matrix = SHAPES[type];
  const w = matrix[0].length;
  const h = matrix.length;
  const ox = Math.floor((5 - w) / 2);
  const top = oy + Math.floor((5 - h) / 2);
  matrix.forEach((row, y) => row.forEach((v, x) => {
    if (v) drawCell(ctx, ox + x, top + y, COLORS[type], PREVIEW_CELL);
  }));
}

function drawSide() {
  holdCtx.clearRect(0, 0, holdCanvas.width, holdCanvas.height);
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  drawMini(holdCtx, state.hold);
  state.queue.slice(0, 3).forEach((type, i) => drawMini(nextCtx, type, i * 5));
}

function updateUI() {
  scoreEl.textContent = state.score;
  levelEl.textContent = state.level;
  linesEl.textContent = state.lines;
  goalEl.textContent = (Math.floor(state.lines / 10) + 1) * 10;
}

function loop(ts = 0) {
  const dt = ts - state.lastTime;
  state.lastTime = ts;

  if (!state.paused && !state.over) {
    state.dropTimer += dt;
    if (state.dropTimer >= state.dropInterval) {
      state.dropTimer = 0;
      move(0, 1);
    }
  }

  drawBoard();
  drawSide();
  updateUI();
  requestAnimationFrame(loop);
}

function startGame(applySettings = false) {
  if (applySettings) {
    state.startLevel = Math.max(1, Math.min(20, Number(startLevelInput.value) || 1));
    state.showGhost = ghostToggleInput.checked;
  }

  state.board = emptyBoard();
  state.bag = [];
  state.queue = [];
  state.hold = null;
  state.holdLocked = false;
  state.score = 0;
  state.lines = 0;
  state.level = state.startLevel;
  state.dropInterval = Math.max(80, 1000 - (state.level - 1) * 45);
  state.dropTimer = 0;
  state.paused = false;
  state.over = false;
  overlay.classList.add("hidden");
  ensureQueue();
  spawn();
}

window.addEventListener("keydown", (e) => {
  if (["ArrowLeft","ArrowRight","ArrowDown","ArrowUp"," "].includes(e.key)) e.preventDefault();
  if (e.key.toLowerCase() === "p") return togglePause();
  if (e.key.toLowerCase() === "r") return startGame(false);

  if (state.paused || state.over) return;

  switch (e.key) {
    case "ArrowLeft": move(-1, 0); break;
    case "ArrowRight": move(1, 0); break;
    case "ArrowDown": if (move(0, 1)) state.score += 1; break;
    case "ArrowUp": tryRotate(1); break;
    case "z":
    case "Z": tryRotate(-1); break;
    case "c":
    case "C": holdPiece(); break;
    case " ": hardDrop(); break;
    default: break;
  }
});

startGame(true);
requestAnimationFrame(loop);
