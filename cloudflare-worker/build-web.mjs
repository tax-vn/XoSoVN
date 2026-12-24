import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const rootDist = path.join(repoRoot, 'dist');
const workerWebDist = path.join(__dirname, 'web-dist');
const viteBin = path.join(repoRoot, 'node_modules', '.bin', 'vite');

function run(cmd, extraEnv = {}) {
  execSync(cmd, {
    cwd: repoRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      ...extraEnv,
    },
  });
}

if (!fs.existsSync(viteBin)) {
  console.log('[XoSoVN Worker Build] Installing root frontend dependencies...');
  run('npm install --legacy-peer-deps --no-audit --no-fund');
}

console.log('[XoSoVN Worker Build] Building Vite SPA bundle for https://xoso.dulieu.top ...');
run('npm run build', {
  VITE_BASE_PATH: '/',
  VITE_API_BASE_URL: '',
});

if (!fs.existsSync(path.join(rootDist, 'index.html'))) {
  throw new Error('[XoSoVN Worker Build] Missing dist/index.html after Vite build.');
}

// Copy built static web bundle into ./web-dist inside cloudflare-worker/
fs.rmSync(workerWebDist, { recursive: true, force: true });
fs.mkdirSync(workerWebDist, { recursive: true });
fs.cpSync(rootDist, workerWebDist, {
  recursive: true,
  filter: (src) => {
    const rel = path.relative(rootDist, src).replace(/\\/g, '/');
    if (rel === 'assets/aistudio' || rel.startsWith('assets/aistudio/')) return false;
    return true;
  },
});

console.log('[XoSoVN Worker Build] Ready: cloudflare-worker/web-dist populated with index.html');
