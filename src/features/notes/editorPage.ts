import { copy } from '@/lib/copy';
import type { ThemeColors } from '@/theme';

import { escapeHtml, noteCss } from './noteFormat';
import type { Paper } from './noteStore';

const text = copy.notes.tool;

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;

// [action, label, what the button shows]
const TOOLS: [string, string, string][] = [
  ['undo', text.undo, icon('M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3')],
  ['redo', text.redo, icon('m16 5 4 4-4 4M20 9H10a6 6 0 0 0 0 12h3')],
  ['bold', text.bold, '<b>B</b>'],
  ['italic', text.italic, '<i>I</i>'],
  ['underline', text.underline, '<u>U</u>'],
  ['h1', text.heading, 'H1'],
  ['h2', text.subheading, 'H2'],
  ['smaller', text.smaller, 'A&minus;'],
  ['larger', text.larger, 'A+'],
  ['highlight', text.highlight, '<span class="mark">A</span>'],
  ['check', text.checklist, icon('M4 5h6v6H4zM14 8h6M4 16l2 2 4-4M14 17h6')],
  ['insertUnorderedList', text.bullets, icon('M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01')],
  ['insertOrderedList', text.numbers, '1.'],
  ['justifyLeft', text.left, icon('M4 6h16M4 12h9M4 18h13')],
  ['justifyCenter', text.center, icon('M4 6h16M8 12h8M6 18h12')],
  ['justifyRight', text.right, icon('M4 6h16M11 12h9M7 18h13')],
  ['image', text.image, icon('M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15 9h.01')],
  ['draw', text.draw, icon('m4 20 1-5L16 4l4 4L9 19zM14 6l4 4')],
];

const PENS = ['#2A1E17', '#B23A3A', '#1F5FA8', '#2F7D4F', '#A85A24'];
const WIDTHS: [string, string, number][] = [
  ['pen', text.pen, 2.5],
  ['marker', text.marker, 9],
  ['eraser', text.eraser, 26],
];

const button = (attrs: string, label: string, face: string) =>
  `<button type="button" ${attrs} aria-label="${escapeHtml(label)}">${face}</button>`;

// Runs inside the WebView. Kept free of backticks and template marks because it is itself a template string.
const SCRIPT = `
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var page = $('note'), bar = $('bar'), range = null, timer = 0, dirty = false, swap = null;
  var HIGHLIGHT = 'rgba(255, 196, 0, 0.45)';
  var send = function (message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); };
  var run = function (command, value) { return document.execCommand(command, false, value); };
  run('defaultParagraphSeparator', 'div');

  function report() {
    clearTimeout(timer);
    dirty = false;
    send({ type: 'change', html: page.innerHTML, text: page.innerText.trim() });
  }
  function changed() {
    if (!dirty) { dirty = true; send({ type: 'dirty' }); }
    clearTimeout(timer);
    timer = setTimeout(report, 350);
    page.classList.toggle('empty', !page.innerText.trim() && !page.querySelector('img, li'));
  }

  function inside(tag) {
    var node = range && range.startContainer;
    if (node && node.nodeType !== 1) node = node.parentElement;
    node = node && node.closest(tag);
    return node && page.contains(node) ? node : null;
  }
  // Lists made by the browser lack the checkbox role.
  function tidy() {
    page.querySelectorAll('ul.check > li:not([role])').forEach(function (item) {
      item.setAttribute('role', 'checkbox');
      item.setAttribute('aria-checked', 'false');
    });
    page.querySelectorAll('ul:not(.check) > li[role], ol > li[role]').forEach(function (item) {
      item.removeAttribute('role');
      item.removeAttribute('aria-checked');
    });
  }
  function remember() {
    var selection = getSelection();
    if (selection.rangeCount && page.contains(selection.anchorNode)) range = selection.getRangeAt(0).cloneRange();
  }
  // Puts the cursor back where it was before a sheet or the photo picker took the focus.
  function restore() {
    page.focus();
    var selection = getSelection();
    if (!range) { range = document.createRange(); range.selectNodeContents(page); range.collapse(false); }
    selection.removeAllRanges();
    selection.addRange(range);
  }
  function states() {
    remember();
    bar.querySelectorAll('button').forEach(function (item) {
      var act = item.dataset.act, on = false;
      if (act === 'h1' || act === 'h2') on = !!inside(act);
      else if (act === 'check') on = !!inside('ul.check');
      else if (act === 'insertUnorderedList') on = !!inside('ul:not(.check)');
      else if (/^(bold|italic|underline|insertOrderedList|justify)/.test(act)) on = document.queryCommandState(act);
      else return;
      item.setAttribute('aria-pressed', String(on));
    });
  }

  // Steps over an AI change to the whole note; anything else uses the browser's own history.
  function step(from, to, command) {
    if (swap && page.innerHTML === swap[from]) { page.innerHTML = swap[to]; range = null; } else run(command);
  }

  var actions = {
    undo: function () { step('after', 'before', 'undo'); },
    redo: function () { step('before', 'after', 'redo'); },
    h1: function () { run('formatBlock', inside('h1') ? 'div' : 'h1'); },
    h2: function () { run('formatBlock', inside('h2') ? 'div' : 'h2'); },
    smaller: function () { size(-1); },
    larger: function () { size(1); },
    highlight: function () {
      var on = /255, 196, 0/.test(document.queryCommandValue('backColor'));
      run('hiliteColor', on ? 'transparent' : HIGHLIGHT);
    },
    check: function () {
      var list = inside('ul');
      if (list && !list.classList.contains('check')) { list.classList.add('check'); return; }
      run('insertUnorderedList');
      remember();
      list = inside('ul');
      if (list) list.classList.add('check');
    },
    insertUnorderedList: function () {
      var list = inside('ul.check');
      if (list) list.removeAttribute('class');
      else run('insertUnorderedList');
    },
    image: function () { send({ type: 'image' }); },
    draw: openDrawing,
  };
  function size(step) {
    var now = Number(document.queryCommandValue('fontSize')) || 3;
    run('fontSize', String(Math.max(1, Math.min(7, now + step))));
  }

  // Keeps the keyboard and the selection while a tool is tapped.
  bar.addEventListener('mousedown', function (event) { event.preventDefault(); });
  bar.addEventListener('click', function (event) {
    var item = event.target.closest('button');
    if (!item) return;
    var act = item.dataset.act;
    // Only when the focus was lost: resetting the cursor would drop a style chosen for the next letters.
    if (act !== 'image' && act !== 'draw' && document.activeElement !== page) restore();
    if (actions[act]) actions[act](); else run(act);
    if (act === 'image' || act === 'draw') return;
    tidy(); states(); changed();
  });
  document.addEventListener('selectionchange', states);

  page.addEventListener('input', function (event) {
    if (event.inputType === 'insertParagraph') {
      // The browser copies the tick to the new line.
      remember();
      var item = inside('ul.check > li');
      if (item) item.setAttribute('aria-checked', 'false');
    }
    tidy(); changed();
  });
  page.addEventListener('click', function (event) {
    var item = event.target.closest('ul.check > li');
    if (!item || event.clientX > item.getBoundingClientRect().left + 34) return;
    item.setAttribute('aria-checked', String(item.getAttribute('aria-checked') !== 'true'));
    changed();
  });
  page.addEventListener('paste', function (event) {
    event.preventDefault();
    var file = Array.from(event.clipboardData.files).find(function (f) { return /^image/.test(f.type); });
    if (!file) { run('insertText', event.clipboardData.getData('text/plain')); return; }
    var reader = new FileReader();
    reader.onload = function () { addImage(reader.result); };
    reader.readAsDataURL(file);
  });
  page.addEventListener('drop', function (event) { event.preventDefault(); });
  page.addEventListener('blur', function () { if (dirty) report(); });
  document.addEventListener('visibilitychange', function () { if (dirty) report(); });

  function insert(html) {
    restore();
    run('insertHTML', html);
    tidy(); changed();
  }
  function addImage(uri) {
    var image = new Image();
    image.onerror = function () { send({ type: 'imageFailed' }); };
    image.onload = function () {
      var scale = Math.min(1, 1280 / Math.max(image.width, image.height));
      var small = document.createElement('canvas');
      small.width = Math.round(image.width * scale);
      small.height = Math.round(image.height * scale);
      var pen = small.getContext('2d');
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, small.width, small.height);
      pen.drawImage(image, 0, 0, small.width, small.height);
      insert('<img alt="" src="' + small.toDataURL('image/jpeg', 0.75) + '"><div><br></div>');
    };
    image.src = uri;
  }

  // Handwriting and drawing.
  var board = $('board'), pen = board.getContext('2d'), strokes = [], current = null, color, width, erase;
  function openDrawing() {
    page.blur();
    $('draw').hidden = false;
    strokes = [];
    var ratio = window.devicePixelRatio || 1;
    board.width = board.clientWidth * ratio;
    board.height = board.clientHeight * ratio;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.lineCap = pen.lineJoin = 'round';
    pickTool($('draw').querySelector('[data-tool=pen]'));
    pickColor($('draw').querySelector('[data-color]'));
    paint();
  }
  function paint() {
    pen.clearRect(0, 0, board.clientWidth, board.clientHeight);
    strokes.forEach(function (stroke) {
      pen.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
      pen.strokeStyle = stroke.color;
      pen.lineWidth = stroke.width;
      pen.beginPath();
      pen.moveTo(stroke.points[0][0], stroke.points[0][1]);
      stroke.points.forEach(function (point) { pen.lineTo(point[0], point[1]); });
      pen.stroke();
    });
  }
  function pick(selector, item) {
    $('draw').querySelectorAll(selector).forEach(function (other) {
      other.setAttribute('aria-pressed', String(other === item));
    });
  }
  function pickTool(item) {
    width = Number(item.dataset.width);
    erase = item.dataset.tool === 'eraser';
    pick('[data-tool]', item);
  }
  function pickColor(item) { color = item.dataset.color; pick('[data-color]', item); }
  function point(event) {
    var box = board.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  }
  board.addEventListener('pointerdown', function (event) {
    if (current) return;
    board.setPointerCapture(event.pointerId);
    current = { id: event.pointerId, color: color, width: width, erase: erase, points: [point(event)] };
    strokes.push(current);
    paint();
  });
  board.addEventListener('pointermove', function (event) {
    if (!current || current.id !== event.pointerId) return;
    current.points.push(point(event));
    paint();
  });
  ['pointerup', 'pointercancel'].forEach(function (name) {
    board.addEventListener(name, function (event) { if (current && current.id === event.pointerId) current = null; });
  });
  // Cuts the empty space around the ink.
  function keepDrawing() {
    var left = 1e9, top = 1e9, right = 0, bottom = 0;
    strokes.forEach(function (stroke) {
      if (stroke.erase) return;
      stroke.points.forEach(function (p) {
        left = Math.min(left, p[0]); right = Math.max(right, p[0]);
        top = Math.min(top, p[1]); bottom = Math.max(bottom, p[1]);
      });
    });
    if (right < left) return;
    var ratio = board.width / board.clientWidth, pad = 16;
    left = Math.max(0, left - pad); top = Math.max(0, top - pad);
    right = Math.min(board.clientWidth, right + pad); bottom = Math.min(board.clientHeight, bottom + pad);
    var cut = document.createElement('canvas');
    cut.width = (right - left) * ratio;
    cut.height = (bottom - top) * ratio;
    var out = cut.getContext('2d');
    out.fillStyle = '#fff';
    out.fillRect(0, 0, cut.width, cut.height);
    out.drawImage(board, -left * ratio, -top * ratio);
    insert('<img alt="' + $('draw').dataset.alt + '" width="' + Math.round(right - left) + '" src="' +
      cut.toDataURL('image/png') + '"><div><br></div>');
  }
  $('draw').addEventListener('click', function (event) {
    var item = event.target.closest('button');
    if (!item) return;
    if (item.dataset.tool) pickTool(item);
    else if (item.dataset.color) pickColor(item);
    else if (item.dataset.act === 'strokeUndo') { strokes.pop(); paint(); }
    else {
      if (item.dataset.act === 'strokeDone') keepDrawing();
      $('draw').hidden = true;
    }
  });

  window.note = {
    style: function (css) { $('paper').textContent = css; },
    image: addImage,
    flush: report,
    // True when a drawing was open, so the back button closes it and not the note.
    back: function () {
      var open = !$('draw').hidden;
      $('draw').hidden = true;
      send({ type: 'back', handled: open });
    },
    ask: function () {
      remember();
      send({ type: 'ask', selection: range ? range.toString().trim() : '', text: page.innerText.trim(),
        media: !!page.querySelector('img') });
    },
    insert: function (html, where) {
      if (where === 'selection') { insert(html); return; }
      // Written directly: the browser would put it inside the last open list. Undo has its own copy.
      swap = { before: page.innerHTML };
      page.innerHTML = where === 'all' ? html : page.innerHTML + html;
      tidy();
      swap.after = page.innerHTML;
      range = null;
      restore();
      changed();
      page.scrollTop = where === 'all' ? 0 : page.scrollHeight;
    },
  };
  tidy();
  page.classList.toggle('empty', !page.innerText.trim() && !page.querySelector('img, li'));
  send({ type: 'ready' });
})();
`;

export function editorPage(html: string, paper: Paper, colors: ThemeColors, nonce: string): string {
  const tools = TOOLS.map(([act, label, face]) => button(`data-act="${act}"`, label, face)).join('');
  const widths = WIDTHS.map(([tool, label, width]) =>
    button(`data-tool="${tool}" data-width="${width}"`, label, label),
  ).join('');
  const pens = PENS.map((color, index) =>
    button(
      `data-color="${color}"`,
      copy.notes.tool.colors[index],
      `<span class="dot" style="background:${color}"></span>`,
    ),
  ).join('');
  // Saved notes and pasted text can never run code: only the script with this nonce is allowed.
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>
html, body { height: 100%; margin: 0; }
body { display: flex; flex-direction: column; background: ${colors.surface}; -webkit-tap-highlight-color: transparent; }
#note { flex: 1; overflow-y: auto; outline: none; }
#note.empty::before { content: attr(data-hint); color: ${colors.textMuted}; position: absolute; pointer-events: none; }
.row { display: flex; align-items: center; gap: 2px; overflow-x: auto; flex: none; padding: 4px 8px; scrollbar-width: none;
  background: ${colors.surface2}; border-top: 1px solid ${colors.border}; }
.row::-webkit-scrollbar { display: none; }
button { flex: none; min-width: 44px; height: 44px; padding: 0 10px; border: 0; border-radius: 10px; background: none;
  color: ${colors.text}; font: 17px sans-serif; display: flex; align-items: center; justify-content: center; }
button[aria-pressed=true] { background: ${colors.accentSoft}; color: ${colors.accentHover}; }
button:focus-visible { outline: 2px solid ${colors.focusRing}; }
.mark { background: rgba(255, 196, 0, 0.45); padding: 0 5px; border-radius: 3px; }
.dot { width: 24px; height: 24px; border-radius: 12px; border: 2px solid #fff; }
.primary { background: ${colors.accent}; color: ${colors.onAccent}; margin-left: auto; }
#draw { position: fixed; inset: 0; display: flex; flex-direction: column; background: ${colors.surface2}; }
#draw[hidden] { display: none; }
#board { flex: 1; min-height: 0; width: 100%; background: #fff; touch-action: none; }
</style><style id="paper">${noteCss(paper, colors)}</style></head><body>
<div id="note" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${escapeHtml(text.body)}" data-hint="${escapeHtml(text.hint)}">${html}</div>
<div id="bar" class="row" role="toolbar" aria-label="${escapeHtml(text.toolbar)}">${tools}</div>
<div id="draw" data-alt="${escapeHtml(text.drawing)}" hidden>
<div class="row">${button('data-act="strokeCancel"', copy.action.cancel, copy.action.cancel)}${button('data-act="strokeUndo"', text.undo, text.undo)}${button('data-act="strokeDone" class="primary"', copy.action.done, copy.action.done)}</div>
<canvas id="board" role="img" aria-label="${escapeHtml(text.board)}"></canvas>
<div class="row">${widths}</div><div class="row">${pens}</div></div>
<script nonce="${nonce}">${SCRIPT}</script></body></html>`;
}

export type EditorMessage =
  | { type: 'ready' | 'dirty' | 'image' | 'imageFailed' }
  | { type: 'change'; html: string; text: string }
  | { type: 'ask'; selection: string; text: string; media: boolean }
  | { type: 'back'; handled: boolean };

// A call into the page, safe to run as a script whatever the arguments hold.
export function editorCall(name: 'style' | 'image' | 'flush' | 'back' | 'ask' | 'insert', ...args: string[]): string {
  const list = args.map((value) =>
    JSON.stringify(value)
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029'),
  );
  return `window.note&&window.note.${name}(${list.join(',')});true;`;
}
