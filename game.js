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
const skinSelect = document.getElementById('skin-select');

let gridColor = '#22222e';
let edgeColor = 'transparent';

// ---- Skins (temas visuales de los bloques) ----

// Trazado de rectángulo redondeado (usa roundRect si existe)
function roundRectPath(context, x, y, w, h, r) {
  context.beginPath();
  if (typeof context.roundRect === 'function') { context.roundRect(x, y, w, h, r); return; }
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

const SKINS = {
  retro: {
    name: 'Retro',
    colors: COLORS,
    // Bloques cuadrados con colores planos (estilo clásico)
    drawCell(context, x, y, color, size, alpha) {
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
    },
  },
  neon: {
    name: 'Neón',
    colors: [null, '#00f0ff', '#fff200', '#d500f9', '#39ff14', '#ff1744', '#2979ff', '#ff9100', '#cfd8dc', '#ff073a'],
    // Contorno luminoso con resplandor y relleno translúcido
    drawCell(context, x, y, color, size, alpha) {
      const a = alpha ?? 1;
      const px = x * size + 3, py = y * size + 3, s = size - 6;
      context.globalAlpha = a * 0.3;
      context.fillStyle = color;
      context.fillRect(px, py, s, s);
      context.globalAlpha = a;
      context.shadowColor = color;
      context.shadowBlur = size * 0.45;
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px, py, s, s);
      // núcleo brillante
      context.shadowBlur = size * 0.25;
      context.fillRect(px + s * 0.35, py + s * 0.35, s * 0.3, s * 0.3);
      // resetear para no contaminar el resto del dibujo
      context.shadowBlur = 0;
      context.shadowColor = 'transparent';
      context.globalAlpha = 1;
    },
  },
  pastel: {
    name: 'Pastel',
    colors: [null, '#a8e6ef', '#fff1a8', '#d7b8e8', '#b8e6b8', '#f5b7b1', '#b8d8f8', '#ffd8a8', '#d5dde2', '#ff9e9e'],
    // Colores suaves con esquinas redondeadas y brillo
    drawCell(context, x, y, color, size, alpha) {
      const px = x * size + 2, py = y * size + 2, s = size - 4;
      context.globalAlpha = alpha ?? 1;
      context.fillStyle = color;
      roundRectPath(context, px, py, s, s, size * 0.25);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.4)';
      roundRectPath(context, px + s * 0.18, py + s * 0.12, s * 0.64, s * 0.2, s * 0.1);
      context.fill();
      if (alpha === undefined) {
        context.strokeStyle = edgeColor;
        context.lineWidth = 1;
        roundRectPath(context, px + 0.5, py + 0.5, s - 1, s - 1, size * 0.25);
        context.stroke();
      }
      context.globalAlpha = 1;
    },
  },
  pixel: {
    name: 'Pixel art',
    colors: [null, '#3cbcfc', '#f8d838', '#b858f8', '#58d854', '#f85858', '#6888fc', '#fca044', '#a8b4bc', '#ff3030'],
    // Textura de píxeles: luces arriba-izquierda, sombras abajo-derecha
    drawCell(context, x, y, color, size, alpha) {
      const ox = x * size, oy = y * size;
      const p = Math.max(3, Math.round(size / 6)); // tamaño del "píxel"
      const n = Math.ceil(size / p); // el último píxel se recorta al borde
      context.globalAlpha = alpha ?? 1;
      context.fillStyle = color;
      context.fillRect(ox, oy, size, size);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          let shade = null;
          if (i === 0 || j === 0) shade = 'rgba(255,255,255,0.45)';
          else if (i === n - 1 || j === n - 1) shade = 'rgba(0,0,0,0.4)';
          else if (i === 1 && j === 1) shade = 'rgba(255,255,255,0.6)';
          else if ((i * 3 + j * 5) % 7 === 0) shade = 'rgba(0,0,0,0.12)'; // textura determinista
          if (shade) {
            context.fillStyle = shade;
            context.fillRect(ox + i * p, oy + j * p, Math.min(p, size - i * p), Math.min(p, size - j * p));
          }
        }
      }
      context.globalAlpha = 1;
    },
  },
};

let activeSkin = SKINS.retro;

function applySkin(id) {
  if (!Object.prototype.hasOwnProperty.call(SKINS, id)) id = 'retro';
  activeSkin = SKINS[id];
  document.documentElement.dataset.skin = id;
  skinSelect.value = id;
  try { localStorage.setItem('skin', id); } catch (e) { /* ignore */ }
  // la skin puede cambiar fondo/rejilla vía CSS
  const style = getComputedStyle(document.documentElement);
  gridColor = style.getPropertyValue('--grid').trim();
  edgeColor = style.getPropertyValue('--block-edge').trim();
  // redibujar si el loop no está corriendo (pausa / game over)
  if (current && next && (paused || gameOver)) { draw(); drawNext(); }
}

function loadSkin() {
  let saved = null;
  try { saved = localStorage.getItem('skin'); } catch (e) { /* ignore */ }
  return Object.prototype.hasOwnProperty.call(SKINS, saved) ? saved : 'retro';
}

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
}

function loadTheme() {
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) { /* ignore */ }
  return saved === 'light' ? 'light' : 'dark';
}

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let bombArmed, explosion;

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
  clearLines();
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
  context.strokeStyle = activeSkin.colors[BOMB];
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
  // delega en la skin activa
  activeSkin.drawCell(context, x, y, activeSkin.colors[colorIndex], size, alpha);
}

// Dibuja el agujero redondo de la tuerca en la celda central (vacía) de la pieza
function drawNutHole(context, x, y, size, alpha) {
  context.globalAlpha = alpha ?? 1;
  context.strokeStyle = activeSkin.colors[NUT];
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
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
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

// selector de skin: opciones generadas desde SKINS
for (const [id, skin] of Object.entries(SKINS)) skinSelect.add(new Option(skin.name, id));
skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  skinSelect.blur(); // devuelve flechas/Space al juego
});
// con el select enfocado, las teclas no deben llegar al juego
skinSelect.addEventListener('keydown', e => e.stopPropagation());

applyTheme(loadTheme());
applySkin(loadSkin());

init();
