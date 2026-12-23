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

// Clear stale JS bundles/chunks without touching app.css (written by Tailwind watch)
for (const entry of fs.readdirSync(assetsDir)) {
  if (entry.endsWith('.js') || entry.endsWith('.js.map')) {
    fs.rmSync(path.join(assetsDir, entry), { force: true });
  }
}

const options = {
  entryPoints: { app: path.resolve(process.cwd(), 'src/main.tsx') },
  bundle: true,
  outdir: assetsDir,
  splitting: true,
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
