import { createPublicClient, fallback, http } from "viem";
import { mainnet } from "viem/chains";

// Free, keyless public RPCs. viem tries them in order and falls back on failure.
// Set RPC_URL in Vercel to put your own (also free-tier) endpoint first.
const urls = [
  process.env.RPC_URL,
  "https://ethereum-rpc.publicnode.com",
  "https://eth.llamarpc.com",
  "https://rpc.ankr.com/eth",
  "https://cloudflare-eth.com",
].filter(Boolean) as string[];

export const client = createPublicClient({
  chain: mainnet,
  transport: fallback(
    urls.map((u) => http(u, { timeout: 8_000, retryCount: 0, batch: { batchSize: 30 } })),
    { rank: false },
  ),
});
