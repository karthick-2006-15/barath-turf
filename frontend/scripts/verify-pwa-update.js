#!/usr/bin/env node
/**
 * Automated deploy-ready & Service Worker update verification tests.
 * Validates:
 * 1. Production build artifacts (build/admin/sw.js, version.json, index.html, manifest).
 * 2. SW install does not skipWaiting prematurely; MESSAGE SKIP_WAITING invokes skipWaiting.
 * 3. SW activate removes legacy apex-admin-shell-v1 and old caches while keeping current cache.
 * 4. SW fetch never intercepts or caches /api/, Authorization requests, /admin/sw.js,
 *    /admin/version.json, or cross-origin endpoints.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const buildDir = path.resolve(__dirname, '..', 'build');
const swPath = path.join(buildDir, 'admin-sw.js');
const versionPath = path.join(buildDir, 'admin-version.json');
const indexPath = path.join(buildDir, 'index.html');
const manifestPath = path.join(buildDir, 'admin-manifest.webmanifest');
const forbiddenAdminDir = path.join(buildDir, 'admin');

assert.ok(fs.existsSync(swPath), 'build/admin-sw.js must exist');
assert.ok(fs.existsSync(versionPath), 'build/admin-version.json must exist');
assert.ok(!fs.existsSync(forbiddenAdminDir), 'build/admin directory must NOT exist (prevents Nginx 403 on /admin/)');
assert.ok(fs.existsSync(indexPath), 'build/index.html must exist');
assert.ok(fs.existsSync(manifestPath), 'build/admin-manifest.webmanifest must exist');

const swCode = fs.readFileSync(swPath, 'utf8');
const versionJson = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
const indexHtml = fs.readFileSync(indexPath, 'utf8');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

// 1. Build stamping & manifest identity checks
assert.ok(!swCode.includes('__APEX_ADMIN_BUILD_ID__'), 'Placeholder must be replaced in build/admin/sw.js');
assert.ok(/^[0-9a-f]{12}$/.test(versionJson.buildId), 'buildId must be 12-char hex digest');
assert.strictEqual(versionJson.cacheVersion, `apex-admin-${versionJson.buildId}`);
assert.ok(
  indexHtml.includes(`<meta name="apex-admin-build" content="${versionJson.buildId}"`),
  'build/index.html must carry matching apex-admin-build meta tag'
);
assert.strictEqual(manifest.id, '/admin/');
assert.strictEqual(manifest.start_url, '/admin/dashboard');
assert.strictEqual(manifest.scope, '/admin/');

// 2. Simulate Service Worker execution in a mocked SW global scope
async function runSwSimulation() {
  const listeners = {};
  const cacheStores = new Map();
  // Seed legacy & obsolete caches to prove activation cleans them
  cacheStores.set('apex-admin-shell-v1', new Map([['/static/js/old.js', 'old']]));
  cacheStores.set('apex-admin-000000000000', new Map([['/static/js/prev.js', 'prev']]));

  let skipWaitingCalled = 0;
  let claimed = false;

  const mockCaches = {
    async open(name) {
      if (!cacheStores.has(name)) cacheStores.set(name, new Map());
      const store = cacheStores.get(name);
      return {
        async match(req) {
          const k = typeof req === 'string' ? req : req.url;
          return store.get(k);
        },
        async put(req, res) {
          const k = typeof req === 'string' ? req : req.url;
          store.set(k, res);
        },
      };
    },
    async keys() {
      return Array.from(cacheStores.keys());
    },
    async delete(name) {
      return cacheStores.delete(name);
    },
  };

  const sandbox = {
    URL,
    Response: class MockResponse {
      constructor(body, init = {}) {
        this.body = body;
        this.status = init.status || 200;
        this.ok = this.status >= 200 && this.status < 300;
        this.type = init.type || 'basic';
        this._headers = new Map(Object.entries(init.headers || {}));
        this.headers = { get: (k) => this._headers.get(k.toLowerCase()) || null };
      }
      clone() {
        return this;
      }
      static error() {
        return new MockResponse('', { status: 0 });
      }
    },
    caches: mockCaches,
    fetch: async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      return new sandbox.Response(`body:${url}`, {
        status: 200,
        headers: { 'content-type': url.endsWith('.js') ? 'application/javascript' : 'text/html' },
      });
    },
    self: null,
  };
  sandbox.self = {
    location: { origin: 'https://apexsportarena.online' },
    registration: { showNotification: async () => {} },
    clients: {
      claim: async () => {
        claimed = true;
      },
      matchAll: async () => [],
    },
    skipWaiting: () => {
      skipWaitingCalled += 1;
    },
    addEventListener: (type, fn) => {
      listeners[type] = fn;
    },
  };

  vm.runInNewContext(swCode, sandbox);

  // Check install: waitUntil completes and skipWaiting MUST NOT be called in install
  let installPromise = Promise.resolve();
  listeners.install({
    waitUntil: (p) => {
      installPromise = p;
    },
  });
  await installPromise;
  assert.strictEqual(skipWaitingCalled, 0, 'install must NOT unconditionally skipWaiting');

  // Check message SKIP_WAITING: triggers skipWaiting safely
  listeners.message({ data: { type: 'SKIP_WAITING' } });
  assert.strictEqual(skipWaitingCalled, 1, 'SKIP_WAITING message must trigger self.skipWaiting()');

  // Check activate: obsolete caches removed, current cache kept, clients.claim called
  let activatePromise = Promise.resolve();
  listeners.activate({
    waitUntil: (p) => {
      activatePromise = p;
    },
  });
  await activatePromise;
  assert.strictEqual(claimed, true, 'activate must call self.clients.claim()');
  assert.ok(!cacheStores.has('apex-admin-shell-v1'), 'legacy apex-admin-shell-v1 cache must be deleted');
  assert.ok(!cacheStores.has('apex-admin-000000000000'), 'previous build cache must be deleted');
  assert.ok(cacheStores.has(versionJson.cacheVersion), 'current build cache must remain');

  // Check fetch security: never intercept/respond to /api/, /admin-sw.js, /admin-version.json, Authorization, or cross-origin
  const bypassUrls = [
    { url: 'https://apexsportarena.online/api/admin/bookings', auth: false },
    { url: 'https://apexsportarena.online/api/payments/razorpay/create-order', auth: true },
    { url: 'https://apexsportarena.online/admin-sw.js', auth: false },
    { url: 'https://apexsportarena.online/admin-version.json?t=123', auth: false },
    { url: 'https://apexsportarena.online/admin/sw.js', auth: false },
    { url: 'https://apexsportarena.online/admin/version.json?t=123', auth: false },
    { url: 'https://api.apexsportarena.online/api/auth/me', auth: true },
    { url: 'https://apexsportarena.online/static/js/test.js', auth: true },
  ];
  for (const item of bypassUrls) {
    let intercepted = false;
    listeners.fetch({
      request: {
        method: 'GET',
        url: item.url,
        mode: 'cors',
        headers: { has: (h) => item.auth && h.toLowerCase() === 'authorization' },
      },
      respondWith: () => {
        intercepted = true;
      },
    });
    assert.strictEqual(intercepted, false, `Must NOT intercept sensitive/update request: ${item.url}`);
  }

  // Verify 403 Forbidden is never cached for static assets
  const forbiddenStore = cacheStores.get(versionJson.cacheVersion);
  const countBeforeForbidden = forbiddenStore.size;
  let forbiddenRespPromise;
  const origFetch = sandbox.fetch;
  sandbox.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.includes('blocked-asset.js')) {
      return new sandbox.Response('<html>403 Forbidden</html>', {
        status: 403,
        headers: { 'content-type': 'text/html' },
      });
    }
    return origFetch(input);
  };
  listeners.fetch({
    request: {
      method: 'GET',
      url: 'https://apexsportarena.online/static/js/blocked-asset.js',
      mode: 'no-cors',
      headers: { has: () => false },
    },
    respondWith: (p) => {
      forbiddenRespPromise = p;
    },
  });
  await forbiddenRespPromise;
  assert.strictEqual(forbiddenStore.size, countBeforeForbidden, 'Must NEVER cache 403 responses');
}

runSwSimulation()
  .then(() => {
    console.log(`[verify-pwa-update] PASS build=${versionJson.buildId} cache=${versionJson.cacheVersion}`);
  })
  .catch((err) => {
    console.error('[verify-pwa-update] FAIL:', err);
    process.exit(1);
  });
