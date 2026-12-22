<script>
  import { BeaconWallet } from "@taquito/beacon-wallet";
  import { NetworkType } from "@taquito/beacon-wallet/types";
  import { TezosToolkit } from "@taquito/taquito";

  const rpcUrl = "https://rpc.shadownet.teztnets.com";
  const contractAddress = "KT1HtZfNKVcgPYCTuVPKm3cjEVAC4CKYrfjX";
  const Tezos = new TezosToolkit(rpcUrl);

  let beacon; // one BeaconWallet per page
  let address = $state("");
  let balance = $state(0);
  let bankBalance = $state(0);
  let depositAmount = $state(1);
  let busy = $state("");
  let error = $state("");

  async function refresh() {
    balance = (await Tezos.tz.getBalance(address)).toNumber() / 1_000_000;
    const contract = await Tezos.wallet.at(contractAddress);
    const storage = await contract.storage();
    const deposited = await storage.get(address); // undefined if never deposited
    bankBalance = deposited ? deposited.toNumber() / 1_000_000 : 0;
  }

  async function guard(label, action) {
    busy = label;
    error = "";
    try {
      await action();
    } catch (e) {
      error = e?.message ?? String(e);
    } finally {
      busy = "";
    }
  }

  const connect = () =>
    guard("Connecting...", async () => {
      beacon ??= new BeaconWallet({
        name: "Simple dApp tutorial",
        network: { type: NetworkType.SHADOWNET },
      });
      await beacon.requestPermissions();
      Tezos.setWalletProvider(beacon);
      address = await beacon.getPKH();
      await refresh();
    });

  const disconnect = () =>
    guard("Disconnecting...", async () => {
      await beacon.disconnect();
      address = "";
    });

  const send = (label, entrypoint, amount) =>
    guard(label, async () => {
      const contract = await Tezos.wallet.at(contractAddress);
      const operation = await contract.methodsObject[entrypoint]().send({ amount });
      await operation.confirmation(2);
      await refresh();
    });
</script>

<main>
  <h1>Tezos bank dApp (Shadownet)</h1>

  {#if address}
    <p>Connected wallet: {address}</p>
    <p>Wallet balance: {balance} tez</p>
    <p>Balance in the bank: {bankBalance} tez</p>
    <p>
      <input type="number" bind:value={depositAmount} min="1" max="100" />
      <button onclick={() => send("Depositing...", "deposit", depositAmount)} disabled={!!busy}>Deposit</button>
      <button onclick={() => send("Withdrawing...", "withdraw", 0)} disabled={!!busy || bankBalance === 0}>Withdraw</button>
    </p>
    <p><button onclick={disconnect} disabled={!!busy}>Disconnect wallet</button></p>
    <p>Test tez: <a href="https://faucet.shadownet.teztnets.com/" target="_blank" rel="noreferrer">Shadownet faucet</a></p>
  {:else}
    <button onclick={connect} disabled={!!busy}>Connect wallet</button>
  {/if}

  {#if busy}<p role="status">{busy}</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
</main>
