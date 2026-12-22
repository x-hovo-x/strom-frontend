import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const frontendSource = resolve(frontendRoot, 'src');
const backendEngine = resolve(frontendRoot, '../backend/src/main/resources/game-engine');
const requiredFiles = [
  'game/catalog.json',
  'game/campaign.json',
  'game/campaign.v1.json',
  'game/learning-hints.json',
  'game/content-review.json',
];
const retiredFiles = [
  'physics/solver.js',
  'game/circuit-validation.js',
  'game/home-model.js',
  'game/catalog.js',
  'game/campaign.js',
  'game/home.js',
  'game/state.js',
];
const checkOnly = process.argv.includes('--check');

function listFiles(directory, parent = '') {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
    const relativePath = parent ? `${parent}/${entry.name}` : entry.name;
    const fullPath = resolve(directory, entry.name);
    return entry.isDirectory() ? listFiles(fullPath, relativePath) : [relativePath];
  });
}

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
  const unexpectedFiles = listFiles(backendEngine).filter(path => !requiredFiles.includes(path));
  if (staleFiles.length > 0 || unexpectedFiles.length > 0) {
    console.error(`Backend game engine resources are missing, stale, or unnecessary:\n${[...staleFiles, ...unexpectedFiles].map(path => `  - ${path}`).join('\n')}\nRun: npm run sync:backend-engine`);
    process.exitCode = 1;
  } else {
    console.log(`Backend game engine resources are current (${requiredFiles.length} files).`);
  }
} else {
  for (const path of retiredFiles) {
    const destination = resolve(backendEngine, path);
    if (existsSync(destination)) unlinkSync(destination);
  }
  for (const path of requiredFiles) {
    const destination = resolve(backendEngine, path);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(resolve(frontendSource, path), destination);
  }
  const unexpectedFiles = listFiles(backendEngine).filter(path => !requiredFiles.includes(path));
  if (unexpectedFiles.length > 0) {
    console.error(`Unexpected backend game engine files remain:\n${unexpectedFiles.map(path => `  - ${path}`).join('\n')}\nRemove only obsolete files after confirming they are unused.`);
    process.exitCode = 1;
  }
  console.log(`Exported ${requiredFiles.length} backend game engine resources.`);
}