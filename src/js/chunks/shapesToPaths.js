// Replaces basic shapes with equivalent <path> elements before warp.js
// sees them. warp.js has its own conversion, but it leaves circles,
// ellipses and rects open (no closing Z), so once a warp bends the seam
// into a corner the stroke shows two cut ends there; and it crashes on
// <polygon>. (warp.js also drops every Z; see keepClosedPaths.js.)

const SVG_NS = 'http://www.w3.org/2000/svg';

const num = (el, name, fallback = 0) => {
  const value = parseFloat(el.getAttribute(name));
  return Number.isFinite(value) ? value : fallback;
};

const pointList = (el) => {
  const numbers = (el.getAttribute('points') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter(Number.isFinite);
  const points = [];
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    points.push(`${numbers[i]} ${numbers[i + 1]}`);
  }
  return points;
};

const ellipsePath = (cx, cy, rx, ry) => {
  if (rx <= 0 || ry <= 0) return null;
  return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
};

const rectPath = (el) => {
  const x = num(el, 'x');
  const y = num(el, 'y');
  const width = num(el, 'width');
  const height = num(el, 'height');
  if (width <= 0 || height <= 0) return null;

  // A missing radius takes the other one's value; both fit inside the rect.
  let rx = el.hasAttribute('rx') ? num(el, 'rx') : null;
  let ry = el.hasAttribute('ry') ? num(el, 'ry') : null;
  if (rx === null) rx = ry ?? 0;
  if (ry === null) ry = rx;
  rx = Math.min(Math.max(rx, 0), width / 2);
  ry = Math.min(Math.max(ry, 0), height / 2);

  if (!rx || !ry) {
    return `M${x} ${y}H${x + width}V${y + height}H${x}Z`;
  }
  const arc = (toX, toY) => `A${rx} ${ry} 0 0 1 ${toX} ${toY}`;
  return [
    `M${x + rx} ${y}`,
    `H${x + width - rx}`, arc(x + width, y + ry),
    `V${y + height - ry}`, arc(x + width - rx, y + height),
    `H${x + rx}`, arc(x, y + height - ry),
    `V${y + ry}`, arc(x + rx, y),
    'Z',
  ].join('');
};

const SHAPES = {
  rect: { attributes: ['x', 'y', 'width', 'height', 'rx', 'ry'], toPath: rectPath },
  circle: {
    attributes: ['cx', 'cy', 'r'],
    toPath: (el) => ellipsePath(num(el, 'cx'), num(el, 'cy'), num(el, 'r'), num(el, 'r')),
  },
  ellipse: {
    attributes: ['cx', 'cy', 'rx', 'ry'],
    toPath: (el) => ellipsePath(num(el, 'cx'), num(el, 'cy'), num(el, 'rx'), num(el, 'ry')),
  },
  line: {
    attributes: ['x1', 'y1', 'x2', 'y2'],
    toPath: (el) => `M${num(el, 'x1')} ${num(el, 'y1')}L${num(el, 'x2')} ${num(el, 'y2')}`,
  },
  polyline: {
    attributes: ['points'],
    toPath: (el) => {
      const points = pointList(el);
      return points.length > 1 ? `M${points.join('L')}` : null;
    },
  },
  polygon: {
    attributes: ['points'],
    toPath: (el) => {
      const points = pointList(el);
      return points.length > 1 ? `M${points.join('L')}Z` : null;
    },
  },
};

const shapesToPaths = (svg) => {
  svg.querySelectorAll(Object.keys(SHAPES).join(',')).forEach((shape) => {
    const { attributes, toPath } = SHAPES[shape.localName];
    // Percentages depend on the viewport; leave those shapes to warp.js.
    if (attributes.some((name) => (shape.getAttribute(name) || '').includes('%'))) return;
    const d = toPath(shape);
    // A shape with no size draws nothing; drop it so warp.js skips it too.
    if (!d) {
      shape.remove();
      return;
    }
    const path = document.createElementNS(SVG_NS, 'path');
    Array.from(shape.attributes).forEach(({ name, value }) => {
      if (!attributes.includes(name)) path.setAttribute(name, value);
    });
    path.setAttribute('d', d);
    path.replaceChildren(...shape.childNodes);
    shape.replaceWith(path);
  });
};

export default shapesToPaths;
