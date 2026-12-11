const loader = () => {
  window.addEventListener('load', () => {
    document.getElementById('app').style.opacity = 1;
    document.getElementById('loader').style.display = 'none';
  });
};

export default loader;
