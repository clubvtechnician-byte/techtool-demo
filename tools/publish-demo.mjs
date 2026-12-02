// Publishes the public demo: the last commit, exported the way `git archive` exports
// it (so .gitattributes leaves out all private material), pushed to the public
// techtool-demo repo, which GitHub Pages serves.
// Usage: node tools/publish-demo.mjs [demo-repo-url]
// It refuses to run with uncommitted changes, because they would not be exported,
// and it runs the full test suite first, including the leak guard.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEMO_REPO = 'https://github.com/clubvtechnician-byte/techtool-demo.git';
const SITE = 'https://clubvtechnician-byte.github.io/techtool-demo/';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = process.argv[2] || DEMO_REPO;

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', ...opts });

function stop(message) {
  console.error(message);
  process.exit(1);
}

function publish() {
  if (run('git', ['status', '--porcelain', '--untracked-files=no']).trim()) {
    stop('Commit your changes first: the demo is built from the last commit only.');
  }
  try {
    run(process.execPath, ['--test'], { stdio: 'pipe' });
  } catch (err) {
    console.error(err.stdout || err.message);
    stop('Tests failed, so nothing was published.');
  }

  const sha = run('git', ['rev-parse', '--short', 'HEAD']).trim();
  const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  const work = mkdtempSync(join(tmpdir(), 'techtool-demo-'));
  try {
    const git = (...args) => run('git', args, { cwd: work });
    run('git', ['clone', '--quiet', '--depth', '1', repo, work], { stdio: ['ignore', 'pipe', 'ignore'] });
    // Replace the old demo completely, so files deleted here disappear there too.
    for (const name of readdirSync(work)) {
      if (name !== '.git') rmSync(join(work, name), { recursive: true, force: true });
    }
    const archive = execFileSync('git', ['archive', '--format=tar', 'HEAD'], { cwd: root, maxBuffer: 1 << 30 });
    // Extract from inside the folder: GNU tar (Git Bash) misreads "C:\..." paths given to -C.
    execFileSync('tar', ['-x', '-f', '-'], { cwd: work, input: archive });
    // Serve the files as they are; GitHub Pages skips its Jekyll build when this exists.
    writeFileSync(join(work, '.nojekyll'), '');

    git('add', '--all');
    if (!git('status', '--porcelain').trim()) {
      console.log(`The demo already matches ${sha} (${branch}). Nothing to publish.`);
      return;
    }
    git('commit', '--quiet', '-m', `Publish techtool ${sha} (${branch})`);
    git('push', '--quiet', 'origin', 'HEAD:main');
    console.log(`Published ${sha} (${branch}). GitHub Pages updates ${SITE} within a few minutes.`);
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 3 });
  }
}

publish();
