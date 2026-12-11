import { CHAINS, builderCodeSuffix, toBaseUnits, PROOF_CHAIN, THESIS_REGISTRY_BASE } from "@frontrun/core";
import { and, asc, eq, isNull, lt } from "drizzle-orm";
import { BaseError, ContractFunctionRevertedError, createWalletClient, getAbiItem, http, keccak256, parseAbi, toBytes, type Abi, type AbiEvent, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { db, schema } from "./db/client";
import { env } from "./env";
import { logger } from "./logger";
import { evmClient } from "./onchain";
import { isPaperMode } from "./trading/service";
import { normalizePrivateKey } from "./trading/signer";

/**
 * Anchors each verified thesis on Arc, so anyone can check its text, price and position size weren't
 * changed after posting. This sits entirely outside the trading path: a chain problem here delays an
 * anchor and never blocks a post or a trade. Only the hash goes on-chain, so a deleted thesis's text
 * doesn't live there forever.
 */
export const THESIS_REGISTRY_ABI = parseAbi([
  "event ThesisAnchored(bytes32 indexed thesisHash, address indexed author, uint64 postedAt, uint256 priceAtPostE18, uint256 positionUsdAtPostE6)",
  "error NotRelayer()",
  "error ZeroHash()",
  "error ZeroAddress()",
  "error ZeroPostedAt()",
  "error AlreadyAnchored()",
  "function anchor(bytes32 thesisHash, address author, uint64 postedAt, uint256 priceAtPostE18, uint256 positionUsdAtPostE6)",
  "function anchoredAt(bytes32 thesisHash) view returns (uint64)",
  "function relayer() view returns (address)",
]);

const ANCHORED_EVENT = getAbiItem({ abi: THESIS_REGISTRY_ABI, name: "ThesisAnchored" });
const MAX_ATTEMPTS = 5;
/** Arc's RPC refuses log ranges much wider than this, so older lookups go chunk by chunk. */
const LOG_CHUNK_BLOCKS = 2_000n;
const LOG_CHUNKS = 25;
/** Below this the relayer could run dry, which only delays anchors, so it warns instead of stopping. */
const LOW_BALANCE_WEI = 300_000_000_000_000n;

export interface ThesisAnchorInput {
  id: string;
  author: string;
  chain: string;
  token: string;
  body: string;
  priceAtPost: string;
  positionUsdAtPost: string;
  postedAt: number;
}

/**
 * The exact text that gets hashed. Keys are written in a fixed order, because the hash has to come out
 * the same for anyone who recomputes it later.
 */
export function canonicalThesis(t: ThesisAnchorInput): string {
  return JSON.stringify({
    v: 1,
    id: t.id,
    author: t.author.toLowerCase(),
    chain: t.chain,
    token: t.token,
    body: t.body,
    priceAtPost: t.priceAtPost,
    positionUsdAtPost: t.positionUsdAtPost,
    postedAt: t.postedAt,
  });
}

export function thesisHash(canonical: string): Hex {
  return keccak256(toBytes(canonical));
}

export function anchorArgs(t: ThesisAnchorInput) {
  return [
    thesisHash(canonicalThesis(t)),
    t.author as Address,
    BigInt(t.postedAt),
    toBaseUnits(t.priceAtPost, 18),
    toBaseUnits(t.positionUsdAtPost, CHAINS.arc.usdcDecimals),
  ] as const;
}

export function anchoringEnabled(): boolean {
  const e = env();
  return !!(THESIS_REGISTRY_BASE && (e.ANCHOR_RELAYER_PRIVATE_KEY || e.GAS_TOPUP_PRIVATE_KEY));
}

/** Anything written to Arc comes from this one wallet: theses, position changes and reputation scores. */
export function relayerEnabled(): boolean {
  const e = env();
  return !!(e.ANCHOR_RELAYER_PRIVATE_KEY || e.GAS_TOPUP_PRIVATE_KEY);
}

/**
 * Without its own key the relayer shares the gas wallet that tops people up, and in December its proof writes on
 * Base emptied that wallet, so people couldn't fund their agents. While sharing, it leaves this much for them.
 */
const SHARED_GAS_RESERVE_WEI = 500_000_000_000_000n; // 0.0005 ETH: about 25 top-ups

/** The relayer is waiting for its wallet to be refilled. Not a fault of the thesis or score being written. */
export class RelayerLowOnGas extends Error {
  constructor() {
    super("The relayer is leaving the shared gas wallet's ETH for people's top-ups until it's refilled.");
    this.name = "RelayerLowOnGas";
  }
}

function relayerAccount() {
  const e = env();
  const key = e.ANCHOR_RELAYER_PRIVATE_KEY ?? e.GAS_TOPUP_PRIVATE_KEY;
  if (!key) throw new Error("No relayer key is configured.");
  return privateKeyToAccount(normalizePrivateKey(key));
}

/** Sends one write from the relayer and waits for it. Simulating first means a bad call costs no gas. */
export async function relayerWrite(call: { address: Address; abi: Abi; functionName: string; args: readonly unknown[] }): Promise<Hex> {
  const account = relayerAccount();
  const client = evmClient(PROOF_CHAIN);
  if (!env().ANCHOR_RELAYER_PRIVATE_KEY && (await client.getBalance({ address: account.address })) < SHARED_GAS_RESERVE_WEI) {
    throw new RelayerLowOnGas();
  }
  const { request } = await client.simulateContract({ account, address: call.address, abi: call.abi, functionName: call.functionName, args: call.args });
  const wallet = createWalletClient({ account, chain: base, transport: http(env().BASE_RPC_URL) });
  const hash = await wallet.writeContract({ ...request, dataSuffix: builderCodeSuffix() });
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 60_000 });
  if (receipt.status !== "success") throw new Error(`Transaction ${hash} reverted.`);
  return hash;
}

export async function sendAnchor(args: ReturnType<typeof anchorArgs>): Promise<Hex> {
  return relayerWrite({ address: THESIS_REGISTRY_BASE as Address, abi: THESIS_REGISTRY_ABI, functionName: "anchor", args });
}

/** Finds the transaction behind a write we know landed, looking back through recent blocks. */
export async function findLogTx(address: Address, event: AbiEvent, args: Record<string, unknown>): Promise<Hex> {
  const client = evmClient(PROOF_CHAIN);
  let toBlock = await client.getBlockNumber();
  for (let i = 0; i < LOG_CHUNKS && toBlock > 0n; i++) {
    const fromBlock = toBlock >= LOG_CHUNK_BLOCKS ? toBlock - LOG_CHUNK_BLOCKS + 1n : 0n;
    const logs = await client.getLogs({ address, event, args, fromBlock, toBlock });
    if (logs[0]?.transactionHash) return logs[0].transactionHash;
    toBlock = fromBlock - 1n;
    // Arc's public RPC starts refusing at a few requests a second.
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error("This record is on Arc, but too far back to find its transaction.");
}

/**
 * Returns the transaction behind an anchor that already landed, or null if the hash isn't anchored yet.
 * This covers a worker that died, or timed out, after sending but before saving the result.
 */
export async function findAnchorTx(hash: Hex): Promise<Hex | null> {
  const registry = THESIS_REGISTRY_BASE as Address;
  const anchoredAt = await evmClient(PROOF_CHAIN).readContract({ address: registry, abi: THESIS_REGISTRY_ABI, functionName: "anchoredAt", args: [hash] });
  if (anchoredAt === 0n) return null;
  return findLogTx(registry, ANCHORED_EVENT, { thesisHash: hash });
}

/**
 * A network, gas or relayer problem would hit every thesis alike, so it mustn't use up their retries.
 * Without this, a long outage would leave every thesis in the queue permanently unanchored.
 */
export function isThesisSpecificFailure(err: unknown): boolean {
  if (err instanceof RelayerLowOnGas) return false;
  if (!(err instanceof BaseError)) return true;
  const reverted = err.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
  return !!reverted && reverted.data?.errorName !== "NotRelayer";
}

/** Worker job. Theses are anchored one at a time, since they share the relayer's nonce. */
export async function anchorPendingTheses(limit = 10): Promise<number> {
  // Paper positions aren't real, so they never go on-chain as if they were.
  if (!anchoringEnabled() || isPaperMode()) return 0;
  const rows = await db()
    .select({ thesis: schema.theses, wallet: schema.wallets.address })
    .from(schema.theses)
    .innerJoin(schema.wallets, and(eq(schema.wallets.userId, schema.theses.userId), eq(schema.wallets.chainType, "evm"), eq(schema.wallets.isEmbedded, true)))
    .where(
      and(
        eq(schema.theses.verified, true),
        isNull(schema.theses.anchorTx),
        isNull(schema.theses.deletedAt),
        isNull(schema.theses.hiddenAt),
        lt(schema.theses.anchorAttempts, MAX_ATTEMPTS),
      ),
    )
    .orderBy(asc(schema.theses.ts))
    .limit(limit);
  if (!rows.length) return 0;

  const balance = await evmClient(PROOF_CHAIN).getBalance({ address: relayerAccount().address }).catch(() => null);
  if (balance !== null && balance < LOW_BALANCE_WEI) {
    logger.error({ balanceWei: balance.toString() }, "ALERT: the proof wallet is running low on ETH on Base");
  }

  for (const { thesis, wallet } of rows) {
    const input: ThesisAnchorInput = {
      id: thesis.id,
      author: wallet,
      chain: thesis.tokenChain,
      token: thesis.tokenAddr,
      body: thesis.body,
      priceAtPost: thesis.priceAtPost,
      positionUsdAtPost: thesis.positionUsdAtPost,
      postedAt: Math.floor(thesis.ts.getTime() / 1000),
    };
    const payload = canonicalThesis(input);
    const hash = thesisHash(payload);
    try {
      const txHash = (await findAnchorTx(hash)) ?? (await sendAnchor(anchorArgs(input)));
      await db()
        .update(schema.theses)
        .set({ anchorTx: txHash, anchorHash: hash, anchorPayload: payload, anchoredAt: new Date(), anchorChain: PROOF_CHAIN })
        .where(eq(schema.theses.id, thesis.id));
      logger.info({ thesisId: thesis.id, txHash }, "thesis anchored");
    } catch (err) {
      const message = err instanceof Error ? err.message.slice(0, 200) : String(err);
      if (!isThesisSpecificFailure(err)) {
        logger.warn({ thesisId: thesis.id, err: message }, "anchoring paused until the next run");
        break;
      }
      await db().update(schema.theses).set({ anchorAttempts: thesis.anchorAttempts + 1 }).where(eq(schema.theses.id, thesis.id));
      logger.warn({ thesisId: thesis.id, attempt: thesis.anchorAttempts + 1, err: message }, "anchor failed");
    }
  }
  return rows.length;
}
