#!/usr/bin/env node
// Follow the "Build a simple web application" tutorial from docs.tezos.com the way a
// reader would, with today's packages, and report what no longer works.
//
//   node check.mjs                      fetch the pages from gitlab.com/tezos/docs@main
//   node check.mjs --docs ../docs       use a local clone of that repository
//   node check.mjs --no-rpc             skip the testnet simulation
//
// It runs code taken from the docs (vite.config.js) and packages from npm, so run it
// somewhere without secrets. Install scripts are disabled and unknown packages rejected.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { PAGES, assemble, installLines, nodeRequirement, scriptOf, setting, unexpectedTypeErrors } from './lib/tutorial.mjs';
import { isNodeProblem, simulate, withRetry } from './lib/simulate.mjs';

const { values: opts } = parseArgs({
  options: {
    docs: { type: 'string' },
    ref: { type: 'string', default: 'main' },
    workdir: { type: 'string' },
    'no-rpc': { type: 'boolean', default: false },
  },
});

async function page(name) {
  const path = `docs/tutorials/${name}`;
  if (opts.docs) return readFileSync(join(opts.docs, path), 'utf8');
  const url = `https://gitlab.com/tezos/docs/-/raw/${encodeURIComponent(opts.ref)}/${path}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.text();
}

function run(cwd, command, args) {
  try {
    execFileSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe', timeout: 300_000 });
    return { ok: true, output: '' };
  } catch (error) {
    return { ok: false, output: `${error.stdout ?? ''}${error.stderr ?? ''}`.trim() || error.message };
  }
}

const results = [];
function report(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (detail) console.log(detail.split('\n').slice(0, 12).map((l) => `      ${l}`).join('\n'));
}

const pages = Object.fromEntries(
  await Promise.all(Object.entries(PAGES).map(async ([key, name]) => [key, await page(name)])),
);

const workdir = opts.workdir ? resolve(opts.workdir) : mkdtempSync(join(tmpdir(), 'tezos-tutorial-'));
const files = assemble(pages);
for (const [name, content] of Object.entries(files)) {
  mkdirSync(dirname(join(workdir, name)), { recursive: true });
  writeFileSync(join(workdir, name), content);
}
writeFileSync(
  join(workdir, 'package.json'),
  JSON.stringify({ name: 'bank-tutorial-check', private: true, type: 'module' }, null, 2),
);

// The template packages of `npm create vite -- --template svelte`, then the tutorial's own lines.
const wanted = installLines(pages.setup);
const npm = (extra) => run(workdir, 'npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', ...extra]);
const installs = [
  npm(['--save-dev', 'vite', 'svelte', '@sveltejs/vite-plugin-svelte', 'typescript@5']),
  npm(wanted.dependencies),
  npm(['--save-dev', ...wanted.devDependencies]),
];
const failed = installs.find((i) => !i.ok);
report('install the packages the tutorial asks for', !failed, failed?.output);
if (failed) process.exit(1);

const require = createRequire(join(workdir, 'package.json'));
const manifest = (name) => JSON.parse(readFileSync(join(workdir, 'node_modules', name, 'package.json'), 'utf8'));
console.log(`      @taquito/taquito ${manifest('@taquito/taquito').version}, svelte ${manifest('svelte').version}, vite ${manifest('vite').version}`);

const node = nodeRequirement(pages.overview, manifest('@taquito/taquito').engines?.node);
if (node) {
  report(
    'the Node.js version in the prerequisites is enough',
    node.ok,
    node.ok ? '' : `page says >= ${node.stated}, @taquito/taquito needs >= ${node.needed}`,
  );
}

writeFileSync(join(workdir, 'check.ts'), scriptOf(files['src/App.svelte']));
const types = run(workdir, process.execPath, [
  require.resolve('typescript/bin/tsc'), '--noEmit', '--strict', 'false', '--skipLibCheck',
  '--target', 'esnext', '--module', 'esnext', '--moduleResolution', 'bundler', '--lib', 'dom,esnext', 'check.ts',
]);
const unexpected = unexpectedTypeErrors(types.output);
const typesOk = types.ok || (unexpected.length === 0 && /error TS\d+/.test(types.output));
report('the code matches the installed libraries (type check)', typesOk, typesOk ? '' : unexpected.join('\n') || types.output);

const build = run(workdir, process.execPath, [join(workdir, 'node_modules/vite/bin/vite.js'), 'build']);
report('the app builds', build.ok, build.output);

if (!opts['no-rpc']) {
  try {
    const load = (name) => import(pathToFileURL(require.resolve(name)).href);
    const taquito = await load('@taquito/taquito');
    const app = files['src/App.svelte'];
    const result = await withRetry(() => simulate({
      TezosToolkit: taquito.TezosToolkit,
      OpKind: taquito.OpKind,
      rpcUrl: setting(app, 'rpcUrl'),
      contractAddress: setting(app, 'contractAddress'),
    }));
    report('deposit and withdraw simulate on the testnet (nothing is sent)', true, `gas ${result.gas.join(' + ')}`);
  } catch (error) {
    if (isNodeProblem(error)) {
      const note = `testnet simulation: the public node did not answer (${error.message})`;
      console.log(`SKIP  ${note}`);
      if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Step skipped::${note.replace(/\s+/g, ' ')}`);
    }
    else report('deposit and withdraw simulate on the testnet (nothing is sent)', false, error.message);
  }
}

if (!opts.workdir) rmSync(workdir, { recursive: true, force: true });
process.exitCode = results.every(Boolean) ? 0 : 1;
