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

function pixelateAt(cx, cy) {
  var rect = canvas.getBoundingClientRect();
  var ratio = canvas.width / rect.width;
  var brushR = parseInt($('brushSize').value) * ratio / 2;
  var block = Math.max(2, Math.round(parseInt($('blockSize').value) * ratio));

  var x0 = Math.max(0, Math.floor(cx - brushR));
  var y0 = Math.max(0, Math.floor(cy - brushR));
  var x1 = Math.min(canvas.width, Math.ceil(cx + brushR));
  var y1 = Math.min(canvas.height, Math.ceil(cy + brushR));

  var imgData = ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
  var d = imgData.data;
  var w = x1 - x0;
  var h = y1 - y0;
  var r2 = brushR * brushR;

  for (var by = 0; by < h; by += block) {
    for (var bx = 0; bx < w; bx += block) {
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

canvas.addEventListener('pointerdown', function(e) {
  if (!originalImage) return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  painting = true;

  var p = canvasCoords(e);

  if (mode === 'pixelate') {
    lastPx = p;
    pixelateAt(p.x, p.y);
  } else {
    stampAt(p.x, p.y);
    saveState();
  }
});

canvas.addEventListener('pointermove', function(e) {
  if (!originalImage) return;
  e.preventDefault();

  var p = canvasCoords(e);

  if (mode === 'stamp') {
    var rect = canvas.getBoundingClientRect();
    stampCursor.style.display = 'block';
    stampCursor.style.left = (e.clientX - rect.left - canvasWrap.offsetLeft + canvasWrap.getBoundingClientRect().left) + 'px';
    stampCursor.style.top = (e.clientY - rect.top - canvasWrap.offsetTop + canvasWrap.getBoundingClientRect().top) + 'px';
  }

  if (!painting) return;

  if (mode === 'pixelate') {
    if (lastPx) {
      var dx = p.x - lastPx.x;
      var dy = p.y - lastPx.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var moveRatio = canvas.width / canvas.getBoundingClientRect().width;
      var step = Math.max(2, parseInt($('blockSize').value) * moveRatio / 2);
      if (dist > step) {
        var steps = Math.ceil(dist / step);
        for (var i = 1; i <= steps; i++) {
          var t = i / steps;
          pixelateAt(lastPx.x + dx * t, lastPx.y + dy * t);
        }
      } else {
        pixelateAt(p.x, p.y);
      }
    }
    lastPx = p;
  }
});

canvas.addEventListener('pointerup', function(e) {
  if (painting && mode === 'pixelate') {
    saveState();
  }
  painting = false;
  lastPx = null;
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
