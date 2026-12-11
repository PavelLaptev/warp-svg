import downloadAsFile from './downloadAsFile';

// The widest stroke in the drawing, so the exported box doesn't cut
// strokes in half at its edges.
const maxStrokeWidth = (svg) => {
  let max = 0;
  svg.querySelectorAll('path').forEach((path) => {
    const style = getComputedStyle(path);
    if (style.stroke && style.stroke !== 'none') {
      max = Math.max(max, parseFloat(style.strokeWidth) || 0);
    }
  });
  return max;
};

// Serializes the warped SVG. Warps often push the shape outside the
// original canvas, so the viewBox grows to fit it (it never shrinks), and
// width and height grow by the same amount.
export const serializeResult = (svgElement, source) => {
  const { viewBox: vb } = source;
  const box = svgElement.getBBox();
  const pad = maxStrokeWidth(svgElement) / 2;

  const minX = Math.min(vb.x, box.x - pad);
  const minY = Math.min(vb.y, box.y - pad);
  const maxX = Math.max(vb.x + vb.width, box.x + box.width + pad);
  const maxY = Math.max(vb.y + vb.height, box.y + box.height + pad);
  const round = (n) => Number(n.toFixed(3));

  const clone = svgElement.cloneNode(true);
  clone.removeAttribute('id');
  clone.setAttribute('viewBox', [minX, minY, maxX - minX, maxY - minY].map(round).join(' '));
  clone.setAttribute('width', round(((maxX - minX) * source.width) / vb.width));
  clone.setAttribute('height', round(((maxY - minY) * source.height) / vb.height));

  return new XMLSerializer().serializeToString(clone);
};

const saveResult = (btn, svgElement, getSource) => {
  btn.addEventListener('click', () => {
    const source = getSource();
    const name = source.name ? source.name.replace(/\.svg$/i, '') : 'warped';
    downloadAsFile(
      serializeResult(svgElement, source),
      `${name}-warped.svg`,
      'image/svg+xml',
    );
  });
};

export default saveResult;
