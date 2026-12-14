#!/usr/bin/env node
/**
 * OmniTerm Cross-Platform Build & Packaging Script
 *
 * Usage:
 *   node scripts/build-all.mjs                      # Build installer for current OS
 *   node scripts/build-all.mjs --target=all         # Build for Windows, Linux, and macOS (where supported)
 *   node scripts/build-all.mjs --target=win         # Build Windows NSIS + Portable (.exe)
 *   node scripts/build-all.mjs --target=linux       # Build Linux AppImage + .deb
 *   node scripts/build-all.mjs --target=mac         # Build macOS .dmg + .zip (requires macOS host)
 *   node scripts/build-all.mjs --dir                # Build unpacked directory only (fast smoke test)
 *   node scripts/build-all.mjs --skip-tests         # Skip unit tests
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { ensureIcons } from './generate-icons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';

const args = process.argv.slice(2);
const targetArg = (
  args.find((a) => a.startsWith('--target='))?.split('=')[1] || 'current'
).toLowerCase();
const skipTests = args.includes('--skip-tests');
const dirOnly = args.includes('--dir');

const npmBin = isWin ? 'npm.cmd' : 'npm';
const npxBin = isWin ? 'npx.cmd' : 'npx';

let cachedSupportsSystemCa = null;

function supportsSystemCaOption() {
  if (cachedSupportsSystemCa !== null) return cachedSupportsSystemCa;
  if (process.env.CI === 'true') {
    cachedSupportsSystemCa = false;
    return false;
  }
  const probe = spawnSync(process.execPath, ['-e', 'process.exit(0)'], {
    env: { ...process.env, NODE_OPTIONS: '--use-system-ca' },
    stdio: 'ignore',
  });
  cachedSupportsSystemCa = probe.status === 0;
  return cachedSupportsSystemCa;
}

function buildEnv() {
  const env = { ...process.env };
  // Use OS system CA store locally when supported so corporate SSL proxies don't block downloads
  if (supportsSystemCaOption()) {
    const existing = env.NODE_OPTIONS || '';
    if (!existing.includes('--use-system-ca')) {
      env.NODE_OPTIONS = `${existing} --use-system-ca`.trim();
    }
  }
  return env;
}

function runStep(title, cmd, cmdArgs) {
  console.log(`\n\x1b[36m===> ${title}\x1b[0m`);
  const res = spawnSync(cmd, cmdArgs, {
    cwd: rootDir,
    stdio: 'inherit',
    env: buildEnv(),
    shell: isWin,
  });
  if (res.status !== 0) {
    console.error(`\n\x1b[31m[ERROR] Step failed: ${title} (exit code ${res.status})\x1b[0m`);
    process.exit(res.status || 1);
  }
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function listReleaseArtifacts() {
  const releaseDir = path.join(rootDir, 'release');
  if (!fs.existsSync(releaseDir)) return;

  console.log('\n\x1b[32m=== Generated artifacts in release/ ===\x1b[0m');
  const entries = fs.readdirSync(releaseDir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(releaseDir, entry.name);
    if (entry.isDirectory()) {
      console.log(`  [DIR]  release/${entry.name}/`);
    } else {
      const stat = fs.statSync(full);
      console.log(`  [FILE] release/${entry.name}  (${formatBytes(stat.size)})`);
    }
  }
}

function resolveTargets(requested) {
  if (requested === 'current') {
    if (process.platform === 'win32') return ['win'];
    if (process.platform === 'darwin') return ['mac'];
    return ['linux'];
  }
  if (requested === 'all') {
    return ['win', 'linux', 'mac'];
  }
  const split = requested
    .split(',')
    .map((s) => s.trim())
    .filter((s) => ['win', 'linux', 'mac'].includes(s));
  if (split.length === 0) {
    console.error(`Unknown --target="${requested}". Use: current | win | linux | mac | all`);
    process.exit(1);
  }
  return split;
}

console.log('\x1b[1mOmniTerm Cross-Platform Release Builder\x1b[0m');
console.log(`Host OS: ${process.platform} (${process.arch}) | Node: ${process.version}`);

// 1. Generate icons if missing or refresh them
console.log('\n\x1b[36m===> Ensuring OmniTerm app icons (PNG + ICO)\x1b[0m');
const icons = ensureIcons();
console.log(`  PNG: ${path.relative(rootDir, icons.pngPath)}`);
console.log(`  ICO: ${path.relative(rootDir, icons.icoPath)}`);

// 2. Strict TypeScript check + Unit tests
runStep('TypeScript strict check (renderer)', npxBin, ['tsc', '--noEmit']);
if (!skipTests) {
  runStep('Running unit test suite (vitest)', npmBin, ['test']);
}

// 3. Production build (Vite renderer + Electron main/preload)
runStep('Building renderer & Electron main process', npmBin, ['run', 'build']);

// 4. Package with electron-builder
const targets = resolveTargets(targetArg);

if (dirOnly) {
  runStep('Packaging unpacked directory (--dir)', npxBin, [
    'electron-builder',
    '--dir',
    '--config',
    'electron-builder.yml',
  ]);
  listReleaseArtifacts();
  process.exit(0);
}

for (const target of targets) {
  if (target === 'mac' && process.platform !== 'darwin') {
    console.warn(
      '\n\x1b[33m[SKIP macOS] Building native macOS .dmg/.app with node-pty requires a macOS host (or the included .github/workflows/release.yml GitHub Actions matrix).\x1b[0m'
    );
    continue;
  }

  if (target === 'linux' && process.platform === 'win32') {
    console.warn(
      '\n\x1b[33m[NOTE Linux on Windows] Native addon node-pty requires a Linux build host (WSL, Docker, or .github/workflows/release.yml) for guaranteed Linux ABI binaries.\x1b[0m'
    );
    console.warn(
      '\x1b[33mSkipping native Linux packaging on Windows host. Run "./build-all.sh --target=linux" inside WSL/Linux or push a git tag v* to GitHub Actions.\x1b[0m'
    );
    continue;
  }

  const flag = target === 'win' ? '--win' : target === 'mac' ? '--mac' : '--linux';
  runStep(`Packaging OmniTerm for ${target.toUpperCase()}`, npxBin, [
    'electron-builder',
    flag,
    '--publish',
    'never',
    '--config',
    'electron-builder.yml',
  ]);
}

listReleaseArtifacts();
console.log('\n\x1b[32mDone!\x1b[0m');
