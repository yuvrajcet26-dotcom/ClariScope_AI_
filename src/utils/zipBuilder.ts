// Minimal, dependency-free standard ZIP (store mode with valid CRC-32) for Vercel & GitHub Deploy-Ready folders

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildLocalRunBatContent(slug: string): string {
  return (
    [
      '@echo off',
      `title ${slug} - Run on Localhost`,
      'cd /d "%~dp0"',
      'echo ========================================================',
      `echo   ${slug} - ClariScope AI Generated App`,
      'echo   Running on http://localhost:5174 (API on :4100)',
      'echo ========================================================',
      'where node >nul 2>nul',
      'if errorlevel 1 (',
      '  echo [ERROR] Node.js 20+ is required. Download from https://nodejs.org',
      '  pause',
      '  exit /b 1',
      ')',
      'if not exist "node_modules" (',
      '  echo [1/2] Installing dependencies ^(first time only^)...',
      '  call npm.cmd install',
      '  if errorlevel 1 (',
      '    echo [ERROR] npm install failed.',
      '    pause',
      '    exit /b 1',
      '  )',
      ')',
      'echo [2/2] Starting application and opening browser on localhost...',
      'call npm.cmd run dev',
      'if errorlevel 1 (',
      '  echo [ERROR] App exited with an error. Check messages above.',
      ')',
      'pause',
    ].join('\r\n') + '\r\n'
  );
}

export function ensureBatchFilesInBundle(
  files: Array<{ path: string; content: string }>,
  appNameHint = 'clariscope-app',
): Array<{ path: string; content: string }> {
  const slug = appNameHint.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'clariscope-app';
  const map = new Map(files.map((f) => [f.path.replace(/^\/+/, ''), f.content]));

  const localBat = buildLocalRunBatContent(slug);
  if (!map.has('localhost.bat')) {
    map.set('localhost.bat', localBat);
  }
  if (!map.has('start-local.bat')) {
    map.set('start-local.bat', localBat);
  }

  if (!map.has('push-to-github.bat')) {
    map.set(
      'push-to-github.bat',
      [
        '@echo off',
        `title Push ${slug} to GitHub`,
        'cd /d "%~dp0"',
        `set /p GH_URL="Enter your GitHub repository URL (e.g. https://github.com/user/${slug}.git): "`,
        'if "%GH_URL%"=="" (',
        '  echo Repository URL cannot be empty.',
        '  pause',
        '  exit /b 1',
        ')',
        'if not exist ".git" (',
        '  git init',
        '  git branch -M main',
        ')',
        'git add .',
        'git commit -m "Build from ClariScope AI"',
        'git remote remove origin >nul 2>nul',
        'git remote add origin "%GH_URL%"',
        'git push -u origin main',
        'pause',
      ].join('\r\n') + '\r\n',
    );
  }

  if (!map.has('deploy-to-vercel.bat')) {
    map.set(
      'deploy-to-vercel.bat',
      [
        '@echo off',
        `title Deploy ${slug} to Vercel`,
        'cd /d "%~dp0"',
        'call npm.cmd install',
        'if errorlevel 1 ( pause & exit /b 1 )',
        'call npm.cmd run build',
        'if errorlevel 1 ( pause & exit /b 1 )',
        'call npx.cmd vercel --prod',
        'pause',
      ].join('\r\n') + '\r\n',
    );
  }

  return Array.from(map.entries()).map(([path, content]) => ({
    path,
    content: path.endsWith('.bat') ? content.replace(/\r?\n/g, '\r\n') : content,
  }));
}

export function createZipBlob(
  files: Array<{ path: string; content: string }>,
  appNameHint?: string,
): Blob {
  const completeFiles = ensureBatchFilesInBundle(files, appNameHint);
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const file of completeFiles) {
    const cleanName = file.path.replace(/^\/+/, '');
    const nameBytes = encoder.encode(cleanName);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // store (uncompressed)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    localChunks.push(local, dataBytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    centralChunks.push(central);
    offset += local.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const c of centralChunks) centralSize += c.length;

  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, completeFiles.length, true);
  ev.setUint16(10, completeFiles.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localChunks, ...centralChunks, end] as BlobPart[], { type: 'application/zip' });
}

export function downloadZipFiles(zipFilename: string, files: Array<{ path: string; content: string }>): void {
  const hint = zipFilename.replace(/\.zip$/i, '');
  const blob = createZipBlob(files, hint);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipFilename;
  a.click();
  URL.revokeObjectURL(url);
}
