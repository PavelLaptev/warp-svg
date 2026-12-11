# Warp SVG Online

![Repo Cover](https://raw.githubusercontent.com/PavelLaptev/warp-svg/master/src/images/web-preview.jpg)

## How to Use

A simple online tool that allows you to warp 🌀, bend, and distort SVG files.

### [🎥 WARP SVG In action](https://pavellaptev.me/warp-svg/)

You can use Figma online tool to prepare your SVG file.

### [📖 Tutorial](https://www.figma.com/file/RqhYd0CaFD2f9dvz0m360Z/Warp-SVG-Online?node-id=1%3A2)

## Development

Needs Node 18 or newer.

```bash
npm install
npm run dev     # serves http://localhost:3000 and rebuilds on change
npm run build   # production build into dist/ and index.html
npm run lint
```

GitHub Pages serves the `master` branch as it is, so commit the rebuilt `dist/` and `index.html` along with source changes.

### REFS
The warp is a Catmull-Rom grid mesh, the same as in the [Warp It](https://github.com/PavelLaptev/Figma-Warp) Figma plugin, applied with [Warp.js](https://github.com/benjamminf/warpjs).
