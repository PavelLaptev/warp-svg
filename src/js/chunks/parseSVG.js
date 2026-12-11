// Reads an SVG file's text and works out the box the warp should cover.
//
// Returns { root, viewBox: { x, y, width, height }, width, height }:
// - root is the parsed <svg> element (not in the page)
// - viewBox is in the SVG's own units, which is what warp.js moves
// - width and height are its size on screen, in CSS pixels
//
// Throws if the text isn't an SVG.

const SVG_NS = 'http://www.w3.org/2000/svg';

// CSS pixels per unit for absolute lengths.
const UNITS = {
  '': 1,
  px: 1,
  pt: 96 / 72,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
};

// "120", "120px", "90.5pt" -> pixels. Percentages and em -> null, since
// they depend on where the SVG is placed.
const parseLength = (value) => {
  if (!value) return null;
  const match = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(value);
  if (!match) return null;
  const factor = UNITS[match[2].toLowerCase()];
  const length = Number(match[1]) * factor;
  return factor && length > 0 ? length : null;
};

const parseViewBox = (value) => {
  if (!value) return null;
  const numbers = value.trim().split(/[\s,]+/).map(Number);
  if (numbers.length !== 4 || numbers.some((n) => !Number.isFinite(n))) return null;
  const [x, y, width, height] = numbers;
  return width > 0 && height > 0 ? {
    x, y, width, height,
  } : null;
};

// With no viewBox and no size, measure what's drawn.
const measureContent = (root) => {
  const probe = document.createElementNS(SVG_NS, 'svg');
  probe.setAttribute('style', 'position:absolute;visibility:hidden;width:0;height:0;overflow:hidden');
  root.childNodes.forEach((node) => probe.appendChild(document.importNode(node, true)));
  document.body.appendChild(probe);
  try {
    const box = probe.getBBox();
    return box.width > 0 && box.height > 0 ? box : null;
  } finally {
    probe.remove();
  }
};

const parseSVG = (text) => {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (doc.querySelector('parsererror') || root.namespaceURI !== SVG_NS || root.localName !== 'svg') {
    throw new Error('Not an SVG file');
  }

  let width = parseLength(root.getAttribute('width'));
  let height = parseLength(root.getAttribute('height'));
  let viewBox = parseViewBox(root.getAttribute('viewBox'));

  if (!viewBox) {
    if (width && height) {
      viewBox = {
        x: 0, y: 0, width, height,
      };
    } else {
      const box = measureContent(root);
      viewBox = box ? {
        x: box.x, y: box.y, width: box.width, height: box.height,
      } : {
        x: 0, y: 0, width: 500, height: 500,
      };
    }
  }

  if (!width && !height) {
    ({ width, height } = viewBox);
  } else if (!width) {
    width = (height * viewBox.width) / viewBox.height;
  } else if (!height) {
    height = (width * viewBox.height) / viewBox.width;
  }

  return {
    root, viewBox, width, height,
  };
};

export default parseSVG;
