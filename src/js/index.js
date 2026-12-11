import Warp from 'warpjs';

import dropZone from './chunks/dropzone';
import parseSVG from './chunks/parseSVG';
import shapesToPaths from './chunks/shapesToPaths';
import { closedSubpaths, keepClosedPaths } from './chunks/keepClosedPaths';
import createPanZoom from './chunks/panZoom';
import saveResult from './chunks/saveResults';
import toggleControls from './chunks/toggleControls';
import changeTheme from './chunks/changeTheme';
import loader from './chunks/loader';
import {
  createMesh, restingPoints, bindMesh, applyMesh, meshPaths,
} from './chunks/meshWarp';

import { testSVG } from './chunks/svg-test-string';

const SVG_NS = 'http://www.w3.org/2000/svg';

/// /////////////////////////////////////////////////////////////////
/// ////////////////////////// SETTINGS /////////////////////////////
/// /////////////////////////////////////////////////////////////////

// Smoothness slider positions -> longest straight segment warp.js leaves
// before splitting it, in screen pixels. Shorter segments bend more
// smoothly but take longer to warp.
const SMOOTHNESS = [
  { segment: 400, name: 'Lowest' },
  { segment: 200, name: 'Low' },
  { segment: 80, name: 'Medium' },
  { segment: 30, name: 'High' },
  { segment: 10, name: 'Highest' },
];

// Control points sit this far outside the drawing, in screen pixels.
const CONTROL_BUFFER = 10;
// A control point, drawn in screen pixels around its centre: an octagon
// with a cross, as in the Warp It Figma plugin, and a bigger invisible
// circle that's easier to grab.
const HANDLE_HIT_RADIUS = 12;
const HANDLE_OCTAGON = 'M-7 2.9V-2.9L-2.9 -7H2.9L7 -2.9V2.9L2.9 7H-2.9Z';
const HANDLE_CROSS = 'M-3 -3L3 3M3 -3L-3 3';

/// /////////////////////////////////////////////////////////////////
/// ////////////////////////// ELEMENTS /////////////////////////////
/// /////////////////////////////////////////////////////////////////

const app = document.getElementById('app');
const scaleWrap = document.getElementById('scale-wrap');
const svgContainer = document.getElementById('svg-container');
const svgElement = document.getElementById('svg-element');
const svgControl = document.getElementById('svg-control');
const controlPath = document.getElementById('control-path');
const meshLines = document.getElementById('mesh-lines');
const controlPoints = document.getElementById('control-points');

const actions = {
  meshComplexity: document.getElementById('mesh-complexity'),
  meshComplexityValue: document.getElementById('mesh-complexity-value'),
  meshInterpolation: document.getElementById('interpolation-complexity'),
  meshInterpolationValue: document.getElementById('interpolation-complexity-value'),
  interpolationWarning: document.getElementById('interpolation-warning'),
  showOriginalBox: document.getElementById('show-original-box-btn'),
  reset: document.getElementById('reset-btn'),
  save: document.getElementById('save-result-btn'),
  version: document.getElementById('version'),
};

/// /////////////////////////////////////////////////////////////////
/// //////////////////////////// STATE //////////////////////////////
/// /////////////////////////////////////////////////////////////////

let source = null; // { text, name, root, viewBox, width, height }
let warp = null;
let mesh = null;
let isWarped = false;
let frame = null;

const complexity = () => Number(actions.meshComplexity.value);
const smoothness = () => SMOOTHNESS[Number(actions.meshInterpolation.value)];

// SVG units per screen pixel at 100% zoom.
const unitsPerPixel = () => Math.max(
  source.viewBox.width / source.width,
  source.viewBox.height / source.height,
);

/// /////////////////////////////////////////////////////////////////
/// /////////////////////////// DRAWING /////////////////////////////
/// /////////////////////////////////////////////////////////////////

// SVG units per screen pixel at the current zoom.
let handleScale = 1;

const positionHandles = () => {
  Array.from(controlPoints.children).forEach((handle, i) => {
    const [x, y] = mesh.points[i];
    handle.setAttribute('transform', `translate(${x} ${y}) scale(${handleScale})`);
  });
};

// Keeps control points and lines the same size on screen at any zoom.
const updateHandleSizes = () => {
  const matrix = svgControl.getScreenCTM();
  if (!matrix || !matrix.a) return;
  handleScale = 1 / matrix.a;
  svgControl.style.setProperty('--line-width', `${handleScale}px`);
  if (mesh) positionHandles();
};

const redraw = () => {
  frame = null;
  applyMesh(warp, mesh);
  const paths = meshPaths(mesh);
  controlPath.setAttribute('d', paths.outline);
  meshLines.setAttribute('d', paths.inner);
  positionHandles();
};

// Drag events can fire faster than the screen refreshes, so warp at most
// once per frame.
const scheduleRedraw = () => {
  if (frame === null) frame = requestAnimationFrame(redraw);
};

const setWarped = (warped) => {
  isWarped = warped;
  actions.reset.disabled = !warped;
};

/// /////////////////////////////////////////////////////////////////
/// ///////////////////////// CONTROL POINTS ////////////////////////
/// /////////////////////////////////////////////////////////////////

// Client coordinates -> SVG units.
const toSVGPoint = (e) => new DOMPoint(e.clientX, e.clientY)
  .matrixTransform(svgControl.getScreenCTM().inverse());

const svgChild = (parent, tag, attributes) => {
  const child = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([name, value]) => child.setAttribute(name, value));
  parent.appendChild(child);
  return child;
};

const createControlPoints = () => {
  controlPoints.replaceChildren();
  mesh.points.forEach((point, i) => {
    const handle = svgChild(controlPoints, 'g', {
      class: 'control-point',
      'data-no-pan': '',
      'data-index': i,
    });
    svgChild(handle, 'circle', { class: 'control-point-hit', r: HANDLE_HIT_RADIUS });
    svgChild(handle, 'path', { class: 'control-point-thumb', d: HANDLE_OCTAGON });
    svgChild(handle, 'path', { class: 'control-point-cross', d: HANDLE_CROSS });
  });
  updateHandleSizes();
};

controlPoints.addEventListener('pointerdown', (e) => {
  const handle = e.target.closest('.control-point');
  if (!handle || e.button !== 0) return;
  e.preventDefault();

  const index = Number(handle.dataset.index);
  const start = toSVGPoint(e);
  const [startX, startY] = mesh.points[index];
  try {
    handle.setPointerCapture(e.pointerId);
  } catch (err) {
    // The pointer is already gone; the drag just ends early.
  }
  handle.classList.add('dragging');
  svgControl.classList.add('dragging');

  const move = (event) => {
    const point = toSVGPoint(event);
    let dx = point.x - start.x;
    let dy = point.y - start.y;
    // Shift keeps the point on a straight horizontal or vertical line.
    if (event.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    mesh.points[index] = [startX + dx, startY + dy];
    if (!isWarped) setWarped(true);
    scheduleRedraw();
  };

  const end = () => {
    handle.classList.remove('dragging');
    svgControl.classList.remove('dragging');
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
  };

  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
});

/// /////////////////////////////////////////////////////////////////
/// //////////////////////////// LOADING ////////////////////////////
/// /////////////////////////////////////////////////////////////////

// Attributes of the original <svg> that only describe its size or place.
const SIZE_ATTRIBUTES = ['id', 'width', 'height', 'x', 'y', 'viewBox', 'preserveAspectRatio'];

// Puts the source SVG on the canvas, unwarped.
const renderSource = () => {
  const { root, viewBox: vb } = source;

  Array.from(svgElement.attributes).forEach(({ name }) => {
    if (name !== 'id') svgElement.removeAttribute(name);
  });
  Array.from(root.attributes).forEach(({ name, value }) => {
    if (!SIZE_ATTRIBUTES.includes(name)) svgElement.setAttribute(name, value);
  });

  const viewBox = `${vb.x} ${vb.y} ${vb.width} ${vb.height}`;
  const aspect = root.getAttribute('preserveAspectRatio') || 'xMidYMid meet';
  [svgElement, svgControl].forEach((svg) => {
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('preserveAspectRatio', aspect);
  });

  svgElement.replaceChildren(
    ...Array.from(root.childNodes).map((node) => document.importNode(node, true)),
  );
  svgContainer.style.width = `${source.width}px`;
  svgContainer.style.height = `${source.height}px`;
};

// Builds the warp for the current source and settings. Pass `points` to
// keep a warp the user already made (when only smoothness changed).
const buildWarp = (points = null) => {
  renderSource();

  const scale = unitsPerPixel();
  const { viewBox: vb } = source;

  shapesToPaths(svgElement);
  const closed = closedSubpaths(svgElement);
  warp = new Warp(svgElement);
  keepClosedPaths(warp, closed);
  warp.interpolate(smoothness().segment * scale);

  mesh = createMesh(vb.x, vb.y, vb.width, vb.height, complexity(), CONTROL_BUFFER * scale);
  bindMesh(warp, mesh);

  if (points && points.length === mesh.points.length) {
    mesh.points = points;
  } else {
    setWarped(false);
  }

  createControlPoints();
  redraw();
};

// Shows a new SVG. Returns false if the text isn't a usable SVG.
const loadSVG = (text, name = null) => {
  let parsed;
  try {
    parsed = parseSVG(text);
  } catch (err) {
    return false;
  }
  source = { ...parsed, text, name };
  buildWarp();
  panZoom.fit(source.width, source.height);
  return true;
};

const resetWarp = () => {
  mesh.points = restingPoints(mesh);
  setWarped(false);
  redraw();
};

// A first warp for the sample, so the page doesn't open on a flat drawing.
const warpSample = () => {
  const { cols, rows } = mesh;
  const height = mesh.cellHeight * rows;
  const width = mesh.cellWidth * cols;
  mesh.points = mesh.points.map(([x, y], i) => {
    const c = i % (cols + 1);
    const r = Math.floor(i / (cols + 1));
    const across = c / cols; // 0..1, left to right
    const down = r / rows; // 0..1, top to bottom
    // Arch the middle up, and pinch the top in a little.
    const lift = Math.sin(across * Math.PI) * height * 0.28;
    const pinch = (0.5 - across) * width * 0.12 * (1 - down);
    return [x + pinch, y - lift];
  });
  setWarped(true);
  redraw();
};

/// /////////////////////////////////////////////////////////////////
/// //////////////////////////// CANVAS /////////////////////////////
/// /////////////////////////////////////////////////////////////////

// The canvas pans only when dragged outside the warped outline.
const isOutsideShape = (clientX, clientY) => {
  const matrix = controlPath.getScreenCTM();
  if (!matrix || !controlPath.getAttribute('d')) return true;
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  return !controlPath.isPointInFill(point);
};

// With a panel open, the left column is covered; otherwise just the
// toolbar along the bottom.
const actionsPanel = document.querySelector('.actions');
const panelInsets = () => {
  const box = app.getBoundingClientRect();
  const panel = actionsPanel.getBoundingClientRect();
  if (actionsPanel.querySelector('.content-block:not(.hide)')) {
    return { left: panel.right - box.left };
  }
  return { bottom: box.bottom - panel.top };
};

const panZoom = createPanZoom({
  wrapper: app,
  content: scaleWrap,
  canPanAt: isOutsideShape,
  onChange: updateHandleSizes,
  getInsets: panelInsets,
});

/// /////////////////////////////////////////////////////////////////
/// /////////////////////////// CONTROLS ////////////////////////////
/// /////////////////////////////////////////////////////////////////

const showSettingValues = () => {
  const cells = complexity() + 1;
  actions.meshComplexityValue.textContent = `${cells}×${cells}`;
  actions.meshInterpolationValue.textContent = smoothness().name;
  actions.interpolationWarning.hidden = smoothness().segment > 30;
};

dropZone((text, name) => {
  if (!loadSVG(text, name)) {
    // eslint-disable-next-line no-alert
    alert("This file couldn't be opened. Make sure it's an SVG.");
  }
});

// A new grid size starts a fresh warp.
actions.meshComplexity.addEventListener('input', () => {
  showSettingValues();
  buildWarp();
});

// Smoothness only re-splits the drawing, so keep the warp.
actions.meshInterpolation.addEventListener('input', () => {
  showSettingValues();
  buildWarp(mesh.points);
});

actions.showOriginalBox.addEventListener('change', () => {
  svgControl.classList.toggle('show', actions.showOriginalBox.checked);
  app.classList.toggle('checkerboard-pattern', actions.showOriginalBox.checked);
});

actions.reset.addEventListener('click', resetWarp);
actions.version.textContent = `v${__VERSION__}`;

/// /////////////////////////////////////////////////////////////////
/// ///////////////////////////// START /////////////////////////////
/// /////////////////////////////////////////////////////////////////

loader();
changeTheme();
toggleControls();
saveResult(actions.save, svgElement, () => source);
showSettingValues();
loadSVG(testSVG, 'warp-svg');
warpSample();

console.log(`
             ▄              ▄
           ▌▒█           ▄▀▒▌
           ▌▒▒█        ▄▀▒▒▒▐
           ▐▄▀▒▒▀▀▀▀▄▄▄▀▒▒▒▒▒▐
        ▄▄▀▒░▒▒▒▒▒▒▒▒▒█▒▒▄█▒▐
      ▄▀▒▒▒░░░▒▒▒░░░▒▒▒▀██▀▒▌
     ▐▒▒▒▄▄▒▒▒▒░░░▒▒▒▒▒▒▒▀▄▒▒▌
     ▌░░▌█▀▒▒▒▒▒▄▀█▄▒▒▒▒▒▒▒█▒▐
    ▐░░░▒▒▒▒▒▒▒▒▌██▀▒▒░░░▒▒▒▀▄▌
    ▌░▒▄██▄▒▒▒▒▒▒▒▒▒░░░░░░▒▒▒▒▌
   ▌▒▀▐▄█▄█▌▄░▀▒▒░░░░░░░░░░▒▒▒▐
   ▐▒▒▐▀▐▀▒░▄▄▒▄▒▒▒▒▒▒░▒░▒░▒▒▒▒▌
   ▐▒▒▒▀▀▄▄▒▒▒▄▒▒▒▒▒▒▒▒░▒░▒░▒▒▐
    ▌▒▒▒▒▒▒▀▀▀▒▒▒▒▒▒░▒░▒░▒░▒▒▒▌
     ▐▒▒▒▒▒▒▒▒▒▒▒▒▒▒░▒░▒░▒▒▄▒▒▐
      ▀▄▒▒▒▒▒▒▒▒▒▒▒░▒░▒░▒▄▒▒▒▒▌
        ▀▄▒▒▒▒▒▒▒▒▒▒▄▄▄▀▒▒▒▒▄▀
          ▀▄▄▄▄▄▄▀▀▀▒▒▒▒▒▄▄▀
             ▒▒▒▒▒▒▒▒▒▒▀▀

░░░░░░░  █░█ ▄▀█ █░░ █░░ █▀█ ░  ░░░░░░░
░░░░░░░  █▀█ █▀█ █▄▄ █▄▄ █▄█ █  ░░░░░░░
`);
