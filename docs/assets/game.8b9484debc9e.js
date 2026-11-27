const assets = {"images":{"background":"./assets/background.2ef38989d50e.webp","close":"./assets/close.1378402bc0bd.webp","tick":"./assets/tick.da8141a6c20a.webp","pablo":"./assets/pablo.55595b300bd9.webp"},"pairs":[{"left":"./assets/1-left.d808a68394de.webp","right":"./assets/1-right.cf6cd2294534.webp"},{"left":"./assets/2-left.f7588904308b.webp","right":"./assets/2-right.dfe7a6af0030.webp"},{"left":"./assets/3-left.16aa717ef51f.webp","right":"./assets/3-right.1177f9be04d5.webp"},{"left":"./assets/4-left.d6c04d9a8338.webp","right":"./assets/4-right.4970f26fb3f3.webp"},{"left":"./assets/5-left.47fa57f45e8f.webp","right":"./assets/5-right.2f9c4ddbca34.webp"},{"left":"./assets/6-left.99580d1582cd.webp","right":"./assets/6-right.037c05b928bc.webp"},{"left":"./assets/7-left.5cc84c268b0a.webp","right":"./assets/7-right.60cfc9bf4674.webp"},{"left":"./assets/8-left.3289d1e28376.webp","right":"./assets/8-right.5a9e938a78a9.webp"}],"geometry":{"width":1800,"height":750,"rightX":800,"artWidth":1440,"artHeight":600,"artRightX":640,"blanketCrop":{"y":144,"width":784,"height":448}}};
'use strict';

const $ = (id) => document.getElementById(id);
const { width, height, rightX, artWidth, artHeight, artRightX, blanketCrop } = assets.geometry;
const board = $('board');
const stage = $('stage');
const inspect = $('inspect');
const victory = $('victory');
const check = $('check');
const input = $('answer');
const phrase = $('phrase');
const logScale = .304;
const phraseLogScale = .27;
const trayScale = .31;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const canHover = matchMedia('(hover: hover)');
const vocabulary = [
  ['Rent a cottage', 'to pay money to stay in a house'],
  ['Be wrapped in a peaceful silence', 'to be surrounded by complete quietness, with almost no noise around'],
  ['Come straight out of a postcard', 'to look so picturesque that it seems like a picture'],
  ['Crunch of snow', 'a short, crisp sound that snow makes when you walk on it'],
  ['Be adorned with a festive wreath', 'to be decorated with a circle of flowers, leaves or branches for a holiday'],
  ['Gather around the fireplace', 'to sit near the fireplace to keep warm and have a nice time together'],
  ['Without a second thought', 'immediately, without stopping to think or hesitate'],
  ['Deck the halls', 'to decorate a place for Christmas'],
];
const letters = ['TH', 'EM', 'YS', 'TE', 'RY', 'GO', 'ES', 'ON'];
const numbers = vocabulary.map((_, index) => index);
const slots = numbers.map((index) => ({
  x: 62 + 572 * Math.floor(index / 4),
  y: 103 + 233 * (index % 4),
  piece: null,
  locked: false,
}));
const pieces = [];
let selected = null;
let hoveredLog = null;
let busy = false;
let won = false;
let fireworksPlayed = false;
let greetingReady;
let answerTimer;
let audio;
let volume;
let availableAt = 0;
let stageScale = 1;

const sounds = {
  open: [[587, .09]],
  select: [[659, .075]],
  place: [[523, .085], [698, .11]],
  check: [[494, .085]],
  correct: [[659, .10], [880, .13]],
  wrong: [[392, .13], [330, .19]],
  victory: [[523, .12], [659, .12], [784, .15], [1047, .30]],
  phrase: [[698, .12], [880, .12], [1175, .26]],
};

function play(name) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    if (!audio) {
      audio = new Audio();
      volume = audio.createGain();
      volume.gain.value = .35;
      volume.connect(audio.destination);
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
    let start = Math.max(audio.currentTime + .015, availableAt);
    for (const [pitch, length] of sounds[name]) {
      const tone = audio.createOscillator();
      const envelope = audio.createGain();
      tone.type = 'sine';
      tone.frequency.value = pitch;
      envelope.gain.setValueAtTime(.001, start);
      envelope.gain.exponentialRampToValueAtTime(.24, start + .018);
      envelope.gain.exponentialRampToValueAtTime(.001, start + length);
      tone.connect(envelope).connect(volume);
      tone.start(start);
      tone.stop(start + length + .005);
      start += length + .018;
    }
    availableAt = start;
  } catch {
    // Matching remains available if the embedding browser blocks audio.
  }
}

function resize() {
  const viewport = document.documentElement;
  stageScale = Math.min(viewport.clientWidth / 1920, viewport.clientHeight / 1080);
  stage.style.setProperty('--scale', stageScale);
  if (!board.hidden) slots.forEach(present);
}
addEventListener('resize', resize);
resize();

function enlargeLog(log = null) {
  if (hoveredLog === log) return;
  hoveredLog?.classList.remove('enlarged');
  hoveredLog = log;
  hoveredLog?.classList.add('enlarged');
}

board.addEventListener('pointermove', (event) => {
  if (!canHover.matches || event.pointerType === 'touch' || won) return;
  // Use the original artwork bounds, regardless of the transform or blanket hit target.
  const bounds = stage.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / stageScale;
  const y = (event.clientY - bounds.top) / stageScale;
  const slot = slots.find((slot) => {
    const logWidth = slot.piece ? width : slot.leftPixels?.width * width / artWidth;
    return x >= slot.x && x < slot.x + logWidth * logScale
      && y >= slot.y && y < slot.y + height * logScale;
  });
  enlargeLog(slot?.canvas);
});
board.addEventListener('pointerleave', () => enlargeLog());

function image(src, alt = '', priority = 'auto') {
  const element = new Image();
  element.alt = alt;
  element.draggable = false;
  element.fetchPriority = priority;
  element.src = src;
  return element;
}

async function compositingImage(element) {
  if (!window.createImageBitmap) return element;
  try {
    // Make alpha rounding consistent when the canvas combines the two halves.
    return await createImageBitmap(element, { premultiplyAlpha: 'none' });
  } catch {
    return element;
  }
}

function shuffledPositions() {
  const order = [...numbers];
  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  return order;
}

function at(x, y, scale) {
  return `translate(${x}px, ${y}px) scale(${scale})`;
}

function locationOf(piece) {
  const slot = piece.slot;
  return slot
    ? at(slot.x + rightX * logScale, slot.y, logScale)
    : at(1218 + 326 * Math.floor(piece.home / 4), 33 + 233 * (piece.home % 4), trayScale);
}

function draw(slot) {
  // Composite at native resolution before scaling, avoiding a filtered hairline
  // between two independently resampled, complementary alpha edges.
  slot.context.clearRect(0, 0, artWidth, artHeight);
  slot.context.drawImage(slot.leftPixels, 0, 0);
  if (slot.piece) slot.context.drawImage(slot.piece.pixels, artRightX, blanketCrop.y);
  present(slot);
}

function present(slot) {
  const { canvas, composite } = slot;
  const layoutScale = phrase.hidden ? logScale : phraseLogScale;
  const scale = Math.min(1, layoutScale * stageScale * devicePixelRatio);
  const displayWidth = Math.max(1, Math.round(width * scale));
  const displayHeight = Math.max(1, Math.round(height * scale));
  if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
    canvas.width = displayWidth;
    canvas.height = displayHeight;
  }
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, displayWidth, displayHeight);
  context.imageSmoothingQuality = 'high';
  context.drawImage(composite, 0, 0, displayWidth, displayHeight);
}

function updateControls() {
  check.disabled = busy || won || slots.some((slot) => !slot.piece);
  for (const piece of pieces) piece.button.disabled = busy || !piece.pixels || Boolean(piece.slot?.locked);
  for (const slot of slots) slot.destination.disabled = !slot.leftPixels || slot.locked;
}

function announce(message) {
  $('status').textContent = message;
}

function openDialog(dialog) {
  enlargeLog();
  board.inert = true;
  dialog.show();
  (dialog.querySelector('.close') ?? dialog).focus();
}

function closeDialog(dialog) {
  dialog.close();
  board.inert = false;
}

function openDefinition(piece) {
  if (busy || won || piece.slot?.locked) return;
  play('open');
  selected = piece;
  const preview = piece.image.cloneNode();
  preview.alt += `. Letters: ${letters[piece.id]}.`;
  $('definition').replaceChildren(preview);
  $('return').hidden = !piece.slot;
  openDialog(inspect);
}

function closeDefinition(restoreFocus = true) {
  const piece = selected;
  closeDialog(inspect);
  selected = null;
  if (restoreFocus) piece.button.focus();
}

function transfer(piece, slot) {
  if (piece.slot) {
    const previous = piece.slot;
    previous.piece = null;
    draw(previous);
  }
  piece.slot = slot;
  if (slot) slot.piece = piece;
}

async function animatePiece(piece) {
  const button = piece.button;
  const from = button.style.transform;
  const to = locationOf(piece);
  button.classList.remove('joined');
  button.style.transform = to;
  if (from !== to && !reducedMotion.matches) {
    button.style.zIndex = '1';
    const motion = button.animate([{ transform: from }, { transform: to }], {
      duration: 360, easing: 'cubic-bezier(.22,.75,.25,1)',
    });
    await motion.finished;
    button.style.zIndex = '';
  }
  if (piece.slot) {
    draw(piece.slot);
    button.classList.add('joined');
  }
}

async function assign(slot) {
  const piece = selected;
  if (!piece || busy || (slot && (!slot.leftPixels || slot.locked))) return;
  play('select');
  closeDefinition(false);
  if (piece.slot === slot) {
    piece.button.focus();
    return;
  }
  busy = true;
  updateControls();
  const displaced = slot?.piece;
  if (displaced) transfer(displaced, null);
  transfer(piece, slot);
  const movements = [animatePiece(piece)];
  if (displaced) movements.push(animatePiece(displaced));
  play('place');
  await Promise.all(movements);
  busy = false;
  updateControls();
  (check.disabled ? piece.button : check).focus();
  announce(slot ? `Assigned to log ${slots.indexOf(slot) + 1}.` : 'Returned to tray.');
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function checkMatches() {
  if (check.disabled) return;
  busy = true;
  updateControls();
  play('check');
  const wrong = [];
  slots.forEach((slot, index) => {
    if (slot.locked) return;
    if (slot.piece.id === index) {
      slot.locked = true;
      slot.canvas.classList.add('correct');
      setTimeout(() => {
        slot.canvas.classList.replace('correct', 'correct-fading');
      }, 2000);
      slot.canvas.setAttribute('aria-label',
        `Log ${index + 1}: ${vocabulary[index].join(' — ')}. Letters: ${letters[index]}.`);
    } else {
      wrong.push(slot);
      slot.canvas.classList.add('wrong');
    }
  });
  if (!wrong.length) {
    won = true;
    check.hidden = true;
    if (!(await greetingReady)) {
      board.hidden = true;
      $('load-error').hidden = false;
      return;
    }
    play('correct');
    play('victory');
    openDialog(victory);
    setTimeout(() => {
      closeDialog(victory);
      $('blankets').hidden = true;
      phrase.hidden = false;
      for (const slot of slots) {
        slot.canvas.style.width = `${width * phraseLogScale}px`;
        slot.canvas.style.height = `${height * phraseLogScale}px`;
        present(slot);
      }
      $('phrase-check').focus();
    }, 3000);
    celebrate();
    return;
  }
  play('wrong');
  announce(`${wrong.length} ${wrong.length === 1 ? 'blanket is' : 'blankets are'} returning to the tray.`);
  await wait(1500);
  const returning = wrong.map((slot) => {
    const piece = slot.piece;
    slot.canvas.classList.remove('wrong');
    transfer(piece, null);
    return piece;
  });
  await Promise.all(returning.map(animatePiece));
  busy = false;
  updateControls();
  returning[0].button.focus();
}

function celebrate() {
  if (reducedMotion.matches) return;
  const canvas = $('confetti');
  const ctx = canvas.getContext('2d');
  const colors = ['#f2c353', '#d52e36', '#569952'];
  const particles = Array.from({ length: 155 }, (_, i) => ({
    side: i % 2 ? 1 : -1,
    y: 220 + Math.random() * 255,
    dx: 90 + Math.random() * 310,
    dy: -560 + Math.random() * 440,
    angle: Math.random() * Math.PI,
    spin: -7 + Math.random() * 14,
    size: 6 + Math.random() * 11,
    color: colors[i % colors.length],
  }));
  const start = performance.now();
  function frame(now) {
    const time = (now - start) / 1000;
    ctx.clearRect(0, 0, 1920, 1080);
    if (!victory.open || time >= 3.8) return;
    ctx.globalAlpha = Math.min(1, (3.8 - time) * 2);
    for (const bit of particles) {
      const x = 960 + bit.side * (270 + bit.dx * time);
      const y = bit.y + bit.dy * time + 230 * time * time;
      // Keep the entire message area clear even during the initial burst.
      if (x > 548 && x < 1372 && y > 507 && y < 668) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(bit.angle + bit.spin * time);
      ctx.fillStyle = bit.color;
      ctx.fillRect(-bit.size / 2, -bit.size / 3, bit.size, bit.size * .67);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

$('inspect-close').addEventListener('click', () => closeDefinition());
$('return').addEventListener('click', () => assign(null));
check.addEventListener('click', checkMatches);

victory.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' || event.key === 'Tab') event.preventDefault();
});
inspect.setAttribute('aria-modal', 'true');
inspect.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeDefinition();
  }
  if (event.key !== 'Tab') return;
  const controls = [...inspect.querySelectorAll('button:not(:disabled):not([hidden])')];
  const first = controls[0];
  const last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

function fireworkSound(burst) {
  if (audio?.state !== 'running') return;
  const duration = burst ? .44 : .27;
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * duration), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  let softenedNoise = 0;
  let phase = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / samples.length;
    softenedNoise += (Math.random() * 2 - 1 - softenedNoise) * (burst ? .09 : .22);
    phase += 2 * Math.PI * (burst ? 95 - 48 * t : 280 + 840 * t) / audio.sampleRate;
    const envelope = Math.min(1, t * (burst ? 70 : 9)) * (1 - t) ** (burst ? 3 : 1.6);
    samples[i] = envelope * (burst
      ? Math.sin(phase) * .13 + softenedNoise * .28
      : Math.sin(phase) * .033 + softenedNoise * .19);
  }
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.connect(volume);
  source.start();
}

function launchFireworks() {
  if (reducedMotion.matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'fireworks';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = Math.min(1920, Math.max(384, Math.round(1920 * stageScale * devicePixelRatio)));
  canvas.height = Math.round(canvas.width * 9 / 16);
  stage.append(canvas);

  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / 1920, canvas.height / 1080);
  ctx.lineCap = 'round';
  const shells = [
    // Launch time, takeoff x, burst x/y, ascent time, color.
    [.24, 250, 350, 370, .66, '#ffd475'],
    [.52, 1630, 1500, 317, .84, '#ff655b'],
    [.88, 930, 1010, 240, .82, '#c5e7ff'],
    [1.42, 160, 245, 630, .63, '#85f49e'],
    [1.70, 1740, 1630, 585, .67, '#ffbc64'],
    [2.06, 610, 710, 343, .78, '#ed9dff'],
    [2.32, 1405, 1270, 407, .81, '#85f49e'],
    [2.66, 980, 960, 580, .73, '#ffe9a0'],
  ].map(([launch, origin, x, y, ascent, color]) => ({
    launch, origin, x, y, ascent, color, launched: false, burst: false,
    sparks: Array.from({ length: 72 }, (_, i) => {
      const angle = (i + Math.random()) * Math.PI * 2 / 72;
      const speed = i % 3 === 0 ? 80 + Math.random() * 100 : 205 + Math.random() * 150;
      return {
        dx: Math.cos(angle) * speed,
        dy: Math.sin(angle) * speed,
        life: .68 + Math.random() * .75,
        phase: Math.random() * Math.PI * 2,
        white: i % 5 === 0,
      };
    }),
  }));
  const started = performance.now();

  function streak(x, y, tailX, tailY, color, alpha, size) {
    ctx.globalAlpha = alpha * .33;
    ctx.lineWidth = size * 3.2;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = size;
    ctx.stroke();
    ctx.fillStyle = '#fff4db';
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
  }

  function frame(now) {
    const time = (now - started) / 1000;
    if (time >= 4.85) {
      canvas.remove();
      return;
    }
    ctx.clearRect(0, 0, 1920, 1080);
    ctx.globalCompositeOperation = 'lighter';
    for (const shell of shells) {
      const age = time - shell.launch;
      if (age < 0) continue;
      if (!shell.launched) {
        shell.launched = true;
        if (age < .1) fireworkSound(false);
      }
      const burstAge = age - shell.ascent;
      if (burstAge < 0) {
        const t = age / shell.ascent;
        const x = shell.origin + (shell.x - shell.origin) * t;
        const y = 1080 + (shell.y - 1080) * t * (1.35 - .35 * t);
        streak(x, y, x - (shell.x - shell.origin) * .10, Math.min(1080, y + 96),
          shell.color, .88, 3.2);
        continue;
      }
      if (!shell.burst) {
        shell.burst = true;
        if (burstAge < .1) fireworkSound(true);
      }
      if (burstAge < .14) {
        ctx.globalAlpha = (.14 - burstAge) * 3;
        ctx.fillStyle = shell.color;
        ctx.beginPath();
        ctx.arc(shell.x, shell.y, 7 + burstAge * 65, 0, Math.PI * 2);
        ctx.fill();
      }
      const travel = (1 - Math.exp(-2.1 * burstAge)) / 2.1;
      const gravity = 82 * burstAge ** 2;
      for (const spark of shell.sparks) {
        if (burstAge >= spark.life) continue;
        const flicker = .69 + .31 * Math.cos(burstAge * 28 + spark.phase);
        const alpha = (1 - burstAge / spark.life) ** 1.25 * flicker;
        const trail = Math.min(travel, .11 * Math.exp(-burstAge));
        const x = shell.x + spark.dx * travel;
        const y = shell.y + spark.dy * travel + gravity;
        streak(x, y, x - spark.dx * trail, y - spark.dy * trail - 13 * burstAge,
          spark.white ? '#e8f3ff' : shell.color, alpha, 2.5);
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function clearAnswerFeedback() {
  clearTimeout(answerTimer);
  input.removeAttribute('aria-invalid');
  input.classList.remove('accepted');
}
input.addEventListener('input', clearAnswerFeedback);
phrase.addEventListener('submit', (event) => {
  event.preventDefault();
  clearAnswerFeedback();
  if (input.value.trim().replace(/ +/g, ' ').toLowerCase() === 'the mystery goes on') {
    play('phrase');
    input.classList.add('accepted');
    announce('Correct secret phrase.');
    if (!fireworksPlayed) {
      fireworksPlayed = true;
      launchFireworks();
    }
  } else {
    play('wrong');
    input.setAttribute('aria-invalid', 'true');
    announce('Incorrect secret phrase.');
    input.focus();
    answerTimer = setTimeout(clearAnswerFeedback, 1500);
  }
});

async function init() {
  const home = shuffledPositions();
  const startup = [];
  for (const [control, name] of [
    [check, 'tick'], [$('phrase-check'), 'tick'],
    [$('inspect-close'), 'close'],
  ]) {
    control.append(image(assets.images[name]));
  }

  numbers.forEach((id) => {
    const slot = slots[id];
    const [expression, definition] = vocabulary[id];
    slot.left = image(assets.pairs[id].left, '', id === 0 || id === 4 ? 'high' : 'auto');
    const canvas = document.createElement('canvas');
    canvas.className = 'log';
    canvas.style.cssText = `left:${slot.x}px;top:${slot.y}px;width:${width * logScale}px;height:${height * logScale}px`;
    const hoverOrigin = ['top', 'center', 'center', 'bottom'][id % 4];
    canvas.style.setProperty('--hover-origin', hoverOrigin);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `Log ${id + 1}: ${expression}`);
    $('logs').append(canvas);
    slot.canvas = canvas;
    const composite = document.createElement('canvas');
    composite.width = artWidth;
    composite.height = artHeight;
    slot.composite = composite;
    slot.context = composite.getContext('2d');

    const destination = document.createElement('button');
    destination.type = 'button';
    destination.textContent = id + 1;
    destination.addEventListener('click', () => assign(slot));
    $('destinations').append(destination);
    slot.destination = destination;

    const right = image(assets.pairs[id].right, definition);
    right.style.top = `${100 * blanketCrop.y / artHeight}%`;
    right.style.width = `${100 * blanketCrop.width / (artWidth - artRightX)}%`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'blanket';
    button.hidden = true;
    button.style.width = `${width - rightX}px`;
    button.style.height = `${height}px`;
    const piece = { id, home: home[id], image: right, button, slot: null };
    button.style.transform = locationOf(piece);
    button.addEventListener('click', () => openDefinition(piece));
    button.append(right);
    pieces.push(piece);
    startup.push(
      slot.left.decode().then(() => compositingImage(slot.left)).then((pixels) => {
        slot.leftPixels = pixels;
        draw(slot);
        updateControls();
      }),
      right.decode().then(() => compositingImage(right)).then((pixels) => {
        piece.pixels = pixels;
        button.hidden = false;
        updateControls();
      }),
    );
  });

  // The initial keyboard order follows the shuffled tray, independent of answers.
  for (const piece of [...pieces].sort((a, b) => a.home - b.home)) {
    $('blankets').append(piece.button);
  }
  updateControls();
  board.hidden = false;
  try {
    await Promise.all(startup);
    // Celebration art does not compete with the initial board.
    const pablo = image(assets.images.pablo, 'Merry Christmas, Pablo!', 'low');
    $('greeting').append(pablo);
    greetingReady = pablo.decode().then(() => true, () => false);
  } catch {
    $('load-error').hidden = false;
    board.hidden = true;
  }
}

init();
