// After electron-builder finishes signing, replace the modified Electron Framework
// with the unmodified one from node_modules. macOS 26 V8 snapshot loading fails when
// electron-builder's deep-sign seals the modified framework resources.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

exports.default = async function afterSign(context) {
  if (context.electronPlatformName !== 'darwin') return;

  const appOutDir = context.appOutDir;
  const productName = context.packager.appInfo.productFilename;
  const appPath = path.join(appOutDir, `${productName}.app`);

  const sourceFwBin = path.join(
    context.packager.info.projectDir,
    'node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework'
  );
  const targetFwBin = path.join(
    appPath,
    'Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework'
  );

  if (!fs.existsSync(sourceFwBin)) {
    console.log('[afterSign] Source framework binary not found');
    return;
  }

  console.log('[afterSign] Restoring original Electron Framework binary');
  execSync(`cp "${sourceFwBin}" "${targetFwBin}"`);

  // Re-sign framework binary only
  console.log('[afterSign] Re-signing framework binary');
  execSync(`codesign --force --sign - "${targetFwBin}"`);

  // Remove sealed-resource bundle signature from main .app, sign only main binary
  const mainBin = path.join(appPath, 'Contents/MacOS', productName);
  const codeSig = path.join(appPath, 'Contents/_CodeSignature');
  console.log('[afterSign] Removing app-bundle sealed resources');
  execSync(`rm -rf "${codeSig}"`);

  const entitlements = path.join(context.packager.info.projectDir, 'build/entitlements.mac.plist');
  console.log('[afterSign] Signing main binary only (no bundle sealing)');
  execSync(`codesign --force --sign - --entitlements "${entitlements}" "${mainBin}"`);
};
