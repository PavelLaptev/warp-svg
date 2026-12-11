// Builds the site into dist/ and writes the root index.html that GitHub Pages
// serves:
//   dist/js/app.js    - the app
//   dist/css/app.css  - styles, with small images inlined
//   dist/images/      - favicons and the social preview image
//   index.html        - src/index.html with the CSS and JS linked
//
// Usage:
//   node scripts/build.mjs          production build
//   node scripts/build.mjs --watch  rebuild on change and serve on :3000
import * as esbuild from 'esbuild';
import * as sass from 'sass';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist');
const watch = process.argv.includes('--watch');
const { version } = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
);

// Compiles .scss with Dart Sass, then lets esbuild resolve its url()s.
const scss = {
  name: 'scss',
  setup(build) {
    build.onLoad({ filter: /\.scss$/ }, (args) => {
      const result = sass.compile(args.path, {
        loadPaths: [path.dirname(args.path)],
        silenceDeprecations: ['import', 'global-builtin', 'color-functions'],
      });
      return {
        contents: result.css,
        loader: 'css',
        resolveDir: path.dirname(args.path),
        watchFiles: result.loadedUrls.map((url) => fileURLToPath(url)),
      };
    });
  },
};

// A short hash of a built file, so browsers fetch the new one after a deploy.
const hashOf = (file) => crypto
  .createHash('sha1')
  .update(fs.readFileSync(file))
  .digest('hex')
  .slice(0, 8);

const writeIndexHtml = () => {
  const css = path.join(outDir, 'css/app.css');
  const js = path.join(outDir, 'js/app.js');
  if (!fs.existsSync(css) || !fs.existsSync(js)) return;
  const template = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  const html = template
    .replace(
      '</head>',
      `  <link href="dist/css/app.css?v=${hashOf(css)}" rel="stylesheet">\n</head>`,
    )
    .replace(
      '</body>',
      `  <script src="dist/js/app.js?v=${hashOf(js)}"></script>\n</body>`,
    );
  fs.writeFileSync(path.join(root, 'index.html'), html);
};

const afterBuild = {
  name: 'after-build',
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length) return;
      writeIndexHtml();
      if (watch) console.log(`rebuilt ${new Date().toLocaleTimeString()}`);
    });
  },
};

const common = {
  absWorkingDir: root,
  bundle: true,
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  target: ['chrome100', 'firefox100', 'safari15'],
  logLevel: 'warning',
};

const jsOptions = {
  ...common,
  entryPoints: ['src/js/index.js'],
  outfile: path.join(outDir, 'js/app.js'),
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [afterBuild],
};

const cssOptions = {
  ...common,
  entryPoints: ['src/scss/styles.scss'],
  outfile: path.join(outDir, 'css/app.css'),
  // Fonts load from Google Fonts at runtime.
  external: ['https://*'],
  loader: { '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl' },
  plugins: [scss, afterBuild],
};

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.cpSync(path.join(root, 'src/images'), path.join(outDir, 'images'), {
  recursive: true,
});

if (watch) {
  const contexts = await Promise.all([
    esbuild.context(jsOptions),
    esbuild.context(cssOptions),
  ]);
  await Promise.all(contexts.map((ctx) => ctx.watch()));
  const { port } = await contexts[0].serve({ servedir: root, port: 3000 });
  console.log(`serving http://localhost:${port}, watching for changes...`);
} else {
  await Promise.all([esbuild.build(jsOptions), esbuild.build(cssOptions)]);
  console.log('built dist/ and index.html');
}
