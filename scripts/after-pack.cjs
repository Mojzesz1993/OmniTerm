/**
 * electron-builder afterPack hook.
 * Embeds build/icon.ico and OmniTerm VersionInfo directly into OmniTerm.exe on Windows
 * using pure-JS resedit + pe-library (works without winCodeSign or Administrator privileges).
 */
const fs = require('fs');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') {
    return;
  }

  const exePath = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.exe`
  );
  const icoPath = path.resolve(context.packager.projectDir, 'build', 'icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) {
    console.warn('[afterPack] Skipped icon embedding: missing exe or icon.ico');
    return;
  }

  const PELibrary = require('pe-library');
  const ResEdit = require('resedit');

  const exeData = fs.readFileSync(exePath);
  const exe = PELibrary.NtExecutable.from(exeData, { ignoreCert: true });
  const res = PELibrary.NtExecutableResource.from(exe);

  // Detect existing Electron icon group ID/lang dynamically (fallback to ID 1, lang 1033)
  const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const groupId = existingGroups.length > 0 ? existingGroups[0].id : 1;
  const groupLang = existingGroups.length > 0 ? existingGroups[0].lang : 1033;

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    groupId,
    groupLang,
    iconFile.icons.map((item) => item.data)
  );

  // Update PE VersionInfo strings (ProductName, FileDescription, etc.)
  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (viList.length > 0) {
    const vi = viList[0];
    const verStr = context.packager.appInfo.version || '1.1.1';
    const [maj = 1, min = 1, pat = 1] = verStr.split('.').map((n) => parseInt(n, 10) || 0);
    vi.setFileVersion(maj, min, pat, 0, 1033);
    vi.setProductVersion(maj, min, pat, 0, 1033);
    vi.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        ProductName: 'OmniTerm',
        FileDescription: 'OmniTerm — Cross-Platform Terminal, SSH/SFTP, RDP & Encrypted Vault',
        OriginalFilename: 'OmniTerm.exe',
        InternalName: 'OmniTerm',
        CompanyName: 'OmniTerm',
      }
    );
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  const newBinary = Buffer.from(exe.generate());
  fs.writeFileSync(exePath, newBinary);
  console.log(`[afterPack] Embedded custom OmniTerm icon (groupId=${groupId}) into ${path.basename(exePath)}`);
};
