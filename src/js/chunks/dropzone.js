// Opens SVG files dropped on the page or picked with the Load SVG button,
// and calls onFile(text, fileName).
const dropZone = (onFile) => {
  const loadBtn = document.getElementById('load-svg-btn');
  const loadInput = document.getElementById('load-svg-input');
  const preview = document.querySelector('.dropzone-preview');

  const open = (file) => {
    if (!file) return;
    file.text().then((text) => onFile(text, file.name));
  };

  // dragenter and dragleave also fire when moving between child elements,
  // so count them instead of toggling, which made the overlay flicker.
  let depth = 0;
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  const hidePreview = () => {
    depth = 0;
    preview.classList.remove('show');
  };

  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth += 1;
    preview.classList.add('show');
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) preview.classList.remove('show');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('dragstart', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    hidePreview();
    open(e.dataTransfer.files[0]);
  });

  loadBtn.addEventListener('click', () => loadInput.click());
  loadInput.addEventListener('change', () => {
    open(loadInput.files[0]);
    // Lets the same file be picked again.
    loadInput.value = '';
  });
};

export default dropZone;
