import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const version = json('package.json').version;
const cargo = readFileSync(new URL('../src-tauri/Cargo.toml', import.meta.url), 'utf8');
const lock = readFileSync(new URL('../src-tauri/Cargo.lock', import.meta.url), 'utf8');
assert.match(version, /^\d+\.\d+\.\d+$/, 'A release needs a stable semantic version');
assert.equal(json('src-tauri/tauri.conf.json').version, version, 'Tauri version differs');
assert.equal(cargo.match(/\[package\][\s\S]*?^version = "([^"]+)"/m)?.[1], version, 'Cargo version differs');
assert.equal(lock.match(/name = "arrakis"\r?\nversion = "([^"]+)"/)?.[1], version, 'Cargo lockfile version differs');
assert.equal(json('package-lock.json').version, version, 'npm lockfile version differs');
assert.equal(json('package-lock.json').packages[''].version, version, 'npm root package version differs');
if (process.env.GITHUB_REF?.startsWith('refs/tags/')) {
  assert.equal(process.env.GITHUB_REF, `refs/tags/v${version}`, 'Release tag differs from app version');
}
console.log(`Release version verified: ${version}`);
