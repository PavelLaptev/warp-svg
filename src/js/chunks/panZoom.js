// Pan and zoom for the canvas, as in the Warp It Figma plugin:
// - pinch or ctrl/cmd + scroll zooms toward the pointer
// - plain scrolling pans
// - dragging empty canvas pans (holding Space pans from anywhere)
// - + and - zoom around the centre, 0 fits the drawing back in view
//
// `content` is centred in `wrapper` and transformed as
// translate(x, y) scale(scale) around its centre.

// The scale changes by e^(-deltaY * ZOOM_SPEED) per wheel event, so every
// step feels the same at any zoom level.
const ZOOM_SPEED = 0.01;
// A mouse wheel notch reports a much bigger delta than a pinch does; cap it
// so one notch zooms by about a quarter instead of jumping.
const MAX_ZOOM_DELTA = 30;
// One press of + or -.
const KEY_ZOOM_STEP = 1.25;
const MIN_SCALE = 0.05;
const MAX_SCALE = 40;
// Space kept around the drawing when it's fitted into view.
const FIT_MARGIN = 56;

// Controls that should keep their own pointer and wheel behaviour.
const UI_SELECTOR = '[data-no-pan], .actions, .switcher, .version';

const createPanZoom = ({
  wrapper,
  content,
  canPanAt = () => true,
  onChange = () => {},
  // Space covered by panels along each edge, in pixels, so fitting centres
  // the drawing in the part of the canvas that's still visible.
  getInsets = () => ({}),
}) => {
  // The latest view lives here so every event builds on the previous one;
  // the page is updated at most once per frame.
  let view = { x: 0, y: 0, scale: 1 };
  let frame = null;
  let spaceHeld = false;
  let panning = null;
  let fitted = null;

  const render = () => {
    frame = null;
    content.style.transform = `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    onChange(view.scale);
  };

  const update = (next) => {
    view = next(view);
    if (frame === null) frame = requestAnimationFrame(render);
  };

  const clampScale = (scale) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

  // Zooms so the content under (clientX, clientY) stays under it.
  const zoomAt = (factor, clientX, clientY) => {
    const box = wrapper.getBoundingClientRect();
    const centerX = box.left + box.width / 2;
    const centerY = box.top + box.height / 2;
    const px = (clientX === undefined ? centerX : clientX) - centerX;
    const py = (clientY === undefined ? centerY : clientY) - centerY;

    update((current) => {
      const scale = clampScale(current.scale * factor);
      const ratio = scale / current.scale;
      return {
        scale,
        x: px - (px - current.x) * ratio,
        y: py - (py - current.y) * ratio,
      };
    });
  };

  // Centres a drawing of this size in the visible canvas. Big drawings
  // shrink to fit; small ones grow to a comfortable size.
  const fit = (width, height) => {
    fitted = [width, height];
    const box = wrapper.getBoundingClientRect();
    const {
      top = 0, right = 0, bottom = 0, left = 0,
    } = getInsets();
    const fitScale = Math.min(
      (box.width - left - right - FIT_MARGIN * 2) / width,
      (box.height - top - bottom - FIT_MARGIN * 2) / height,
    );
    const comfortable = Math.max(1, 400 / Math.max(width, height));
    const scale = clampScale(Math.max(0.1, Math.min(fitScale, comfortable)));
    update(() => ({ x: (left - right) / 2, y: (top - bottom) / 2, scale }));
  };

  // WHEEL. Not passive, so pinching doesn't zoom the whole page.
  wrapper.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const delta = Math.max(-MAX_ZOOM_DELTA, Math.min(MAX_ZOOM_DELTA, e.deltaY));
      zoomAt(Math.exp(-delta * ZOOM_SPEED), e.clientX, e.clientY);
    } else {
      update((current) => ({
        ...current,
        x: current.x - e.deltaX,
        y: current.y - e.deltaY,
      }));
    }
  }, { passive: false });

  // DRAG TO PAN
  const isPannableAt = (e) => !e.target.closest(UI_SELECTOR)
    && (spaceHeld || canPanAt(e.clientX, e.clientY));

  const setCursor = (e) => {
    if (panning) {
      wrapper.style.cursor = 'grabbing';
    } else if (e && !e.target.closest(UI_SELECTOR)) {
      wrapper.style.cursor = isPannableAt(e) ? 'grab' : '';
    } else {
      wrapper.style.cursor = spaceHeld ? 'grab' : '';
    }
  };

  wrapper.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !isPannableAt(e)) return;
    e.preventDefault();
    panning = { id: e.pointerId, x: e.clientX, y: e.clientY };
    wrapper.setPointerCapture(e.pointerId);
    setCursor(e);
  });

  wrapper.addEventListener('pointermove', (e) => {
    if (!panning || e.pointerId !== panning.id) {
      setCursor(e);
      return;
    }
    const dx = e.clientX - panning.x;
    const dy = e.clientY - panning.y;
    panning.x = e.clientX;
    panning.y = e.clientY;
    if (dx || dy) {
      update((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
    }
  });

  const endPan = (e) => {
    if (!panning || e.pointerId !== panning.id) return;
    panning = null;
    setCursor(e);
  };
  wrapper.addEventListener('pointerup', endPan);
  wrapper.addEventListener('pointercancel', endPan);

  // KEYS
  const isTyping = (e) => e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]');

  document.addEventListener('keydown', (e) => {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') {
      e.preventDefault();
      spaceHeld = true;
      setCursor();
    } else if (e.key === '=' || e.key === '+') {
      zoomAt(KEY_ZOOM_STEP);
    } else if (e.key === '-' || e.key === '_') {
      zoomAt(1 / KEY_ZOOM_STEP);
    } else if (e.key === '0' && fitted) {
      fit(...fitted);
    }
  });

  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      spaceHeld = false;
      setCursor();
    }
  });

  render();

  return { fit, getScale: () => view.scale };
};

export default createPanZoom;
