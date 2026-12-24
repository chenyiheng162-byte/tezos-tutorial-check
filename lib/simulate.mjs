// Read-only check of the tutorial's contract: simulate deposit + withdraw as a public
// testnet account. There is no secret key anywhere and sign() always throws, so this
// code cannot send an operation.

export function readOnlySigner(publicKeyHash, publicKey) {
  return {
    publicKeyHash: async () => publicKeyHash,
    publicKey: async () => publicKey,
    secretKey: async () => undefined,
    sign: async () => {
      throw new Error('read-only signer: this tool never signs');
    },
  };
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * True when the node did not answer, which says nothing about the tutorial. HTTP 500 is left
 * out because Tezos nodes also use it to report that a contract call failed. A host name that
 * no longer exists is left out too: then the tutorial's own RPC address needs an update.
 */
export const isNodeProblem = (error) =>
  error?.cause?.code !== 'ENOTFOUND' && !/ENOTFOUND/.test(`${error?.message}`) &&
  (error?.name === 'TimeoutError' || /fetch failed|timed out|(RPC |\()(429|50[234])\b/.test(`${error?.message}`));

/** Runs `job`, and tries again if the public node was slow or refused. */
export async function withRetry(job, { attempts = 3, wait = pause } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await job();
    } catch (error) {
      if (attempt === attempts || !isNodeProblem(error)) throw error;
      await wait(5000 * attempt);
    }
  }
}

/** Any active baker is revealed and funded; its public key is public chain data. */
export async function publicAccount(rpcUrl, fetchImpl = fetch) {
  const head = `${rpcUrl}/chains/main/blocks/head/context`;
  const get = async (path) => {
    const response = await fetchImpl(`${head}/${path}`, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`RPC ${response.status} on ${path}`);
    return response.json();
  };
  const delegates = await get('delegates?active=true&with_minimal_stake=true');
  for (const address of delegates.slice(0, 10)) {
    const [publicKey, balance] = await Promise.all([
      get(`contracts/${address}/manager_key`),
      get(`contracts/${address}/balance`),
    ]);
    if (publicKey && Number(balance) > 5_000_000) return { address, publicKey };
  }
  throw new Error('no funded public account found on this network');
}

export async function simulate({ TezosToolkit, OpKind, rpcUrl, contractAddress }) {
  const { address, publicKey } = await publicAccount(rpcUrl);
  const Tezos = new TezosToolkit(rpcUrl);
  Tezos.setProvider({ signer: readOnlySigner(address, publicKey) });
  const contract = await Tezos.contract.at(contractAddress);
  const storage = await contract.storage();
  await storage.get(address);
  const deposit = contract.methodsObject.deposit().toTransferParams({ amount: 1 });
  const withdraw = contract.methodsObject.withdraw().toTransferParams();
  // Estimating them as one batch lets the withdrawal see the simulated deposit.
  const estimates = await Tezos.estimate.batch(
    [deposit, withdraw].map((params) => ({ kind: OpKind.TRANSACTION, ...params })),
  );
  return { account: address, gas: estimates.map((e) => e.gasLimit) };
}
