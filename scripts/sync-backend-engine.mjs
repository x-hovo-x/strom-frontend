import {copyFileSync, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const frontendSource = resolve(frontendRoot, 'src');
const backendEngine = resolve(frontendRoot, '../backend/src/main/resources/game-engine');
const requiredFiles = [
  'physics/solver.js',
  'game/home.js',
  'game/home-model.js',
  'game/state.js',
  'game/catalog.js',
  'game/catalog.json',
  'game/campaign.js',
  'game/campaign.json',
  'game/campaign.v1.json',
  'game/learning-hints.json',
  'game/content-review.json',
];
const checkOnly = process.argv.includes('--check');

const missingFiles = requiredFiles.filter(path => !existsSync(resolve(frontendSource, path)));
if (missingFiles.length > 0) {
  console.error(`Cannot export backend game engine; missing frontend files:\n${missingFiles.map(path => `  - ${path}`).join('\n')}`);
  process.exitCode = 1;
} else if (checkOnly) {
  const staleFiles = requiredFiles.filter(path => {
    const source = resolve(frontendSource, path);
    const exported = resolve(backendEngine, path);
    return !existsSync(exported) || !readFileSync(source).equals(readFileSync(exported));
  });
  if (staleFiles.length > 0) {
    console.error(`Backend game engine resources are missing or stale:\n${staleFiles.map(path => `  - ${path}`).join('\n')}\nRun: npm run sync:backend-engine`);
    process.exitCode = 1;
  } else {
    console.log(`Backend game engine resources are current (${requiredFiles.length} files).`);
  }
} else {
  for (const path of requiredFiles) {
    const destination = resolve(backendEngine, path);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(resolve(frontendSource, path), destination);
  }
  console.log(`Exported ${requiredFiles.length} backend game engine resources.`);
}