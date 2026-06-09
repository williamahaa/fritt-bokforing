#!/usr/bin/env node
// Custom macOS DMG builder. Bypasses electron-builder because its framework
// modifications + resource sealing break V8 snapshot loading on macOS 26.
// Uses pristine Electron from node_modules and injects our app.

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, cpSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const productName = 'Fritt Bokföring';
const bundleId = 'se.nordstrom.fritt-bokforing';
const version = pkg.version;
const releaseDir = join(root, 'release');
const appPath = join(releaseDir, `${productName}.app`);
const sourceElectron = join(root, 'node_modules/electron/dist/Electron.app');

if (!existsSync(sourceElectron)) {
  console.error('node_modules/electron/dist/Electron.app not found — run npm install first');
  process.exit(1);
}

console.log('• Cleaning release/');
execSync(`rm -rf "${releaseDir}"`);
mkdirSync(releaseDir, { recursive: true });

console.log('• Building app code');
execSync('npm run build', { stdio: 'inherit' });

console.log(`• Copying pristine Electron.app → ${productName}.app`);
execSync(`cp -R "${sourceElectron}" "${appPath}"`);

console.log('• Renaming main binary');
const oldBin = join(appPath, 'Contents/MacOS/Electron');
const newBin = join(appPath, 'Contents/MacOS', productName);
renameSync(oldBin, newBin);

console.log('• Patching Info.plist');
const plist = join(appPath, 'Contents/Info.plist');
execSync(`/usr/libexec/PlistBuddy -c "Set :CFBundleExecutable ${productName}" "${plist}"`);
execSync(`/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier ${bundleId}" "${plist}"`);
execSync(`/usr/libexec/PlistBuddy -c "Set :CFBundleName ${productName}" "${plist}"`);
execSync(`/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName ${productName}" "${plist}"`);
execSync(`/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString ${version}" "${plist}"`);
execSync(`/usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${version}" "${plist}"`);

console.log('• Injecting app resources');
const appResources = join(appPath, 'Contents/Resources/app');
mkdirSync(appResources, { recursive: true });
cpSync(join(root, 'dist'), join(appResources, 'dist'), { recursive: true });
cpSync(join(root, 'package.json'), join(appResources, 'package.json'));

console.log('• Copying production node_modules (skipping dev deps)');
// Use npm to install production deps in a temp location
const tmpInstall = join(releaseDir, '_tmp_install');
mkdirSync(tmpInstall, { recursive: true });
cpSync(join(root, 'package.json'), join(tmpInstall, 'package.json'));
cpSync(join(root, 'package-lock.json'), join(tmpInstall, 'package-lock.json'));
execSync('npm install --omit=dev --ignore-scripts --legacy-peer-deps', {
  cwd: tmpInstall,
  stdio: 'inherit',
});
// Rebuild native deps for Electron
execSync(
  `npx electron-rebuild -f -w better-sqlite3,better-sqlite3-multiple-ciphers --module-dir "${tmpInstall}"`,
  { cwd: root, stdio: 'inherit' }
);
cpSync(join(tmpInstall, 'node_modules'), join(appResources, 'node_modules'), {
  recursive: true,
  dereference: true,
});
execSync(`rm -rf "${tmpInstall}"`);

console.log('• Copying icon');
const iconSrc = join(root, 'build/icon.icns');
if (existsSync(iconSrc)) {
  cpSync(iconSrc, join(appPath, 'Contents/Resources/electron.icns'));
}

console.log('• Signing main binary with entitlements');
const entitlements = join(root, 'build/entitlements.mac.plist');
execSync(`codesign --force --sign - --entitlements "${entitlements}" "${newBin}"`);

console.log('• Creating DMG');
const dmgPath = join(releaseDir, `${productName}-${version}-mac-arm64.dmg`);
execSync(
  `hdiutil create -volname "${productName}" -srcfolder "${appPath}" -ov -format UDZO "${dmgPath}"`,
  { stdio: 'inherit' }
);

console.log(`\n✓ DMG built: ${dmgPath}`);
