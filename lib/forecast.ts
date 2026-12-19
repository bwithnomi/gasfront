import { formatEther, isAddress, getAddress, type Address } from "viem";
import { normalize } from "viem/ens";
import { client } from "./chain";

export type WalletForecast = {
  address: string;
  ens: string | null;
  balanceEth: number;
  txCount: number;
  isContract: boolean;
  emoji: string;
  headline: string;
  details: string[];
  pressure: string;
  activity: string;
};

export class ForecastError extends Error {}

async function resolve(q: string): Promise<{ address: Address; ens: string | null }> {
  const input = q.trim();
  if (isAddress(input)) {
    const address = getAddress(input);
    const ens = await client.getEnsName({ address }).catch(() => null);
    return { address, ens };
  }
  if (/^[^\s]+\.[a-z]+$/i.test(input)) {
    let name: string;
    try {
      name = normalize(input);
    } catch {
      throw new ForecastError("That ENS name doesn't look valid.");
    }
    const address = await client.getEnsAddress({ name }).catch(() => null);
    if (!address) throw new ForecastError(`Couldn't find ${input} on ENS.`);
    return { address, ens: name };
  }
  throw new ForecastError("Enter a 0x address or an ENS name like vitalik.eth.");
}

export async function getForecast(q: string): Promise<WalletForecast> {
  const { address, ens } = await resolve(q);
  const [balance, txCount, code] = await Promise.all([
    client.getBalance({ address }),
    client.getTransactionCount({ address }),
    client.getCode({ address }).catch(() => undefined),
  ]);
  const balanceEth = Number(formatEther(balance));
  // EIP-7702 delegated wallets carry 0xef0100… code but are still people.
  const isContract = !!code && code !== "0x" && !code.toLowerCase().startsWith("0xef0100");
  const who = ens ?? `${address.slice(0, 6)}…${address.slice(-4)}`;
  const eth = balanceEth.toLocaleString(undefined, { maximumFractionDigits: balanceEth < 1 ? 4 : 1 });

  let emoji: string, headline: string;
  const details: string[] = [];

  if (isContract) {
    emoji = "🏭";
    headline = "Industrial zone. This is a contract, not a person.";
    details.push(`Holding ${eth} ETH. Weather is whatever the code says it is.`);
  } else if (txCount === 0 && balanceEth === 0) {
    emoji = "👻";
    headline = "Ghost town. Total calm, not even a breeze.";
    details.push("No transactions, no ETH. Either brand new or a burner from a forgotten airdrop farm.");
  } else if (txCount >= 5000) {
    emoji = "🌀";
    headline = "Category 5 degen hurricane.";
    details.push(`${txCount.toLocaleString()} transactions sent. This wallet doesn't sleep, and neither does its owner.`);
  } else if (balanceEth >= 1000) {
    emoji = "🐋";
    headline = "Massive whale high-pressure system.";
    details.push(`${eth} ETH sitting here. Smaller wallets nearby may feel the tides shift.`);
  } else if (txCount >= 1000) {
    emoji = "⛈️";
    headline = "Persistent storms. Heavy degen activity.";
    details.push(`${txCount.toLocaleString()} transactions. Airdrop farming conditions likely.`);
  } else if (balanceEth < 0.01 && txCount > 50) {
    emoji = "🏜️";
    headline = "Drought conditions. The portfolio has dried up.";
    details.push(`${txCount} transactions in, and only ${eth} ETH remains. The gas fees took the rest.`);
  } else if (balanceEth >= 10) {
    emoji = "☀️";
    headline = "Sunny and comfortable.";
    details.push(`A healthy ${eth} ETH. Light winds of ${txCount} transactions.`);
  } else if (txCount < 10) {
    emoji = "🌤️";
    headline = "Mild and mostly quiet.";
    details.push(`Only ${txCount} transaction${txCount === 1 ? "" : "s"} ever. A cautious climate.`);
  } else {
    emoji = "⛅";
    headline = "Partly cloudy with a chance of ape.";
    details.push(`${eth} ETH across ${txCount} transactions. Unremarkable, in a good way.`);
  }

  if (!isContract) {
    details.push(
      balanceEth > 0 && txCount > 0
        ? `Long-range outlook for ${who}: ${balanceEth > 1 ? "holding steady" : "one bad trade from a drought"}.`
        : `Long-range outlook for ${who}: unclear. Fog of war.`,
    );
  }

  return {
    address,
    ens,
    balanceEth,
    txCount,
    isContract,
    emoji,
    headline,
    details,
    pressure: `${eth} ETH`,
    activity: `${txCount.toLocaleString()} tx`,
  };
}
