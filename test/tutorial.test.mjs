import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALLOWED_PACKAGES, assemble, codeBlocks, installLines, nodeRequirement, scriptOf, setting, unexpectedTypeErrors } from '../lib/tutorial.mjs';
import { isNodeProblem, publicAccount, readOnlySigner, withRetry } from '../lib/simulate.mjs';

const F = '```';
const block = (lang, code, indent = '') =>
  [`${indent}${F}${lang}`, ...code.split('\n').map((l) => indent + l), `${indent}${F}`].join('\n');

const component = [
  '<script>',
  '  const rpcUrl = "https://rpc.example.invalid";',
  '  const contractAddress = "KT1Example";',
  '  let wallet;',
  '  const connectWallet = async () => {',
  '    await getWalletBalance(address);',
  '  };',
  '  const deposit = async () => {};',
  '</script>',
  '<p>Its balance in tez is {balance}.</p>',
].join('\n');

const pages = {
  setup: [
    block('javascript', 'export default defineConfig({});', '   '),
    block('html', '<!DOCTYPE html>', '   '),
    block('javascript', 'mount(App, { target: document.body });', '   '),
  ].join('\n\n'),
  send: block('html', component),
  info: block('javascript', 'const getBankBalance = async () => {};', '   '),
};

test('code blocks are dedented by their fence indentation', () => {
  assert.deepEqual(codeBlocks(block('js', 'a\n  b', '   ')), [{ lang: 'js', code: 'a\n  b\n' }]);
});

test('assemble applies the four edits of part 4', () => {
  const app = assemble(pages)['src/App.svelte'];
  assert.match(app, /let bankBalance;/);
  assert.match(app, /await getBankBalance\(address\);/);
  assert.match(app, /const getBankBalance[\s\S]*const deposit/);
  assert.match(app, /balance in the bank is \{bankBalance\}/);
  assert.equal(setting(app, 'contractAddress'), 'KT1Example');
  assert.match(scriptOf(app), /connectWallet/);
});

test('assemble fails loudly when the page changes shape', () => {
  assert.throws(() => assemble({ ...pages, send: block('html', '<script></script>') }), /cannot apply part 4/);
  assert.throws(() => assemble({ ...pages, setup: '' }), /code block not found/);
});

test('install lines are read, split by dev flag', () => {
  const markdown = [
    block('bash', 'npm install @taquito/taquito @taquito/beacon-wallet', '   '),
    block('bash', 'npm install --save-dev buffer events'),
    block('bash', 'npm install'),
  ].join('\n');
  assert.deepEqual(installLines(markdown), {
    dependencies: ['@taquito/taquito', '@taquito/beacon-wallet'],
    devDependencies: ['buffer', 'events'],
  });
});

test('unknown packages and flags are rejected', () => {
  for (const bad of ['left-pad', '--registry=http://x', 'https://x.invalid/p.tgz', 'events;rm']) {
    assert.throws(() => installLines(block('bash', `npm install ${bad}`)), /unexpected/);
  }
  assert.ok(ALLOWED_PACKAGES.has('buffer'));
});

test('the stated Node version is compared with engines.node', () => {
  const overview = '- **[Node.js](https://nodejs.org/)** (v >= 20) for running';
  assert.deepEqual(nodeRequirement(overview, '>=22'), { stated: 20, needed: 22, ok: false });
  assert.equal(nodeRequirement(overview, '>=18').ok, true);
  assert.equal(nodeRequirement('no statement', '>=22'), null);
});

test('the signer used for simulation cannot sign', async () => {
  const signer = readOnlySigner('tz1x', 'edpkx');
  assert.equal(await signer.publicKeyHash(), 'tz1x');
  await assert.rejects(signer.sign('00'), /never signs/);
});

test('publicAccount skips accounts without funds and reports RPC errors', async () => {
  const data = {
    'delegates?active=true&with_minimal_stake=true': ['tz1poor', 'tz1rich'],
    'contracts/tz1poor/manager_key': 'edpkpoor',
    'contracts/tz1poor/balance': '1',
    'contracts/tz1rich/manager_key': 'edpkrich',
    'contracts/tz1rich/balance': '9000000',
  };
  const fake = async (url) => ({ ok: true, json: async () => data[url.split('/context/')[1]] });
  assert.deepEqual(await publicAccount('http://rpc', fake), { address: 'tz1rich', publicKey: 'edpkrich' });
  await assert.rejects(publicAccount('http://rpc', async () => ({ ok: false, status: 503 })), /RPC 503/);
});

test('only the documented storage.get type error is ignored', () => {
  const known = "check.ts(49,38): error TS2339: Property 'get' does not exist on type 'unknown'.";
  const real = "check.ts(30,28): error TS2551: Property 'beaconIDB' does not exist on type 'DAppClient'.";
  assert.deepEqual(unexpectedTypeErrors(`${known}\n`), []);
  assert.deepEqual(unexpectedTypeErrors(`${real}\n${known}\n`), [real]);
});

test('a slow node is retried and is not blamed on the tutorial', async () => {
  const slow = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  const wait = async () => {};
  let calls = 0;
  assert.equal(await withRetry(async () => { if (++calls < 3) throw slow; return 'ok'; }, { wait }), 'ok');
  await assert.rejects(withRetry(async () => { throw slow; }, { wait }), isNodeProblem);
  calls = 0;
  const wrong = new Error('contract entrypoint not found');
  await assert.rejects(withRetry(async () => { calls++; throw wrong; }, { wait }), wrong);
  assert.equal(calls, 1);
  assert.equal(isNodeProblem(wrong), false);
  assert.equal(isNodeProblem(new Error('RPC 503 on delegates')), true);
  const gone = new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo ENOTFOUND rpc'), { code: 'ENOTFOUND' }) });
  assert.equal(isNodeProblem(gone), false);
  assert.equal(isNodeProblem(new TypeError('fetch failed')), true);
  assert.equal(isNodeProblem(new Error('Http error response: (500) script rejected')), false);
});
