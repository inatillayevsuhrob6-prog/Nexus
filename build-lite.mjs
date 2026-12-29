import crypto from 'crypto';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(rootDir, 'dist');
const assetsDir = path.join(distDir, 'assets');
const step = process.argv[2] || 'all';

function collectFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'assets' || entry.name === 'node_modules') continue;
      collectFiles(fullPath, out);
    } else if (/\.(tsx|ts|jsx|js|html)$/.test(entry.name)) {
      out.push(fullPath);
    }
  }
  return out;
}

async function runJsStep() {
  const esbuild = await import('esbuild');
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(assetsDir, { recursive: true });

  const result = await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/main.tsx')],
    bundle: true,
    format: 'esm',
    minify: true,
    treeShaking: true,
    jsx: 'automatic',
    target: ['es2020'],
    metafile: true,
    loader: {
      '.jpg': 'file',
      '.jpeg': 'file',
      '.png': 'file',
      '.gif': 'file',
      '.svg': 'file',
      '.webp': 'file',
      '.woff': 'file',
      '.woff2': 'file',
      '.css': 'empty',
    },
    outdir: distDir,
    entryNames: 'assets/index-[hash]',
    assetNames: 'assets/[name]-[hash]',
    publicPath: '/',
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
  });

  const outputs = Object.keys(result.metafile.outputs);
  const jsOut = outputs.find((p) => p.endsWith('.js') && p.includes('assets/index-'));
  if (!jsOut) {
    throw new Error('JS bundle output not found.');
  }
  const jsRel = '/' + path.relative(distDir, path.resolve(rootDir, jsOut)).replace(/\\/g, '/');
  fs.writeFileSync(path.join(distDir, '.js-entry'), jsRel, 'utf8');
  console.log(`[1/4] JS tayyor: ${jsRel}`);
}

async function runCssStep() {
  const [{ compile }, esbuild] = await Promise.all([
    import('@tailwindcss/node'),
    import('esbuild'),
  ]);

  const files = [path.join(rootDir, 'index.html'), ...collectFiles(path.join(rootDir, 'src'))];
  const candidates = new Set();
  const tokenRe = /[^\s"'`<>\{\}\(\),;]+/g;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    let match;
    while ((match = tokenRe.exec(content))) {
      const token = match[0];
      if (token.length <= 96 && !token.includes('//')) {
        candidates.add(token);
      }
    }
  }

  const inputCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
  const compiled = await compile(inputCss, {
    base: rootDir,
    onDependency() {},
  });
  const rawCss = compiled.build(Array.from(candidates));
  const minified = await esbuild.transform(rawCss, {
    loader: 'css',
    minify: true,
    target: ['es2020'],
  });

  const hash = crypto.createHash('sha256').update(minified.code).digest('hex').slice(0, 8);
  const cssName = `index-${hash}.css`;
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(path.join(assetsDir, cssName), minified.code, 'utf8');
  fs.writeFileSync(path.join(distDir, '.css-entry'), `/assets/${cssName}`, 'utf8');
  console.log(`[2/4] CSS tayyor: /assets/${cssName} (${(minified.code.length / 1024).toFixed(1)} KB)`);
}

function runHtmlStep() {
  const jsEntryPath = path.join(distDir, '.js-entry');
  const cssEntryPath = path.join(distDir, '.css-entry');
  if (!fs.existsSync(jsEntryPath) || !fs.existsSync(cssEntryPath)) {
    throw new Error('JS yoki CSS build entry topilmadi.');
  }
  const jsEntry = fs.readFileSync(jsEntryPath, 'utf8').trim();
  const cssEntry = fs.readFileSync(cssEntryPath, 'utf8').trim();

  const publicDir = path.join(rootDir, 'public');
  if (fs.existsSync(publicDir)) {
    fs.cpSync(publicDir, distDir, {
      recursive: true,
      force: true,
      filter: (src) => !src.split(path.sep).includes('aistudio'),
    });
  }

  const srcAssets = path.join(rootDir, 'src/assets');
  if (fs.existsSync(srcAssets)) {
    fs.cpSync(srcAssets, path.join(distDir, 'src/assets'), {
      recursive: true,
      force: true,
    });
  }

  let html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  html = html.replace(
    /<script\s+type="module"\s+src="\/src\/main\.tsx"\s*><\/script>/i,
    ''
  );
  const tags =
    `    <script type="module" crossorigin src="${jsEntry}"></script>\n` +
    `    <link rel="stylesheet" crossorigin href="${cssEntry}">\n  </head>`;
  html = html.replace(/<\/head>/i, tags);

  fs.writeFileSync(path.join(distDir, 'index.html'), html, 'utf8');
  fs.rmSync(jsEntryPath, { force: true });
  fs.rmSync(cssEntryPath, { force: true });
  console.log('[3/4] HTML va rasmlar tayyor: dist/index.html');
}

async function runServerStep() {
  const esbuild = await import('esbuild');
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: path.join(rootDir, 'server.mjs'),
  });
  console.log('[4/4] Server tayyor: server.mjs');
}

function runAll() {
  const self = fileURLToPath(import.meta.url);
  const lowMemEnv = {
    ...process.env,
    RAYON_NUM_THREADS: '1',
    TOKIO_WORKER_THREADS: '1',
    UV_THREADPOOL_SIZE: '1',
    GOMAXPROCS: '1',
    NODE_OPTIONS: '--max-old-space-size=160',
  };
  for (const phase of ['js', 'css', 'html', 'server']) {
    execFileSync(process.execPath, [self, phase], {
      cwd: rootDir,
      env: lowMemEnv,
      stdio: 'inherit',
    });
  }
  console.log('TAYYOR! Frontend (dist/) va Server (server.mjs) yangilandi. Alwaysdata panelidan Restart bosing.');
}

if (step === 'js') {
  await runJsStep();
} else if (step === 'css') {
  await runCssStep();
} else if (step === 'html') {
  runHtmlStep();
} else if (step === 'server') {
  await runServerStep();
} else {
  runAll();
}
