#!/usr/bin/env node
/**
 * Stamps every production build of the Apex Admin PWA with a deterministic
 * content hash across bundled assets, HTML shell, manifest, and sw.js.
 *
 * Modifying built files (without mutating tracked source files) guarantees:
 * 1. Installed Android & iOS PWAs see a byte-changed /admin/sw.js whenever
 *    HTML/JS/CSS changes, reliably triggering the browser update lifecycle.
 * 2. Service Worker CACHE_VERSION updates automatically so obsolete caches
 *    (including legacy apex-admin-shell-v1) are purged upon activation.
 * 3. /admin/version.json gives clients an uncached fallback build check.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const buildDir = path.resolve(__dirname, '..', 'build');
const swPath = path.join(buildDir, 'admin-sw.js');
const indexPath = path.join(buildDir, 'index.html');
const assetManifestPath = path.join(buildDir, 'asset-manifest.json');
const webManifestPath = path.join(buildDir, 'admin-manifest.webmanifest');
const versionOutPath = path.join(buildDir, 'admin-version.json');
const legacyAdminDir = path.join(buildDir, 'admin');

if (fs.existsSync(legacyAdminDir)) {
  fs.rmSync(legacyAdminDir, { recursive: true, force: true });
}

if (!fs.existsSync(swPath) || !fs.existsSync(indexPath)) {
  console.error('[stamp-sw-version] Build artifacts missing:', { swPath, indexPath });
  process.exit(1);
}

const hash = crypto.createHash('sha256');
for (const file of [assetManifestPath, indexPath, swPath, webManifestPath]) {
  if (fs.existsSync(file)) {
    hash.update(path.basename(file));
    hash.update(fs.readFileSync(file));
  }
}

const buildId = hash.digest('hex').slice(0, 12);
const cacheVersion = `apex-admin-${buildId}`;

// Stamp build/admin/sw.js
const swOriginal = fs.readFileSync(swPath, 'utf8');
if (!swOriginal.includes('__APEX_ADMIN_BUILD_ID__')) {
  console.error('[stamp-sw-version] Placeholder __APEX_ADMIN_BUILD_ID__ not found in build/admin/sw.js');
  process.exit(1);
}
const swStamped = swOriginal.replace(/__APEX_ADMIN_BUILD_ID__/g, buildId);
fs.writeFileSync(swPath, swStamped, 'utf8');

// Stamp build/index.html meta tag
const indexOriginal = fs.readFileSync(indexPath, 'utf8');
let indexStamped = indexOriginal.replace(/__APEX_ADMIN_BUILD_ID__/g, buildId);
if (indexStamped === indexOriginal && !indexStamped.includes('name="apex-admin-build"')) {
  indexStamped = indexStamped.replace(
    '</head>',
    `<meta name="apex-admin-build" content="${buildId}" /></head>`
  );
}
fs.writeFileSync(indexPath, indexStamped, 'utf8');

// Write build/admin/version.json
fs.mkdirSync(path.dirname(versionOutPath), { recursive: true });
fs.writeFileSync(
  versionOutPath,
  JSON.stringify(
    {
      buildId,
      cacheVersion,
      builtAt: new Date().toISOString(),
    },
    null,
    2
  ) + '\n',
  'utf8'
);

console.log(`[stamp-sw-version] Stamped Admin PWA build=${buildId} cache=${cacheVersion}`);
