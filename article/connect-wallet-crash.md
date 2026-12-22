# Why "Connect wallet" crashes in the Tezos bank tutorial, and how to fix it

*December 2026. Written with help from an AI coding assistant.*

If you follow the first web app tutorial on docs.tezos.com today, the page loads, the button shows, and clicking it does nothing. The browser console says:

```
TypeError: Cannot read properties of undefined (reading 'initDB')
```

## What happened

The tutorial's install command names packages without versions:

```
npm install @taquito/taquito @taquito/beacon-wallet ...
```

So you get the newest Taquito, 25.2.0. The code in the tutorial was written for an earlier one and contains a workaround for a startup race in the wallet SDK:

```js
await newWallet.client.beaconIDB.initDB().catch(() => {});
```

`beaconIDB` was a private field of the wallet SDK's client. Taquito 24.x depends on version 4.8 of `@ecadlabs/beacon-dapp`, which has that field. Taquito 25.2.0 depends on 4.9.0-ecad, which no longer does. So `newWallet.client.beaconIDB` is `undefined`, and reading `.initDB` from it throws immediately. The `.catch()` never gets a chance, because there is no promise yet. Code that reaches into a library's private fields can break on any upgrade.

## The fix

1. Delete the `initDB` line.
2. Import `NetworkType` from the wallet package you are actually using:

```js
import { NetworkType } from "@taquito/beacon-wallet/types";
```

3. Use Node.js 22 or newer.

With those changes the wallet selection dialog opens again.

## Catching this kind of thing early

The JavaScript build succeeds with the broken line, because nothing checks that `beaconIDB` exists. A type check does, even on plain JavaScript copied into a `.ts` file:

```
Property 'beaconIDB' does not exist on type 'DAppClient'. Did you mean 'beaconId'?
```

Two habits follow. Run `tsc --noEmit` over tutorial code after upgrading a dependency. And when you follow a tutorial, look at the versions it declares in its header and compare them with what you installed.

`check.mjs` in this repository automates both for this tutorial.
