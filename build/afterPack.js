// Restore the original (unmodified) Electron Framework binary after electron-builder
// has modified it. macOS 26 V8 snapshot loading is strict about framework integrity.
const fs = require('fs');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;

  const appOutDir = context.appOutDir;
  const productName = context.packager.appInfo.productFilename;
  const appPath = path.join(appOutDir, `${productName}.app`);
  const fwBin = path.join(
    appPath,
    'Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework'
  );

  const sourceFw = path.join(
    context.packager.info.projectDir,
    'node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework'
  );

  if (fs.existsSync(sourceFw) && fs.existsSync(fwBin)) {
    console.log('[afterPack] Restoring original Electron Framework binary');
    fs.copyFileSync(sourceFw, fwBin);
  }
};
