import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');
const distDir = path.resolve(process.cwd(), 'dist');
const assetsDir = path.join(distDir, 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

fs.copyFileSync(
  path.resolve(process.cwd(), 'index.html'),
  path.join(distDir, 'index.html')
);

const swSrc = path.resolve(process.cwd(), 'public', 'sw.js');
if (fs.existsSync(swSrc)) {
  fs.copyFileSync(swSrc, path.join(distDir, 'sw.js'));
}

const options = {
  entryPoints: [path.resolve(process.cwd(), 'src/main.tsx')],
  bundle: true,
  outfile: path.join(assetsDir, 'app.js'),
  format: 'esm',
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch,
  define: {
    'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production'),
  },
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log('[esbuild] watching src/ for changes...');
} else {
  await esbuild.build(options);
  console.log('[esbuild] built dist/assets/app.js');
}
