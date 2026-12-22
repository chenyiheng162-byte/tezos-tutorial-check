// Pure functions: turn the tutorial's Markdown into the files a reader would end up with.

export const PAGES = {
  overview: 'build-your-first-app.md',
  setup: 'build-your-first-app/setting-up-app.md',
  send: 'build-your-first-app/sending-transactions.md',
  info: 'build-your-first-app/getting-information.md',
};

/** Packages the tutorial is expected to install. Anything else stops the run. */
export const ALLOWED_PACKAGES = new Set([
  '@taquito/taquito',
  '@taquito/beacon-wallet',
  '@tezos-x/octez.connect-types',
  'buffer',
  'events',
  'vite-compatible-readable-stream',
]);

/** Fenced code blocks, dedented by the indentation of their opening fence. */
export function codeBlocks(markdown) {
  const out = [];
  const fence = /^( *)```(\w*)[^\n]*\n([\s\S]*?)^\1```/gm;
  for (const [, indent, lang, body] of markdown.matchAll(fence)) {
    const code = body
      .split('\n')
      .map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line))
      .join('\n');
    out.push({ lang, code });
  }
  return out;
}

function pick(blocks, test, what) {
  const found = blocks.filter(test);
  if (!found.length) throw new Error(`code block not found in the tutorial: ${what}`);
  return found.at(-1).code;
}

/** Package names from the tutorial's `npm install ...` lines. */
export function installLines(markdown, allowed = ALLOWED_PACKAGES) {
  const result = { dependencies: [], devDependencies: [] };
  for (const { lang, code } of codeBlocks(markdown)) {
    if (lang !== 'bash' && lang !== 'shell') continue;
    for (const line of code.split('\n')) {
      const match = line.trim().match(/^npm (?:install|i) (.+)$/);
      if (!match) continue;
      const args = match[1].split(/\s+/);
      const dev = args.includes('--save-dev') || args.includes('-D');
      for (const name of args) {
        if (name === '--save-dev' || name === '-D') continue;
        if (!allowed.has(name)) throw new Error(`unexpected package or flag in the tutorial: ${name}`);
        result[dev ? 'devDependencies' : 'dependencies'].push(name);
      }
    }
  }
  return result;
}

/** The files a reader has after following parts 1 to 4. */
export function assemble(pages) {
  const setup = codeBlocks(pages.setup);
  const files = {
    'vite.config.js': pick(setup, (b) => b.code.includes('defineConfig'), 'vite.config.js'),
    'index.html': pick(setup, (b) => b.code.includes('<!DOCTYPE'), 'index.html'),
    'src/main.js': pick(setup, (b) => b.code.includes('mount('), 'src/main.js'),
    'src/app.css': '',
  };

  // Part 3 ends with the complete component; part 4 then describes four edits to it.
  let app = pick(
    codeBlocks(pages.send),
    (b) => b.lang === 'html' && b.code.includes('<script'),
    'App.svelte at the end of part 3',
  );
  const getBankBalance = pick(
    codeBlocks(pages.info),
    (b) => b.code.includes('const getBankBalance'),
    'getBankBalance',
  );
  const edit = (from, to) => {
    if (!app.includes(from)) throw new Error(`cannot apply part 4, missing text: ${from.trim()}`);
    app = app.replaceAll(from, to);
  };
  edit('let wallet;', 'let wallet;\n  let bankBalance;');
  edit('await getWalletBalance(address);', 'await getWalletBalance(address);\n    await getBankBalance(address);');
  edit('const deposit = async', `${getBankBalance.trim()}\n\n  const deposit = async`);
  edit(
    '<p>Its balance in tez is {balance}.</p>',
    '<p>Its balance in tez is {balance}.</p>\n      <p>Its balance in the bank is {bankBalance}.</p>',
  );
  files['src/App.svelte'] = app;
  return files;
}

export function scriptOf(component) {
  const match = component.match(/<script[^>]*>([\s\S]*?)<\/script>/);
  if (!match) throw new Error('component has no <script> block');
  return match[1];
}

export function setting(source, name) {
  const match = source.match(new RegExp(`const ${name} = "([^"]+)"`));
  if (!match) throw new Error(`constant ${name} not found`);
  return match[1];
}

/**
 * Type errors left after dropping the one the tutorial tells readers to ignore
 * (`storage.get` on an untyped contract storage).
 */
export function unexpectedTypeErrors(output) {
  return output
    .split('\n')
    .filter((line) => /error TS\d+/.test(line))
    .filter((line) => !line.includes("error TS2339: Property 'get' does not exist on type 'unknown'."));
}

/** Compare "Node.js (v >= N)" in the docs with the `engines.node` of an installed package. */
export function nodeRequirement(overview, engines) {
  const stated = overview.match(/Node\.js[^\n]*?v\s*>=\s*(\d+)/);
  const needed = String(engines ?? '').match(/>=\s*(\d+)/);
  if (!stated || !needed) return null;
  return { stated: Number(stated[1]), needed: Number(needed[1]), ok: Number(stated[1]) >= Number(needed[1]) };
}
