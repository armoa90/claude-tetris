'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
  '#b0bec5', // N - tuerca (gris acero)
  '#ff5252', // B - bomba (power-up, no sale en randomPiece)
];

const NUT = 8;
const BOMB = 9;
const EXPLOSION_MS = 300;

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // N - tuerca (hueco central)
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeToggle = document.getElementById('theme-toggle');
const startScreen = document.getElementById('start-screen');
const playBtn = document.getElementById('play-btn');
const startRecordsEl = document.getElementById('start-records-table');
const goRecords = document.getElementById('go-records');
const goRecordsEl = document.getElementById('go-records-table');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const clearRecordsBtns = document.querySelectorAll('.clear-records-btn');

let gridColor = '#22222e';
let edgeColor = 'transparent';

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const light = theme === 'light';
  themeToggle.setAttribute('aria-pressed', String(light));
  themeToggle.textContent = light ? '🌙 Oscuro' : '☀️ Claro';
  try { localStorage.setItem('theme', theme); } catch (e) { /* ignore */ }
  const style = getComputedStyle(document.documentElement);
  gridColor = style.getPropertyValue('--grid').trim();
  edgeColor = style.getPropertyValue('--block-edge').trim();
  // redibujar si el loop no está corriendo (pausa / game over)
  if (current && next && (paused || gameOver)) { draw(); drawNext(); }
  else if (!started) { ctx.clearRect(0, 0, canvas.width, canvas.height); drawGrid(); }
}

function loadTheme() {
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) { /* ignore */ }
  return saved === 'light' ? 'light' : 'dark';
}

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let bombArmed, explosion;
let combo, maxCombo;
let started = false;      // false mientras se muestra la pantalla de inicio
let highlightIndex = -1;  // fila recién insertada en la tabla de records

// ---- Records (localStorage) ----
const HS_KEY = 'highscores';
const STATS_KEY = 'records-stats';
const HS_MAX = 5;
const NAME_MAX = 12;

function loadHighscores() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(HS_KEY)); } catch (e) { return []; }
  if (!Array.isArray(data)) return [];
  return data
    .filter(e => e && typeof e === 'object' && Number.isFinite(e.score))
    .map(e => ({
      name: String(e.name ?? '').slice(0, NAME_MAX),
      score: e.score,
      lines: Number(e.lines) || 0,
      combo: Number(e.combo) || 0,
      level: Number(e.level) || 1,
      date: String(e.date ?? ''),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, HS_MAX);
}

function saveHighscores(list) {
  try { localStorage.setItem(HS_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
}

function loadStats() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(STATS_KEY)); } catch (e) { /* ignore */ }
  return {
    bestCombo: Number(data && data.bestCombo) || 0,
    maxLines: Number(data && data.maxLines) || 0,
  };
}

function saveStats(stats) {
  try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) { /* ignore */ }
}

// ¿La puntuación entra en el top 5?
function qualifies(value) {
  if (value <= 0) return false;
  const list = loadHighscores();
  return list.length < HS_MAX || value > list[list.length - 1].score;
}

// Inserta la entrada respetando el orden (en empate, la nueva va detrás) y devuelve su índice
function insertHighscore(entry) {
  const list = loadHighscores();
  let idx = list.findIndex(e => entry.score > e.score);
  if (idx === -1) idx = list.length;
  list.splice(idx, 0, entry);
  saveHighscores(list.slice(0, HS_MAX));
  return idx < HS_MAX ? idx : -1;
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return d.toLocaleDateString('es', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

// Construye la tabla con DOM (textContent, nunca innerHTML)
function renderRecords(container, highlight) {
  const list = loadHighscores();
  const stats = loadStats();
  container.replaceChildren();

  const table = document.createElement('table');
  const headRow = table.createTHead().insertRow();
  for (const h of ['#', 'NOMBRE', 'PUNTOS', 'LÍN.', 'COMBO', 'NIV.', 'FECHA']) {
    const th = document.createElement('th');
    th.textContent = h;
    headRow.appendChild(th);
  }
  const body = table.createTBody();
  if (!list.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 7;
    cell.className = 'hs-empty';
    cell.textContent = 'Sin records todavía';
  }
  list.forEach((e, i) => {
    const row = body.insertRow();
    if (i === highlight) row.className = 'hs-new';
    const values = [i + 1, e.name || 'Anónimo', e.score.toLocaleString(), e.lines, e.combo, e.level, formatDate(e.date)];
    values.forEach((v, j) => {
      const cell = row.insertCell();
      if (j === 1) cell.className = 'hs-name';
      cell.textContent = String(v);
    });
  });
  container.appendChild(table);

  const statsEl = document.createElement('p');
  statsEl.className = 'records-stats';
  const addStat = (label, value) => {
    statsEl.append(`${label}: `);
    const strong = document.createElement('strong');
    strong.textContent = String(value);
    statsEl.append(strong);
  };
  addStat('Mejor combo', stats.bestCombo);
  statsEl.append(' · ');
  addStat('Máx. líneas', stats.maxLines);
  container.appendChild(statsEl);
}

function renderAllRecords() {
  renderRecords(startRecordsEl, -1);
  renderRecords(goRecordsEl, highlightIndex);
}

// Al terminar la partida: actualiza stats históricos y prepara la tabla del game over
function showGameOverRecords() {
  const stats = loadStats();
  saveStats({
    bestCombo: Math.max(stats.bestCombo, maxCombo),
    maxLines: Math.max(stats.maxLines, lines),
  });
  highlightIndex = -1;
  goRecords.classList.remove('hidden');
  if (qualifies(score)) {
    nameForm.classList.remove('hidden');
    nameInput.value = '';
    nameInput.focus();
  } else {
    nameForm.classList.add('hidden');
  }
  renderRecords(goRecordsEl, highlightIndex);
}

function saveName() {
  if (!gameOver || nameForm.classList.contains('hidden')) return;
  const name = nameInput.value.trim().slice(0, NAME_MAX) || 'Anónimo';
  highlightIndex = insertHighscore({
    name, score, lines, combo: maxCombo, level, date: new Date().toISOString(),
  });
  nameForm.classList.add('hidden');
  nameInput.blur();
  renderAllRecords();
}

function clearRecords() {
  if (!confirm('¿Borrar todos los records? Esta acción no se puede deshacer.')) return;
  try {
    localStorage.removeItem(HS_KEY);
    localStorage.removeItem(STATS_KEY);
  } catch (e) { /* ignore */ }
  highlightIndex = -1;
  renderAllRecords();
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * (PIECES.length - 1)) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

// Power-up: bomba 1x1 que al aterrizar destruye un área de 3x3
function createBomb() {
  return { type: BOMB, shape: [[BOMB]], x: Math.floor(COLS / 2), y: 0 };
}

// ¿Hay algún bloque en la mitad superior del tablero?
function stackAboveMiddle() {
  return board.slice(0, ROWS / 2).some(row => row.some(v => v));
}

function explode(cx, cy) {
  let destroyed = 0;
  for (let r = cy - 1; r <= cy + 1; r++) {
    for (let c = cx - 1; c <= cx + 1; c++) {
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
      if (board[r][c]) {
        board[r][c] = 0;
        destroyed++;
      }
    }
  }
  score += destroyed * 10 * level;
  explosion = { x: cx, y: cy, t: performance.now() };
  updateHUD();
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
  return cleared;
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  if (current.type === BOMB) {
    explode(current.x, current.y);
  } else {
    merge();
  }
  // combo: piezas consecutivas que limpian líneas (la bomba normalmente lo corta)
  if (clearLines() > 0) {
    combo++;
    maxCombo = Math.max(maxCombo, combo);
  } else {
    combo = 0;
  }
  spawn();
}

function spawn() {
  current = next;
  const high = stackAboveMiddle();
  if (!high) bombArmed = true; // se rearma al bajar de la mitad
  if (high && bombArmed && current.type !== BOMB) {
    next = createBomb();
    bombArmed = false;
  } else {
    next = randomPiece();
  }
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

// Dibuja la bomba: esfera oscura con borde rojo, brillo, mecha y chispa
function drawBomb(context, x, y, size, alpha) {
  const cx = (x + 0.5) * size;
  const cy = (y + 0.55) * size;
  const rad = size * 0.32;
  context.globalAlpha = alpha ?? 1;
  // cuerpo
  context.fillStyle = '#212121';
  context.beginPath();
  context.arc(cx, cy, rad, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = COLORS[BOMB];
  context.lineWidth = Math.max(1.5, size * 0.07);
  context.stroke();
  // brillo
  context.fillStyle = 'rgba(255,255,255,0.35)';
  context.beginPath();
  context.arc(cx - rad * 0.35, cy - rad * 0.35, rad * 0.25, 0, Math.PI * 2);
  context.fill();
  // mecha
  context.strokeStyle = '#8d6e63';
  context.lineWidth = Math.max(1.5, size * 0.06);
  context.beginPath();
  context.moveTo(cx + rad * 0.5, cy - rad * 0.8);
  context.quadraticCurveTo(cx + rad * 0.9, cy - rad * 1.3, cx + rad * 1.1, cy - rad * 1.2);
  context.stroke();
  // chispa
  context.fillStyle = '#ffd54f';
  context.beginPath();
  context.arc(cx + rad * 1.1, cy - rad * 1.2, size * 0.07, 0, Math.PI * 2);
  context.fill();
  context.globalAlpha = 1;
}

// Recuadro rojo translúcido con el área 3x3 que destruirá la bomba
function drawBlastArea(x, y) {
  ctx.fillStyle = 'rgba(255,82,82,0.15)';
  ctx.fillRect((x - 1) * BLOCK, (y - 1) * BLOCK, BLOCK * 3, BLOCK * 3);
  ctx.strokeStyle = 'rgba(255,82,82,0.6)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect((x - 1) * BLOCK + 0.5, (y - 1) * BLOCK + 0.5, BLOCK * 3 - 1, BLOCK * 3 - 1);
  ctx.setLineDash([]);
}

// Destello naranja que se desvanece tras la explosión
function drawExplosion() {
  if (!explosion) return;
  const elapsed = performance.now() - explosion.t;
  if (elapsed >= EXPLOSION_MS) { explosion = null; return; }
  ctx.globalAlpha = 1 - elapsed / EXPLOSION_MS;
  ctx.fillStyle = '#ff9800';
  ctx.fillRect((explosion.x - 1) * BLOCK, (explosion.y - 1) * BLOCK, BLOCK * 3, BLOCK * 3);
  ctx.globalAlpha = 1;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  if (colorIndex === BOMB) { drawBomb(context, x, y, size, alpha); return; }
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  if (alpha === undefined) {
    context.strokeStyle = edgeColor;
    context.lineWidth = 1;
    context.strokeRect(x * size + 1.5, y * size + 1.5, size - 3, size - 3);
  }
  context.globalAlpha = 1;
}

// Dibuja el agujero redondo de la tuerca en la celda central (vacía) de la pieza
function drawNutHole(context, x, y, size, alpha) {
  context.globalAlpha = alpha ?? 1;
  context.strokeStyle = COLORS[NUT];
  context.lineWidth = Math.max(2, size * 0.12);
  context.beginPath();
  context.arc((x + 1.5) * size, (y + 1.5) * size, size * 0.38, 0, Math.PI * 2);
  context.stroke();
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  drawExplosion();

  // ghost
  const gy = ghostY();
  if (current.type === BOMB) drawBlastArea(current.x, gy);
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);
  if (current.type === NUT) drawNutHole(ctx, current.x, gy, BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
  if (current.type === NUT) drawNutHole(ctx, current.x, current.y, BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
  if (next.type === NUT) drawNutHole(nextCtx, offX, offY, NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  draw();
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
  showGameOverRecords();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  if (gameOver || paused) return;
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (gameOver) return; // endGame() pudo ocurrir dentro de lockPiece()
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  bombArmed = true;
  explosion = null;
  combo = 0;
  maxCombo = 0;
  highlightIndex = -1;
  goRecords.classList.add('hidden');
  nameForm.classList.add('hidden');
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  // escribiendo el nombre: no disparar controles del juego
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (!started) return; // pantalla de inicio: no hay partida en curso
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

themeToggle.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  themeToggle.blur(); // evita que Space/Enter reactiven el botón
});

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  saveName();
});

clearRecordsBtns.forEach(btn => btn.addEventListener('click', () => {
  clearRecords();
  btn.blur();
}));

playBtn.addEventListener('click', () => {
  started = true;
  startScreen.classList.add('hidden');
  playBtn.blur();
  init();
});

applyTheme(loadTheme());

// Pantalla de inicio: tablero vacío debajo; el juego arranca al pulsar "Jugar"
ctx.clearRect(0, 0, canvas.width, canvas.height);
drawGrid();
renderAllRecords();
