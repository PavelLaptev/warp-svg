// warp.js turns every closepath (Z) into a plain line back to the start.
// The outline still looks closed, but its two ends meet with butt caps
// instead of a line join, so once a warp bends that point into a corner the
// stroke shows two cut ends there.
//
// Call closedSubpaths before `new Warp(svg)` changes the paths, then
// keepClosedPaths on the warp to put the Z back whenever it redraws.

const subpaths = (d) => (d || '').split(/(?=[Mm])/).filter((part) => part.trim());

// For each <path>, which of its subpaths end with Z.
export const closedSubpaths = (svg) => Array.from(svg.querySelectorAll('path'))
  .map((path) => subpaths(path.getAttribute('d')).map((part) => /[Zz]/.test(part)));

export const keepClosedPaths = (warp, closed) => {
  const update = warp.update.bind(warp);
  warp.update = () => {
    update();
    warp.paths.forEach(({ pathElement }, i) => {
      const flags = closed[i];
      if (!flags || !flags.some(Boolean)) return;
      const d = subpaths(pathElement.getAttribute('d'))
        .map((part, j) => (flags[j] ? `${part}Z` : part))
        .join('');
      pathElement.setAttribute('d', d);
    });
  };
  warp.update();
};
