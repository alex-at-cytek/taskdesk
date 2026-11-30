const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { createEnvironment } = require('./apps-script-mock.cjs');

const browser = process.env.TASKDESK_BROWSER || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(candidate => fs.existsSync(candidate));

// Keep Chrome's dump deterministic. The mock delivers callbacks in microtasks and
// completes each local request before the document finishes loading.
function installBridge() {
  window.google = { script: { run: { withSuccessHandler(success) {
    return { withFailureHandler(failure) {
      return new Proxy({}, { get: (_, method) => (...args) => queueMicrotask(() => {
        try {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', location.pathname, false);
          xhr.setRequestHeader('Content-Type', 'application/json');
          xhr.send(JSON.stringify({ method, args }));
          const reply = JSON.parse(xhr.responseText);
          if (reply.error) throw new Error(reply.error);
          success(reply.result);
        } catch (error) {
          failure(error);
        }
      }) });
    } };
  } } } };
}

function browserControls() {
  const q = selector => document.querySelector(selector);
  const click = selector => q(selector).click();
  function set(selector, value) {
    const field = q(selector);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function check(condition, description) {
    if (!condition) throw new Error(description);
  }
  async function settle() {
    for (let tick = 0; tick < 30 && q('#refresh').disabled; tick++) await Promise.resolve();
    check(!q('#refresh').disabled, 'workspace still busy');
  }
  return { q, click, set, check, settle };
}

async function runBrowser(scenario, { prepare = () => {}, invoke = (env, method, args) => env.call(method, ...args) } = {}) {
  const env = createEnvironment();
  env.call('initializeTaskDesk');
  prepare(env);
  const calls = [];
  const route = '/' + randomUUID();
  const index = fs.readFileSync(path.join(__dirname, '..', 'src', 'Index.html'), 'utf8');
  const page = index.replace('<head>', '<head><script>(' + installBridge + ')()</script>')
    .replace('</body>', () => '<pre id="test-result"></pre><script>Promise.resolve().then(() => (' + scenario +
      ')((' + browserControls + ')())).then(() => document.querySelector("#test-result").textContent = "PASS", ' +
      'e => document.querySelector("#test-result").textContent = e.message)</script></body>');
  const allowed = new Set(['getWorkspace', 'createTask', 'createProject', 'updateProject', 'updateTask',
    'transitionTask', 'completeTask', 'reopenTask', 'cancelTask', 'archiveProject']);
  const server = http.createServer(async (req, res) => {
    res.setHeader('Connection', 'close');
    if (req.url !== route) { res.writeHead(404).end(); return; }
    if (req.method === 'GET') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(page); return; }
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {
      res.writeHead(405).end(); return;
    }
    try {
      let body = '';
      for await (const chunk of req) body += chunk;
      const { method, args } = JSON.parse(body);
      if (!allowed.has(method)) throw new Error('Unexpected service call');
      calls.push({ method, args });
      res.end(JSON.stringify({ result: invoke(env, method, args) }));
    } catch (error) {
      res.end(JSON.stringify({ error: error.message }));
    }
  });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'taskdesk-browser-'));
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const url = 'http://127.0.0.1:' + server.address().port + route;
    const { stdout } = await promisify(execFile)(browser, ['--headless', '--disable-gpu',
      '--no-first-run', '--disable-background-networking', '--disable-extensions', '--dump-dom',
      '--user-data-dir=' + profile, url], { timeout: 45000, maxBuffer: 2 ** 20, windowsHide: true });
    const result = stdout.match(/<pre id="test-result">([^<]*)<\/pre>/)?.[1];
    if (result !== 'PASS') throw new Error('Browser scenario: ' + (result || 'did not finish'));
    return { calls, env };
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
}

module.exports = { browser, runBrowser };
