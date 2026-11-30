import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function completeSuitePassed(output, status) {
  const required = ['BUG-006/007:', 'BUG-003/004/008:', 'BUG-005:', 'same-page retry after a lost reply'];
  return status === 0 && /^# skipped 0\s*$/m.test(output) && /^# todo 0\s*$/m.test(output) &&
    required.every(prefix => output.split('\n').some(line => /^ok \d+ - /.test(line) && line.includes(prefix)));
}

if (import.meta.main) runSuite();

function runSuite() {
  // Use normal Node test discovery so new test files join the release gate.
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  process.stdout.write(result.stdout || '');
  const output = result.stdout || '';
  if (!completeSuitePassed(output, result.status)) {
    console.error('The complete suite and all required browser scenarios must pass.');
    process.exitCode = 1;
  }
}
