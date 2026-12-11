// The How to use and Settings panels. Their open/closed state is
// remembered between visits; both start closed.
const STORAGE_KEY = 'warp-svg.panels';
const DEFAULTS = { info: false, settings: false };

const loadState = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY)) };
  } catch (err) {
    return { ...DEFAULTS };
  }
};

const saveState = (state) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    // Private mode or storage disabled: panels just won't be remembered.
  }
};

const toggleControls = () => {
  const panels = {
    info: {
      button: document.getElementById('show-info'),
      block: document.getElementById('info-block'),
    },
    settings: {
      button: document.getElementById('show-settings'),
      block: document.getElementById('settings-block'),
    },
  };
  const state = loadState();

  const show = (name, open) => {
    const { button, block } = panels[name];
    state[name] = open;
    button.classList.toggle('active', open);
    button.setAttribute('aria-pressed', open);
    block.classList.toggle('hide', !open);
  };

  Object.entries(panels).forEach(([name, { button, block }]) => {
    show(name, state[name]);
    const toggle = () => {
      show(name, !state[name]);
      saveState(state);
    };
    button.addEventListener('click', toggle);
    block.querySelector('.close-btn').addEventListener('click', toggle);
  });
};

export default toggleControls;
