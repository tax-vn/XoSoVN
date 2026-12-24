import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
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

console.log('[XoSoVN Worker Build] Building Vite SPA bundle for root domain (/)...');
run('npm run build', {
  VITE_BASE_PATH: '/',
  VITE_API_BASE_URL: '',
});
