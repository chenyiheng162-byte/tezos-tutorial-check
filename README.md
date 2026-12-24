# tezos-tutorial-check

Follows the [Build a simple web application](https://docs.tezos.com/tutorials/build-your-first-app/) tutorial from docs.tezos.com the way a new developer would, with whatever npm installs today, and says what no longer works. A weekly GitHub Actions run turns "a reader hit an error" into "we saw it on Monday".

```
node check.mjs                 # pages from gitlab.com/tezos/docs@main
node check.mjs --docs ../docs  # pages from a local clone, to test a fix before sending it
node check.mjs --no-rpc        # skip the testnet simulation
```

Requires Node 22.12 or newer. No wallet, faucet or secret key.

## What it checks

1. Installs the packages named in the tutorial's own `npm install` lines.
2. Compares the stated Node.js version with what Taquito requires.
3. Type-checks the component's script against the installed libraries. This is what catches calls to things that no longer exist. One error is ignored because the tutorial tells readers to ignore it: `get` on the untyped contract storage.
4. Builds the app with Vite.
5. Simulates a deposit and a withdrawal on Shadownet through the RPC, using a public baker key as the sender. The signer always throws, so nothing can be sent. If the public node does not answer after three attempts, this step is reported as skipped, not as a tutorial error. If the node's address no longer exists, it is an error.

It does not open a browser and does not test a wallet pairing or a signed operation.

## Safety

The tool runs code taken from the docs (`vite.config.js`) and packages from npm. Run it where there are no secrets. npm install scripts are disabled, and a package name that is not on the allow list in `lib/tutorial.mjs` stops the run.

## Problems found so far

- The first web app tutorial on docs.tezos.com crashes on "Connect wallet" (`Cannot read properties of undefined (reading 'initDB')`). Its unpinned `npm install` now pulls Taquito 25.2.0, which removed a private wallet SDK field the tutorial code reads. See [the write-up](article/connect-wallet-crash.md).
- The tutorial says Node.js 20 or newer, but current Taquito needs 22 or newer.
- The companion repository still pins Taquito 24. A fix is submitted as [trilitech/tutorial-applications#37](https://github.com/trilitech/tutorial-applications/pull/37) (open, awaiting review, not merged).

Until the documentation is fixed, the `published-tutorial` job in this repository is expected to fail. The `unit-tests` job checks the tool itself and should be green.

## Example: a working version of the app

`example/` is the finished bank dApp for Taquito 25 and Svelte 5 runes, with errors shown on the page instead of only in the console.

```
cd example && npm install && npm run dev   # http://localhost:4000
```

Why the original crashes: [article/connect-wallet-crash.md](article/connect-wallet-crash.md).

Built with help from an AI coding assistant. MIT licence.
