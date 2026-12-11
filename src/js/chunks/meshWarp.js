/// /////////////////////////////////////////////////////////////////
/// ///////////////////////// MESH WARP /////////////////////////////
/// /////////////////////////////////////////////////////////////////
//
// A grid of control points laid over the shape. After the control points
// move, every point of the shape is placed on a smooth Catmull-Rom surface
// through them:
// - the surface passes exactly through every control point
// - each control point only affects the cells around it
// - with a 1×1 grid (just the corners) it's a plain bilinear warp
//
// Speed: the spline weights for every point of the shape are computed once
// in bindMesh. While dragging, applyMesh only extends the control grid
// (a handful of points) and then takes a fixed 16-point weighted sum per
// shape point, with no allocation inside that loop.
//
// Same algorithm as the Warp It Figma plugin (src/utils/meshWarp.ts).

// Creates a grid of `cells` × `cells` cells over the rectangle
// (x, y, width, height), grown by `buffer` on every side so the control
// points don't sit on the shape's edges.
// Points are stored row by row, top-left first: (cols + 1) * (rows + 1).
export const createMesh = (x, y, width, height, cells, buffer = 0) => {
  const cols = Math.max(1, Math.round(cells));
  const rows = cols;
  const originX = x - buffer;
  const originY = y - buffer;
  const cellWidth = (width + buffer * 2) / cols;
  const cellHeight = (height + buffer * 2) / rows;

  const points = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      points.push([originX + c * cellWidth, originY + r * cellHeight]);
    }
  }

  return {
    cols,
    rows,
    points,
    originX,
    originY,
    cellWidth,
    cellHeight,
  };
};

// The unwarped position of every control point.
export const restingPoints = (mesh) => {
  const points = [];
  for (let r = 0; r <= mesh.rows; r++) {
    for (let c = 0; c <= mesh.cols; c++) {
      points.push([
        mesh.originX + c * mesh.cellWidth,
        mesh.originY + r * mesh.cellHeight,
      ]);
    }
  }
  return points;
};

/// /////////////////////////////////////////////////////////////////
/// //////////////////////// SPLINE MATH ////////////////////////////
/// /////////////////////////////////////////////////////////////////

// The control grid with one extra ring of points around it, so every cell
// has the 4×4 neighbours a Catmull-Rom patch needs. The extra points continue
// the edge linearly, so the curve keeps its direction at the border.
const extendGrid = (mesh) => {
  const { cols, rows, points } = mesh;
  const stride = cols + 3;
  const size = stride * (rows + 3);
  const xs = new Float64Array(size);
  const ys = new Float64Array(size);
  // Grid column c, row r (both from -1) lives at (r + 1) * stride + (c + 1).
  const at = (c, r) => (r + 1) * stride + (c + 1);

  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const p = points[r * (cols + 1) + c];
      xs[at(c, r)] = p[0];
      ys[at(c, r)] = p[1];
    }
    // Extra columns on the left and right of this row.
    xs[at(-1, r)] = 2 * xs[at(0, r)] - xs[at(1, r)];
    ys[at(-1, r)] = 2 * ys[at(0, r)] - ys[at(1, r)];
    xs[at(cols + 1, r)] = 2 * xs[at(cols, r)] - xs[at(cols - 1, r)];
    ys[at(cols + 1, r)] = 2 * ys[at(cols, r)] - ys[at(cols - 1, r)];
  }
  // Extra rows above and below, including the corners.
  for (let c = -1; c <= cols + 1; c++) {
    xs[at(c, -1)] = 2 * xs[at(c, 0)] - xs[at(c, 1)];
    ys[at(c, -1)] = 2 * ys[at(c, 0)] - ys[at(c, 1)];
    xs[at(c, rows + 1)] = 2 * xs[at(c, rows)] - xs[at(c, rows - 1)];
    ys[at(c, rows + 1)] = 2 * ys[at(c, rows)] - ys[at(c, rows - 1)];
  }

  return { stride, xs, ys };
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Which cell a grid position falls in, and the Catmull-Rom weights of the
// 4 neighbouring columns (a0..a3) and rows (b0..b3).
// Layout: [cell index in the extended grid, a0, a1, a2, a3, b0, b1, b2, b3]
const WEIGHTS_LENGTH = 9;

const splineWeights = (t, out, offset) => {
  const t2 = t * t;
  const t3 = t2 * t;
  out[offset] = 0.5 * (-t + 2 * t2 - t3);
  out[offset + 1] = 0.5 * (2 - 5 * t2 + 3 * t3);
  out[offset + 2] = 0.5 * (t + 4 * t2 - 3 * t3);
  out[offset + 3] = 0.5 * (-t2 + t3);
};

const cellWeights = (mesh, u, v, out) => {
  const c = clamp(Math.floor(u), 0, mesh.cols - 1);
  const r = clamp(Math.floor(v), 0, mesh.rows - 1);
  // Top-left of the 4×4 neighbourhood, column c - 1 and row r - 1, in the
  // extended grid.
  out[0] = r * (mesh.cols + 3) + c;
  splineWeights(u - c, out, 1);
  splineWeights(v - r, out, 5);
};

// Weighted sum of the 4×4 neighbourhood: one point on the surface.
const evaluate = (grid, w, offset, out) => {
  const { stride, xs, ys } = grid;
  let x = 0;
  let y = 0;
  let index = w[offset];
  for (let j = 0; j < 4; j++) {
    const b = w[offset + 5 + j];
    const a0 = w[offset + 1] * b;
    const a1 = w[offset + 2] * b;
    const a2 = w[offset + 3] * b;
    const a3 = w[offset + 4] * b;
    x += a0 * xs[index] + a1 * xs[index + 1] + a2 * xs[index + 2] + a3 * xs[index + 3];
    y += a0 * ys[index] + a1 * ys[index + 1] + a2 * ys[index + 2] + a3 * ys[index + 3];
    index += stride;
  }
  out[0] = x;
  out[1] = y;
};

/// /////////////////////////////////////////////////////////////////
/// ////////////////////// WARPING THE SVG //////////////////////////
/// /////////////////////////////////////////////////////////////////

// Run once on the unwarped shape: stores each point's cell and spline
// weights as extra coordinates, [x, y] -> [x, y, cell, a0..a3, b0..b3].
export const bindMesh = (warp, mesh) => {
  warp.transform(([x, y]) => {
    const weights = new Array(WEIGHTS_LENGTH);
    cellWeights(
      mesh,
      (x - mesh.originX) / mesh.cellWidth,
      (y - mesh.originY) / mesh.cellHeight,
      weights,
    );
    return [x, y, ...weights];
  });
};

// Moves every point of the shape onto the surface of the current mesh.
export const applyMesh = (warp, mesh) => {
  const grid = extendGrid(mesh);
  warp.transform((point) => {
    evaluate(grid, point, 2, point);
    return point;
  });
};

/// /////////////////////////////////////////////////////////////////
/// ////////////////////// MESH OUTLINES ////////////////////////////
/// /////////////////////////////////////////////////////////////////

const SAMPLES_PER_CELL = 12;

// Points along one grid line, following the warped surface.
const sampleLine = (mesh, grid, steps, position) => {
  const weights = new Array(WEIGHTS_LENGTH);
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const [u, v] = position(i);
    const point = [0, 0];
    cellWeights(mesh, u, v, weights);
    evaluate(grid, weights, 0, point);
    points.push(point);
  }
  return points;
};

const toPath = (points) => points
  .map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`)
  .join('');

// SVG path data for the warped grid lines: `outline` is the closed outer
// edge, `inner` the lines through the inner control points.
export const meshPaths = (mesh) => {
  const grid = extendGrid(mesh);
  const colSteps = mesh.cols * SAMPLES_PER_CELL;
  const rowSteps = mesh.rows * SAMPLES_PER_CELL;
  const row = (r) => sampleLine(mesh, grid, colSteps, (i) => [(i / colSteps) * mesh.cols, r]);
  const column = (c) => sampleLine(mesh, grid, rowSteps, (i) => [c, (i / rowSteps) * mesh.rows]);

  const outline = [
    ...row(0),
    ...column(mesh.cols).slice(1),
    ...row(mesh.rows).reverse().slice(1),
    ...column(0).reverse().slice(1),
  ];

  const inner = [];
  for (let r = 1; r < mesh.rows; r++) inner.push(toPath(row(r)));
  for (let c = 1; c < mesh.cols; c++) inner.push(toPath(column(c)));

  return { outline: `${toPath(outline)}Z`, inner: inner.join('') };
};
