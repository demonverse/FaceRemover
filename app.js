'use strict';

var $ = function(id) { return document.getElementById(id); };

var canvas = $('canvas');
var ctx = canvas.getContext('2d');
var canvasWrap = $('canvasWrap');
var drop = $('drop');
var fileInput = $('fileInput');
var stampCursor = $('stampCursor');

var mode = 'pixelate';
var originalImage = null;
var undoStack = [];
var maxHistory = 30;
var painting = false;

var sprites = {};
var currentSprite = 'heart';
var spriteNames = ['heart', 'flower', 'star'];

spriteNames.forEach(function(name) {
  var img = new Image();
  img.src = 'sprites/' + name + '.png';
  sprites[name] = img;
});
stampCursor.src = 'sprites/heart.png';

// --- mode switching ---

document.querySelectorAll('.mode-btn').forEach(function(btn) {
  btn.addEventListener('click', function() {
    mode = btn.dataset.mode;
    document.querySelectorAll('.mode-btn').forEach(function(b) {
      b.setAttribute('aria-pressed', String(b === btn));
    });
    $('pixelateControls').hidden = mode !== 'pixelate';
    $('stampControls').hidden = mode !== 'stamp';
    canvasWrap.classList.toggle('stamp-mode', mode === 'stamp');
    stampCursor.style.display = 'none';
  });
});

// --- stamp selection ---

document.querySelectorAll('.stamp-btn').forEach(function(btn) {
  btn.addEventListener('click', function() {
    currentSprite = btn.dataset.sprite;
    document.querySelectorAll('.stamp-btn').forEach(function(b) {
      b.setAttribute('aria-pressed', String(b === btn));
    });
    stampCursor.src = 'sprites/' + currentSprite + '.png';
  });
});

// --- slider readouts ---

$('brushSize').addEventListener('input', function() { $('brushOut').textContent = this.value; });
$('blockSize').addEventListener('input', function() { $('blockOut').textContent = this.value; });
$('stampSize').addEventListener('input', function() {
  $('stampOut').textContent = this.value;
  updateStampCursorSize();
});

function updateStampCursorSize() {
  if (!originalImage) return;
  var sz = parseInt($('stampSize').value);
  stampCursor.style.width = sz + 'px';
  stampCursor.style.height = sz + 'px';
}

// --- file loading ---

drop.addEventListener('click', function() { fileInput.click(); });
drop.addEventListener('dragover', function(e) { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', function() { drop.classList.remove('over'); });
drop.addEventListener('drop', function(e) {
  e.preventDefault();
  drop.classList.remove('over');
  var file = e.dataTransfer.files[0];
  if (file && file.type.indexOf('image') === 0) loadFile(file);
});
fileInput.addEventListener('change', function() {
  if (fileInput.files[0]) loadFile(fileInput.files[0]);
});

function loadFile(file) {
  var reader = new FileReader();
  reader.onload = function(e) {
    var img = new Image();
    img.onload = function() {
      originalImage = img;
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);
      undoStack = [];
      saveState();
      drop.style.display = 'none';
      canvasWrap.style.display = 'block';
      $('download').disabled = false;
      $('clear').disabled = false;
      updateStampCursorSize();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// --- undo ---

function saveState() {
  if (undoStack.length >= maxHistory) undoStack.shift();
  undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
  $('undo').disabled = undoStack.length <= 1;
}

$('undo').addEventListener('click', function() {
  if (undoStack.length <= 1) return;
  undoStack.pop();
  ctx.putImageData(undoStack[undoStack.length - 1], 0, 0);
  $('undo').disabled = undoStack.length <= 1;
});

// --- pixelation ---

function pixelateBatch(points) {
  var rect = canvas.getBoundingClientRect();
  var ratio = canvas.width / rect.width;
  var brushR = parseInt($('brushSize').value) * ratio / 2;
  var block = Math.max(2, Math.round(parseInt($('blockSize').value) * ratio));
  var r2 = brushR * brushR;

  var regionX0 = canvas.width, regionY0 = canvas.height, regionX1 = 0, regionY1 = 0;
  for (var pi = 0; pi < points.length; pi++) {
    regionX0 = Math.min(regionX0, points[pi].x - brushR);
    regionY0 = Math.min(regionY0, points[pi].y - brushR);
    regionX1 = Math.max(regionX1, points[pi].x + brushR);
    regionY1 = Math.max(regionY1, points[pi].y + brushR);
  }
  var x0 = Math.max(0, Math.floor(regionX0));
  var y0 = Math.max(0, Math.floor(regionY0));
  var x1 = Math.min(canvas.width, Math.ceil(regionX1));
  var y1 = Math.min(canvas.height, Math.ceil(regionY1));
  if (x1 <= x0 || y1 <= y0) return;

  var imgData = ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
  var d = imgData.data;
  var w = x1 - x0;
  var h = y1 - y0;

  for (var pi = 0; pi < points.length; pi++) {
    var cx = points[pi].x;
    var cy = points[pi].y;
    var pxStart = Math.max(0, Math.floor(cx - brushR) - x0);
    var pyStart = Math.max(0, Math.floor(cy - brushR) - y0);
    var pxEnd = Math.min(w, Math.ceil(cx + brushR) - x0);
    var pyEnd = Math.min(h, Math.ceil(cy + brushR) - y0);

    for (var by = pxStart - (pxStart % block); by < pyEnd; by += block) {
      if (by < pyStart - block) continue;
      for (var bx = pxStart - (pxStart % block); bx < pxEnd; bx += block) {
        if (bx < pxStart - block) continue;
        var midX = bx + block / 2;
        var midY = by + block / 2;
        var dx = (x0 + midX) - cx;
        var dy = (y0 + midY) - cy;
        if (dx * dx + dy * dy > r2) continue;

        var tr = 0, tg = 0, tb = 0, ta = 0, count = 0;
        var bw = Math.min(block, w - bx);
        var bh = Math.min(block, h - by);

        for (var py = 0; py < bh; py++) {
          for (var px = 0; px < bw; px++) {
            var i = ((by + py) * w + (bx + px)) * 4;
            tr += d[i]; tg += d[i + 1]; tb += d[i + 2]; ta += d[i + 3];
            count++;
          }
        }

        var ar = Math.round(tr / count);
        var ag = Math.round(tg / count);
        var ab = Math.round(tb / count);
        var aa = Math.round(ta / count);

        for (var py = 0; py < bh; py++) {
          for (var px = 0; px < bw; px++) {
            var i = ((by + py) * w + (bx + px)) * 4;
            d[i] = ar; d[i + 1] = ag; d[i + 2] = ab; d[i + 3] = aa;
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, x0, y0);
}

// --- stamp ---

function stampAt(cx, cy) {
  var rect = canvas.getBoundingClientRect();
  var ratio = canvas.width / rect.width;
  var size = parseInt($('stampSize').value) * ratio;
  var sprite = sprites[currentSprite];
  if (!sprite || !sprite.complete) return;

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, cx - size / 2, cy - size / 2, size, size);
  ctx.imageSmoothingEnabled = true;
}

// --- canvas pointer events ---

function canvasCoords(e) {
  var rect = canvas.getBoundingClientRect();
  var scaleX = canvas.width / rect.width;
  var scaleY = canvas.height / rect.height;
  var clientX, clientY;
  if (e.touches) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY
  };
}

var lastPx = null;
var pendingPoints = [];
var rafId = null;
var cachedRect = null;

function flushPixelate() {
  rafId = null;
  if (pendingPoints.length === 0) return;
  pixelateBatch(pendingPoints);
  pendingPoints = [];
}

function queuePixelatePoints(from, to) {
  var dx = to.x - from.x;
  var dy = to.y - from.y;
  var dist = Math.sqrt(dx * dx + dy * dy);
  var rect = cachedRect || canvas.getBoundingClientRect();
  var moveRatio = canvas.width / rect.width;
  var step = Math.max(2, parseInt($('blockSize').value) * moveRatio / 2);
  if (dist > step) {
    var steps = Math.ceil(dist / step);
    for (var i = 1; i <= steps; i++) {
      var t = i / steps;
      pendingPoints.push({ x: from.x + dx * t, y: from.y + dy * t });
    }
  } else {
    pendingPoints.push(to);
  }
  if (!rafId) rafId = requestAnimationFrame(flushPixelate);
}

canvas.addEventListener('pointerdown', function(e) {
  if (!originalImage) return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  painting = true;
  cachedRect = canvas.getBoundingClientRect();

  var p = canvasCoords(e);

  if (mode === 'pixelate') {
    lastPx = p;
    pendingPoints = [p];
    if (!rafId) rafId = requestAnimationFrame(flushPixelate);
  } else {
    stampAt(p.x, p.y);
    saveState();
  }
});

canvas.addEventListener('pointermove', function(e) {
  if (!originalImage) return;
  if (painting) e.preventDefault();

  var p = canvasCoords(e);

  if (mode === 'stamp') {
    var rect = cachedRect || canvas.getBoundingClientRect();
    stampCursor.style.display = 'block';
    stampCursor.style.left = (e.clientX - rect.left - canvasWrap.offsetLeft + canvasWrap.getBoundingClientRect().left) + 'px';
    stampCursor.style.top = (e.clientY - rect.top - canvasWrap.offsetTop + canvasWrap.getBoundingClientRect().top) + 'px';
  }

  if (!painting) return;

  if (mode === 'pixelate' && lastPx) {
    queuePixelatePoints(lastPx, p);
    lastPx = p;
  }
});

canvas.addEventListener('pointerup', function(e) {
  if (painting && mode === 'pixelate') {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (pendingPoints.length) { pixelateBatch(pendingPoints); pendingPoints = []; }
    saveState();
  }
  painting = false;
  lastPx = null;
  cachedRect = null;
});

canvas.addEventListener('pointerleave', function() {
  if (mode === 'stamp') {
    stampCursor.style.display = 'none';
  }
});

canvas.addEventListener('pointerenter', function() {
  if (mode === 'stamp' && originalImage) {
    stampCursor.style.display = 'block';
  }
});

// --- download ---

$('download').addEventListener('click', function() {
  canvas.toBlob(function(blob) {
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url;
    a.download = 'face-removed.png';
    a.click();
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
  }, 'image/png');
});

// --- clear ---

$('clear').addEventListener('click', function() {
  originalImage = null;
  undoStack = [];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  canvasWrap.style.display = 'none';
  drop.style.display = '';
  $('download').disabled = true;
  $('clear').disabled = true;
  $('undo').disabled = true;
  fileInput.value = '';
});

// --- dialogs ---

function setupDialog(dlgId, openBtnId, stateKey) {
  var dlg = $(dlgId);
  if (!dlg) return;
  var open = function() {
    if (dlg.open) return;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    dlg.scrollTop = 0;
    var state = {};
    state[stateKey] = true;
    window.history.pushState(state, '');
  };
  var close = function() {
    if (dlg.close) dlg.close();
    else { dlg.removeAttribute('open'); dlg.dispatchEvent(new Event('close')); }
  };
  var openBtn = $(openBtnId);
  if (openBtn) openBtn.addEventListener('click', open);
  dlg.addEventListener('click', function(e) {
    if (e.target.closest('[data-close]')) close();
    else if (e.target === dlg) {
      var r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    }
  });
  dlg.addEventListener('close', function() {
    if (window.history.state && window.history.state[stateKey]) window.history.back();
  });
  window.addEventListener('popstate', function() { if (dlg.open) close(); });
}

setupDialog('whyFree', 'whyFreeOpen', 'whyFree');
setupDialog('metaInfo', 'metaInfoOpen', 'metaInfo');

// --- keyboard shortcuts ---

document.addEventListener('keydown', function(e) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
    e.preventDefault();
    $('undo').click();
  }
});

// --- hit counter ---

fetch('https://inbox.228zine.com/count?p=faceremover')
  .then(function(r) { return r.json(); })
  .then(function(d) { $('hitcount').textContent = String(d.count).padStart(6, '0'); })
  .catch(function() {});
