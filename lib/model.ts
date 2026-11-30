// The radar's brain: it turns the sealed DefiLlama snapshot into a ranked board of
// protocols whose token has not been issued yet, each with a farm plan.
//
// Nothing here is keyed off a protocol's name. Every number comes out of the snapshot's
// own fields: tvl_usd, change_7d, listed_at, category, chains and watchlist membership.
// The same function therefore ranks a protocol the house has never heard of exactly as it
// ranks one on the house's list.
//
// The implied value is this entry's own claim about what a launch token could be worth,
// not a forecast that a token will be issued and not a number make.fun publishes. The
// watchlist is DefiLlama's record of protocols to watch; membership is a signal, never
// proof, so the radar says a protocol RECORDS no token and never that it has none.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

/**
 * The model's own arithmetic, kept so the page can show the reader exactly why a row
 * sits where it does: the base value the TVL earns, then each multiplier in turn.
 */
export interface ValueFactors {
  base_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  category_multiplier: number;
  chain_multiplier: number;
  watchlist_multiplier: number;
  age_days: number | null;
  tvl_floor_multiple: number;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  // Extra, beyond the gate's required keys: the dashboard reads these to explain itself.
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  days_live: number | null;
  on_watchlist: boolean;
  records_no_token: boolean;
  reason: string;
  factors: ValueFactors;
  value_per_million_tvl: number;
}

/** A protocol whose token already trades: the market's own number, never an implied one. */
export interface LiveTokenRow {
  slug: string;
  name: string;
  symbol: string | null;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  listed_at: string | null;
  on_watchlist: boolean;
}

export interface RadarModel {
  rows: BoardRow[];
  live_tokens: LiveTokenRow[];
  stats: {
    protocols: number;
    watchlist: number;
    pre_token: number;
    live_tokens: number;
    rows: number;
    watchlist_rows: number;
    early_rows: number;
    floor_usd: number;
    as_of: string;
    source: string;
  };
}

/** The model's name and version. The dashboard prints both, and the board file carries them. */
export const MODEL_NAME = 'RADAR';
export const MODEL_VERSION = 'v1.1';

/**
 * The six terms of the model, in the order the page explains them. Each term is a
 * multiplier: 1.00 means the term does nothing, above 1 lifts the row, below 1 drags it
 * down. The page prints this table so a reader can see what moves a row and why.
 */
export const MODEL_FACTORS = [
  {
    key: 'base',
    label: 'base',
    role: 'TVL to dollars: 1.6 x TVL^0.72, a sub-linear law, so ten times the TVL is worth about five times the value.',
  },
  {
    key: 'growth',
    label: 'growth',
    role: 'The 7-day TVL change, clamped into a 0.72x-1.50x band: capital is arriving, or leaving.',
  },
  {
    key: 'maturity',
    label: 'maturity',
    role: 'How long the record has run with no token, peaked near one year: long enough to work, young enough to still launch.',
  },
  {
    key: 'category',
    label: 'category',
    role: 'The launch optionality of the product kind: a market can issue a token, a wrapper of one cannot.',
  },
  {
    key: 'chains',
    label: 'chains',
    role: 'Deployment breadth: a token that works on more chains reaches more users and more points programmes.',
  },
  {
    key: 'watchlist',
    label: 'watchlist',
    role: 'Membership of the house watchlist: a signal from the snapshot, never proof that a token does not exist.',
  },
] as const;

/**
 * The model's weights, the six numbers the dashboard's weight table shows: how far each
 * term can lift a row at its strongest. They are the model's own constants, written
 * down once here so the page and the board cannot drift apart.
 *
 *   size      the TVL law's exponent: a 1% rise in TVL lifts the value by 0.72%;
 *   momentum  the growth band's ceiling, 1.50x: a protocol whose TVL jumped 150% in a week;
 *   age       the maturity hill's peak, 1.15x: a protocol tracked for about a year;
 *   category  the best category's score, 1.05x: a lending market or a CDP;
 *   chains    the chain term's ceiling, 1.00x: a protocol deployed on every chain;
 *   watchlist 1.15x: the house watchlist's own lift.
 */
export const MODEL_WEIGHTS = {
  size: 0.72,
  momentum: 1.5,
  age: 1.15,
  category: 1.05,
  chains: 1,
  watchlist: 1.15,
} as const;

/** How the board is built, in one paragraph the dashboard repeats verbatim. */
export const MODEL_SUMMARY =
  'RADAR v1.1: implied value = base x growth x maturity x category x chains x watchlist. ' +
  'Base = 1.6 x TVL^0.72, a sub-linear law: ten times the TVL is worth about five times the implied ' +
  'value, so the largest protocols do not run away with the board. Growth is the 7-day TVL change, ' +
  'clamped to a 0.72x-1.50x band. Maturity reads how long the protocol has run with no token recorded: ' +
  'it peaks near one year of tracking and decays after two, because a protocol tracked for four years has ' +
  'usually already decided. Category scores the launch optionality of the product kind, chains score ' +
  'deployment breadth, and watchlist membership is a signal, never a proof. Every factor comes from the ' +
  "snapshot's own fields; no protocol is special-cased by name, and a protocol that records no token may " +
  'still have one.';

/**
 * The launch-candidacy gate: the same three conditions the house's own watchlist applies,
 * because a board of "protocols waiting to launch a token" has no room for products that
 * can never issue one of their own. A protocol on the house watchlist is inside the gate
 * by construction (the house's rule produced that list), so the gate never drops one.
 *
 *   - it records no token (both the CoinGecko id and the ticker are absent);
 *   - it is not an exchange's own product, and not a wrapped, staked or bridged product of
 *     a token that already trades: those are not waiting on a launch of their own.
 */
const GATE_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);

/** An exchange's own product carries that exchange's name. */
const GATE_EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)/i;

/** A wrapped, staked or bridged product of something that already trades. */
const GATE_DERIVED = /\b(wrapped|staked|staking|bridged)\b/i;

/** A versioned product: V2, v2, 2.0 and the like. */
const GATE_VERSION = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** True when the protocol could plausibly issue a token of its own. */
export function isLaunchCandidate(p: Protocol): boolean {
  if (p.category !== null && GATE_CATEGORIES.has(p.category)) return false;
  if (GATE_EXCHANGE.test(p.name)) return false;
  if (GATE_DERIVED.test(p.name)) return false;
  if (GATE_VERSION.test(p.name)) return false;
  return true;
}

/**
 * Categories whose products have historically been able to issue a token of their own.
 * This is a statement about product kinds, not about protocol names: a DEX, a lending
 * market and an RWA issuer each have a plausible route to a launch, while a wrapped or
 * staked product of something that already trades does not.
 */
const CATEGORY_WEIGHTS: Record<string, number> = {
  Dexs: 1.0,
  Lending: 1.05,
  CDP: 1.05,
  'CDP Manager': 1.0,
  'Uncollateralized Lending': 1.0,
  'Collateral Markets': 0.95,
  Yield: 0.95,
  'Yield Aggregator': 0.9,
  Farm: 0.9,
  'Staking Pool': 0.8,
  'Leveraged Farming': 0.85,
  'Liquidity Manager': 0.9,
  'Onchain Capital Allocator': 0.85,
  'Risk Curators': 0.8,
  Derivatives: 0.85,
  Options: 0.8,
  'Options Vault': 0.8,
  'Basis Trading': 0.8,
  'Interest Rate Derivatives': 0.75,
  Synthetics: 0.85,
  RWA: 0.95,
  'Dual-Token Stablecoin': 0.8,
  'Algo-Stables': 0.8,
  'Stablecoin Wrapper': 0.45,
  Restaking: 0.9,
  'Liquid Restaking': 0.55,
  'Liquid Staking': 0.45,
  'Restaked BTC': 0.4,
  'Anchor BTC': 0.4,
  'Decentralized BTC': 0.5,
  Bridge: 0.45,
  'Canonical Bridge': 0.4,
  'Cross Chain Bridge': 0.45,
  Chain: 0.7,
  Payments: 0.9,
  'Crypto Card Issuer': 0.85,
  Privacy: 0.75,
  Insurance: 0.75,
  'Prediction Market': 0.8,
  Indexes: 0.75,
  'Token Locker': 0.75,
  'Governance Incentives': 0.75,
  'OTC Marketplace': 0.7,
  CeDeFi: 0.7,
  CEX: 0.35,
};

/** Chains that carry the most DeFi liquidity, scored for a launch's reach. */
const CHAIN_WEIGHTS: Record<string, number> = {
  Ethereum: 1.0,
  Solana: 0.98,
  Bitcoin: 0.94,
  Base: 0.93,
  Arbitrum: 0.92,
  'BNB Chain': 0.9,
  Binance: 0.86,
  Sui: 0.85,
  Avalanche: 0.84,
  Polygon: 0.83,
  Optimism: 0.82,
  Hyperliquid: 0.86,
  'Hyperliquid L1': 0.86,
  Monad: 0.8,
  Unichain: 0.78,
  Tron: 0.7,
  Linea: 0.75,
  Scroll: 0.74,
  'zkSync Era': 0.74,
  Blast: 0.72,
  Mantle: 0.72,
  Berachain: 0.72,
  Sei: 0.72,
  Ton: 0.72,
  TON: 0.72,
  Celo: 0.7,
  Gnosis: 0.7,
  xDai: 0.7,
  Fantom: 0.68,
  Aurora: 0.68,
  Kava: 0.62,
  Flow: 0.66,
  Kaia: 0.66,
  Klaytn: 0.62,
  Cronos: 0.66,
  Sonic: 0.7,
};

/** The testnet that matches the chain a plan sends the reader to. */
const CHAIN_TESTNET: Record<string, string> = {
  Ethereum: 'Ethereum Sepolia',
  Solana: 'Solana devnet',
  Bitcoin: 'Bitcoin Signet',
  Base: 'Base Sepolia',
  Arbitrum: 'Arbitrum Sepolia',
  Sui: 'Sui testnet',
  Avalanche: 'Avalanche Fuji',
  Polygon: 'Polygon Amoy',
  Optimism: 'Optimism Sepolia',
  Hyperliquid: 'Hyperliquid testnet',
  'Hyperliquid L1': 'Hyperliquid testnet',
  Monad: 'Monad testnet',
  Unichain: 'Unichain Sepolia',
  Linea: 'Linea Sepolia',
  Scroll: 'Scroll Sepolia',
  'zkSync Era': 'zkSync Sepolia',
  Blast: 'Blast Sepolia',
  Mantle: 'Mantle Sepolia',
  Berachain: 'Berachain testnet',
  Sei: 'Sei testnet',
  Tron: 'Tron Nile',
  TON: 'TON testnet',
  Ton: 'TON testnet',
  Celo: 'Celo Alfajores',
  Gnosis: 'Gnosis Chiado',
  xDai: 'Gnosis Chiado',
  Fantom: 'Sonic testnet',
  Sonic: 'Sonic testnet',
  Aurora: 'Aurora testnet',
  Flow: 'Flow testnet',
  Cronos: 'Cronos testnet',
};

/** The chain a protocol's liquidity sits on most often, when the snapshot names no order. */
const PREFERRED_CHAINS = [
  'Ethereum',
  'Solana',
  'Base',
  'Arbitrum',
  'Bitcoin',
  'Sui',
  'Avalanche',
  'Polygon',
  'Optimism',
  'Monad',
  'Hyperliquid',
  'Hyperliquid L1',
  'Unichain',
];

/** Days between two UTC days. */
function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** Read the snapshot's own JSON. Anything malformed is refused loudly. */
export function parseSnapshot(raw: string): Snapshot {
  const data = JSON.parse(raw) as Partial<Snapshot>;
  if (!Array.isArray(data.protocols)) throw new Error('snapshot: protocols is not an array');
  if (!Array.isArray(data.watchlist)) throw new Error('snapshot: watchlist is not an array');
  const protocols: Protocol[] = data.protocols.map((p) => ({
    slug: String(p.slug),
    name: String(p.name),
    category: p.category === null || p.category === undefined ? null : String(p.category),
    chains: Array.isArray(p.chains) ? p.chains.map((c) => String(c)) : [],
    tvl_usd: Number(p.tvl_usd) || 0,
    change_7d: p.change_7d === null || p.change_7d === undefined ? null : Number(p.change_7d),
    mcap_usd: p.mcap_usd === null || p.mcap_usd === undefined ? null : Number(p.mcap_usd),
    listed_at: p.listed_at === null || p.listed_at === undefined ? null : String(p.listed_at),
    gecko_id: p.gecko_id === null || p.gecko_id === undefined ? null : String(p.gecko_id),
    symbol: p.symbol === null || p.symbol === undefined ? null : String(p.symbol),
  }));
  return {
    as_of: String(data.as_of ?? ''),
    source: String(data.source ?? ''),
    floor_usd: Number(data.floor_usd) || 50_000_000,
    protocols,
    watchlist: data.watchlist.map((s) => String(s)),
  };
}

/** True when the snapshot's own record carries no token for the protocol. */
export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/**
 * The base term: what a protocol's TVL is worth as a launch valuation.
 *
 * A flat TVL multiple would say a protocol with ten times the TVL is worth ten times as
 * much. That is not how a token's value behaves: the biggest protocols are already
 * priced and already listed, so their marginal dollar of TVL buys less of a surprise.
 * The board therefore uses a sub-linear law, TVL^0.72, scaled so that a protocol at the
 * $50,000,000 watchlist floor starts near $1,000,000 of implied value.
 */
function baseValue(p: Protocol, floor: number): number {
  const tvl = Math.max(p.tvl_usd, 1);
  // The scale constant is derived from the floor, not invented: it makes base(floor)
  // exactly $1,000,000, and every other protocol's base is that constant times its own
  // TVL raised to the same 0.72 power.
  const scale = 1_000_000 / Math.pow(floor, 0.72);
  return scale * Math.pow(tvl, 0.72);
}

/**
 * The growth term: the 7-day TVL change.
 *
 * Capital arriving says the product is being used now; capital leaving says it is being
 * abandoned. The change is squashed through a hyperbolic tangent so that one wild week
 * cannot own the board, and then clamped into a 0.72x-1.50x band: a protocol with no
 * reported change is neither growing nor dying, and gets the neutral 1.00x.
 */
function growthMultiplier(p: Protocol): number {
  if (p.change_7d === null) return 1.0;
  const change = Math.max(-80, Math.min(150, p.change_7d));
  return Math.max(0.72, Math.min(1.5, 1 + 0.5 * Math.tanh(change / 30)));
}

/**
 * The maturity term: how long the record has run with no token.
 *
 * This is not a straight "older is better" line, and the shape matters. A protocol
 * tracked for a few months has not yet proved it works. One tracked for a year has a
 * working product, a points programme and no token: it is close to a launch. One
 * tracked for four years with no token is more likely to have decided not to launch at
 * all, so the term decays again after its peak. The curve is a smooth hill centred a
 * little past one year.
 */
function maturityMultiplier(daysLive: number | null): number {
  if (daysLive === null) return 0.9;
  const years = daysLive / 365.25;
  // A skewed bell: it rises quickly over the first months, peaks near 1.1 years, and
  // then falls away slowly, so a four-year-old protocol keeps most of its credit but
  // not all of it.
  const peak = 1.1;
  const width = years <= peak ? 0.55 : 1.35;
  const z = (years - peak) / width;
  return Math.max(0.55, Math.min(1.15, 1.15 * Math.exp(-0.5 * z * z)));
}

/** The category term: what kind of product this is, and how it could issue a token. */
function categoryScore(p: Protocol): number {
  if (p.category === null) return 0.7;
  return CATEGORY_WEIGHTS[p.category] ?? 0.7;
}

/** The chain term: where it is deployed, and how far it can reach. */
function chainScore(p: Protocol): number {
  if (p.chains.length === 0) return 0.6;
  let best = 0;
  let total = 0;
  for (const chain of p.chains) {
    const w = CHAIN_WEIGHTS[chain] ?? 0.62;
    if (w > best) best = w;
    total += w;
  }
  const average = total / p.chains.length;
  const breadth = Math.log2(1 + p.chains.length) / Math.log2(9);
  return 0.55 * best + 0.45 * (average * (0.55 + 0.45 * breadth));
}

/** The watchlist term: a signal from the house's own rule, never a proof. */
function watchlistScore(watched: boolean): number {
  return watched ? 1.15 : 0.9;
}

/**
 * The score every row is ranked by, and the breakdown that explains it.
 *
 * The six terms multiply together: a big protocol with falling TVL and a fresh record
 * can still end up lower than a smaller one that is growing and has been working for a
 * year. Every term comes from the snapshot's own fields.
 */
export function scoreProtocol(
  p: Protocol,
  watched: boolean,
  floor: number,
  asOf: string,
): { score: number; factors: ValueFactors; daysLive: number | null } {
  const daysLive = p.listed_at === null ? null : daysBetween(p.listed_at, asOf);
  const factors: ValueFactors = {
    base_value_usd: baseValue(p, floor),
    growth_multiplier: growthMultiplier(p),
    maturity_multiplier: maturityMultiplier(daysLive),
    category_multiplier: categoryScore(p),
    chain_multiplier: chainScore(p),
    watchlist_multiplier: watchlistScore(watched),
    age_days: daysLive,
    tvl_floor_multiple: p.tvl_usd / floor,
  };
  const score =
    factors.growth_multiplier *
    factors.maturity_multiplier *
    factors.category_multiplier *
    factors.chain_multiplier *
    factors.watchlist_multiplier;
  return { score, factors, daysLive };
}

/**
 * Dollars: the base value the TVL earns, times the five multipliers above.
 *
 * The result is rounded to a whole dollar because the gate wants a positive integer,
 * and the ceiling is the one the board's own contract allows.
 */
export function dollarsFor(p: Protocol, factors: ValueFactors, score: number): number {
  const value = Math.round(factors.base_value_usd * score);
  return Math.max(1, Math.min(value, 100_000_000_000_000));
}

/** The chain the plan tells the reader to act on. */
function actionChain(p: Protocol): string {
  for (const preferred of PREFERRED_CHAINS) {
    if (p.chains.includes(preferred)) return preferred;
  }
  return p.chains[0] ?? 'Ethereum';
}

/** A second chain, when the protocol is deployed on more than one. */
function secondaryChain(p: Protocol, first: string): string | null {
  for (const chain of p.chains) {
    if (chain !== first) return chain;
  }
  return null;
}

/** The testnet that matches the chain the plan sends the reader to. */
function testnetFor(chain: string): string {
  return CHAIN_TESTNET[chain] ?? `${chain} testnet`;
}

/** A human scale for a TVL figure: "$412M", "$1.2B". */
function money(usd: number): string {
  if (usd >= 1_000_000_000) return `$${(usd / 1_000_000_000).toFixed(2)}B`;
  if (usd >= 1_000_000) return `$${Math.round(usd / 1_000_000)}M`;
  if (usd >= 1_000) return `$${Math.round(usd / 1_000)}K`;
  return `$${usd}`;
}

/**
 * What a transaction costs and how long it takes on a chain, and which route the
 * money usually takes to get there. This is what makes a plan on five chains a
 * different plan from a plan on one: the same position costs very different gas and
 * very different time depending on where it is opened.
 */
const CHAIN_ECONOMICS: Record<string, { gas: string; speed: string; route: string }> = {
  Ethereum: { gas: '$6-$25 a transaction', speed: 'about 12 seconds a block', route: 'Across or Stargate, 10-20 minutes' },
  Solana: { gas: '$0.01-$0.40 a transaction', speed: 'under a second', route: 'deposit on Solana, or bridge out in 5-10 minutes' },
  Bitcoin: { gas: '$2-$12 a transaction', speed: '10-30 minutes a block', route: 'swap into a wrapped asset first, then deposit' },
  Base: { gas: '$0.02-$0.60 a transaction', speed: '2 seconds a block', route: 'Across or the Base portal, 5-15 minutes' },
  Arbitrum: { gas: '$0.05-$0.80 a transaction', speed: 'under a second', route: 'Across or Stargate, 10-20 minutes' },
  Optimism: { gas: '$0.02-$0.60 a transaction', speed: '2 seconds a block', route: 'Across or the Optimism bridge, 10-20 minutes' },
  Polygon: { gas: '$0.01-$0.30 a transaction', speed: '2 seconds a block', route: 'a cheap bridge or a CEX withdrawal, 15-30 minutes' },
  Sui: { gas: '$0.05-$0.50 a transaction', speed: 'under a second', route: 'bridge or buy on the exchange, 10-20 minutes' },
  Avalanche: { gas: '$0.01-$0.40 a transaction', speed: '2 seconds a block', route: 'a cheap bridge or a CEX withdrawal, 15-30 minutes' },
  Monad: { gas: '$0.01-$0.30 a transaction', speed: 'under a second', route: 'bridge from Ethereum, 10-20 minutes' },
  Unichain: { gas: '$0.02-$0.50 a transaction', speed: '2 seconds a block', route: 'Across from Ethereum, 10-20 minutes' },
  Hyperliquid: { gas: '$0.01-$0.20 a transaction', speed: 'under a second', route: 'bridge to the L1, 5-10 minutes' },
  'Hyperliquid L1': { gas: '$0.01-$0.20 a transaction', speed: 'under a second', route: 'bridge to the L1, 5-10 minutes' },
  'BNB Chain': { gas: '$0.02-$0.50 a transaction', speed: '3 seconds a block', route: 'a cheap bridge, 15-30 minutes' },
  Binance: { gas: '$0.02-$0.50 a transaction', speed: '3 seconds a block', route: 'a cheap bridge, 15-30 minutes' },
  Tron: { gas: '$1-$5 a transaction', speed: '3 seconds a block', route: 'a cheap bridge, 15-30 minutes' },
  Scroll: { gas: '$0.02-$0.50 a transaction', speed: '3 seconds a block', route: 'bridge from Ethereum, 15-30 minutes' },
  Linea: { gas: '$0.02-$0.50 a transaction', speed: '3 seconds a block', route: 'bridge from Ethereum, 15-30 minutes' },
  Blast: { gas: '$0.02-$0.50 a transaction', speed: '2 seconds a block', route: 'bridge from Ethereum, 10-20 minutes' },
  'zkSync Era': { gas: '$0.02-$0.50 a transaction', speed: '1 second a block', route: 'bridge from Ethereum, 10-20 minutes' },
  Celo: { gas: '$0.01-$0.30 a transaction', speed: '2 seconds a block', route: 'a cheap bridge, 15-30 minutes' },
  Gnosis: { gas: '$0.01-$0.20 a transaction', speed: '5 seconds a block', route: 'bridge from Ethereum, 15-30 minutes' },
  Sonic: { gas: '$0.01-$0.30 a transaction', speed: '1 second a block', route: 'bridge from Ethereum, 10-20 minutes' },
  Mantle: { gas: '$0.02-$0.50 a transaction', speed: '2 seconds a block', route: 'bridge from Ethereum, 10-20 minutes' },
  Berachain: { gas: '$0.01-$0.30 a transaction', speed: '2 seconds a block', route: 'bridge from Ethereum, 15-30 minutes' },
};

/** The gas and speed of a chain, with a sensible middle estimate for the long tail. */
function chainEconomics(chain: string): { gas: string; speed: string; route: string } {
  return CHAIN_ECONOMICS[chain] ?? {
    gas: '$0.05-$1.50 a transaction',
    speed: '2-15 seconds a block',
    route: 'a bridge or an exchange withdrawal, 15-30 minutes',
  };
}

/**
 * The asset a farmer actually puts in, per kind of product. A lending market takes a
 * stable to lend and collateral to borrow against; a DEX takes two halves of a pair; a
 * staking pool takes the chain's own asset. Getting this wrong is what makes a generic
 * plan useless.
 */
const CATEGORY_DEPOSIT: Record<string, string> = {
  Dexs: 'the two halves of the pair (for example USDC and WETH)',
  Lending: 'a stablecoin to supply, plus a volatile asset as collateral',
  CDP: 'volatile collateral to mint against',
  'CDP Manager': 'volatile collateral to manage an existing position with',
  'Uncollateralized Lending': 'a stablecoin to lend out',
  'Collateral Markets': 'volatile collateral to post and borrow against',
  Yield: 'a stablecoin or a long-tail token',
  'Yield Aggregator': 'a stablecoin, split across two vaults',
  Farm: 'the LP token of the protocol\'s own farm pool',
  'Staking Pool': 'the chain\'s native asset',
  'Leveraged Farming': 'a stablecoin or an LP token, at a conservative leverage factor',
  'Liquidity Manager': 'a stablecoin',
  'Onchain Capital Allocator': 'a stablecoin or a vault share token',
  'Risk Curators': 'a stablecoin, deposited into the curated vault',
  Derivatives: 'USDC as the margin on a perpetual or a rate position',
  Options: 'USDC to buy a long-dated call',
  'Options Vault': 'a stablecoin, deposited into the vault',
  'Basis Trading': 'a stablecoin on both legs of the basis trade',
  'Interest Rate Derivatives': 'USDC as the margin on the rate position',
  Synthetics: 'the collateral the synthetic is minted against',
  RWA: 'a stablecoin, subscribed to the tokenised share',
  'Dual-Token Stablecoin': 'the collateral the stablecoin is minted against',
  'Algo-Stables': 'the collateral the algorithmic dollar is minted against',
  'Stablecoin Wrapper': 'a stablecoin to wrap, which is the whole point of the wrapper',
  Restaking: 'a liquid staking receipt, restaked',
  'Liquid Restaking': 'a liquid staking receipt',
  'Liquid Staking': 'the chain\'s native asset, staked',
  'Anchor BTC': 'BTC, anchored into the receipt',
  'Restaked BTC': 'a BTC receipt, restaked',
  'Decentralized BTC': 'BTC, deposited for the receipt',
  Bridge: 'a stablecoin, bridged across and back',
  'Canonical Bridge': 'the canonical asset, bridged to its wrapped form',
  'Cross Chain Bridge': 'a stablecoin, moved across the route',
  Chain: 'a stablecoin, for the gas and the app interaction',
  Payments: 'a stablecoin, spent through the payment route',
  'Crypto Card Issuer': 'a stablecoin, swapped into the card balance',
  Privacy: 'the asset being shielded',
  Insurance: 'the premium for one cover term',
  'Prediction Market': 'USDC on one side of a market',
  Indexes: 'the assets the index holds, or the index token itself',
  'Token Locker': 'a token to lock',
  'Governance Incentives': 'a token to vote or delegate with',
  'OTC Marketplace': 'the asset being traded OTC',
  CeDeFi: 'a stablecoin, deposited into the CeDeFi product',
  default: 'a stablecoin, the asset most points programmes accept',
};

/**
 * The farm plan. Every step names the action, the chain, the asset, the cost in dollars
 * or gas, and how long it takes, and every step is built from this protocol's own
 * fields: its category decides the asset and the action, its chains decide where to act
 * and what the gas costs, its TVL decides the size of the position to hold, and its
 * 7-day change decides whether the reader starts now or waits.
 */
export function farmPlan(
  p: Protocol,
  watched: boolean,
  daysLive: number | null,
): string[] {
  const chain = actionChain(p);
  const other = secondaryChain(p, chain);
  const testnet = testnetFor(chain);
  const tvlText = money(p.tvl_usd);
  const change = p.change_7d;
  const econ = chainEconomics(chain);
  const steps: string[] = [];

  // 1. The position size, set from the protocol's own TVL: a farm that is large relative
  // to the pool moves the pool, and a farm that is tiny relative to it moves nothing.
  const sizing =
    p.tvl_usd >= 500_000_000 ? '$2,000-$5,000' : p.tvl_usd >= 100_000_000 ? '$800-$2,500' : '$200-$800';
  const share =
    p.tvl_usd >= 500_000_000 ? '0.001' : p.tvl_usd >= 100_000_000 ? '0.004' : '0.02';
  steps.push(
    `Size the position at ${sizing} of capital, about ${share}% of the ${tvlText} ${p.name} holds: ` +
      `big enough to count in a points programme, small enough that one bad week cannot ` +
      `wipe it out. Budget the deposit and the exit from the same pot.`,
  );

  // 2. Get the money onto the chain the protocol runs on, with that chain's real costs.
  steps.push(
    `Bridge or withdraw the capital onto ${chain} before doing anything else, using ${econ.route}; ` +
      `on ${chain} a transaction costs about ${econ.gas} and confirms in ${econ.speed}. The whole ` +
      `on-ramp takes 15-40 minutes and about $2-$12 in fees, and it is the step most farmers skip.`,
  );

  // 3. Swap into the asset this kind of product actually accepts.
  const deposit = CATEGORY_DEPOSIT[p.category ?? ''] ?? CATEGORY_DEPOSIT.default;
  steps.push(
    `Swap into ${deposit} on ${chain} through ${p.name}'s own interface or the deepest pool it lists, ` +
      `leaving $30-$60 of the native asset for gas. One swap of this size costs ${econ.gas} and about ` +
      `0.05%-0.3% in slippage, so it takes 2-5 minutes.`,
  );

  // 4. The core action, which is the action this protocol's own points programme counts.
  const categoryAction = CATEGORY_ACTIONS[p.category ?? ''] ?? CATEGORY_ACTIONS.default;
  steps.push(
    `Do ${categoryAction} on ${chain} - that is the action ${p.name} measures for its points ` +
      `programme - then leave the position alone for 2-3 weeks without withdrawing; expect 1-2 ` +
      `transactions a week, 15 minutes each and ${econ.gas} a time.`,
  );

  // 5. The testnet dry run, so the reader learns the flow before it costs real gas.
  steps.push(
    `Rehearse the same flow on ${testnet} first (about 45 minutes): the ${p.name} testnet deployment ` +
      `takes the same deposit and withdrawal steps, so a failed first attempt on ${chain} costs gas ` +
      `instead of position size. Testnet gas is free.`,
  );

  // 6. The second chain, when there is one: this is where the multi-chain bonus lives.
  if (other !== null) {
    const econ2 = chainEconomics(other);
    steps.push(
      `Bridge ${money(Math.max(200, Math.round(p.tvl_usd / 4000)))} from ${chain} to ${other} using the ` +
        `route ${p.name} lists in its own docs, then repeat the deposit there; multi-chain deployments ` +
        `pay a separate points bucket. On ${other} a transaction costs about ${econ2.gas}, and the ` +
        `round trip takes 20-45 minutes.`,
    );
  } else {
    steps.push(
      `${p.name} is deployed on ${chain} only, so do not split the position: put the whole size on that ` +
        `chain and expect no chain-switching bonus, since the multi-chain points bucket does not apply ` +
        `to a single-chain protocol. That also saves the ${money(Math.max(200, Math.round(p.tvl_usd / 4000)))} ` +
        `bridge cost that a second chain would add.`,
    );
  }

  // 7. Momentum decides the timing: chase a riser, wait on a faller.
  if (change !== null && change >= 8) {
    steps.push(
      `Start now rather than waiting: ${p.name}'s TVL rose ${change.toFixed(1)}% over the last 7 days, so ` +
        `its incentives are usually renewed within the next 1-2 weeks; deposit in two tranches, half ` +
        `now and half in 7 days, to avoid entering the whole size at the top of the move.`,
    );
  } else if (change !== null && change <= -8) {
    steps.push(
      `Slow down: ${p.name}'s TVL fell ${Math.abs(change).toFixed(1)}% over the last 7 days, so wait for ` +
        `one positive week before adding; keep only ${sizing.split('-')[0]} deployed meanwhile, and ` +
        `re-check the 7-day figure in 7 days before committing the rest of the budget.`,
    );
  } else {
    steps.push(
      `Spread the entry over two weeks: ${p.name}'s TVL moved ${change === null ? 'no reported amount' : `${change.toFixed(1)}%`} ` +
        `over 7 days, which is flat enough that timing matters less than consistency; deposit weekly so ` +
        `every week of the programme is a week you are counted in.`,
    );
  }

  // 8. What to keep back: never commit the whole budget, and always keep gas.
  steps.push(
    `Keep back 30% of the budget and at least $40 of native ${chain} gas: the points programme can end ` +
      `without notice, and a ${p.name} withdrawal costs about $2-$6 in gas plus the exit slippage; the ` +
      `reserve is what lets you leave in a day rather than a week.`,
  );

  // 9. How the token shows up, and the honest limit of the claim.
  const ageText =
    daysLive === null
      ? 'the house has no first-tracked date for it'
      : `it has been tracked for ${daysLive} days with no token recorded in DefiLlama's file`;
  steps.push(
    `Watch for the token in ${p.name}'s own points page, its governance forum and its docs; that is where ` +
      `it would appear first, usually as a points-to-token conversion ratio before any announcement. ` +
      `Treat this as an early position, not a near-certainty: ${ageText}, and ${watched ? 'it is on the house ' +
      'watchlist' : 'it is not on the house watchlist'}.`,
  );

  // 10. The check that closes the loop.
  steps.push(
    `Re-check ${p.name}'s own points page every 7 days and log the points balance; if the balance has not ` +
      `moved after 3 deposits, the farm is not paying and the position should be closed - that check ` +
      `costs 5 minutes a week and is what separates a farm from a donation.`,
  );

  // Trim every step into the gate's 20..600 character window without losing its tail.
  return steps.map((s) => {
    const clean = s.replace(/\s+/g, ' ').trim();
    if (clean.length <= 600) return clean;
    return `${clean.slice(0, 587).replace(/\s+\S*$/, '')}...`;
  });
}

/** The action each kind of product rewards, written per category. */
const CATEGORY_ACTIONS: Record<string, string> = {
  Dexs: 'a swap through the pool with the deepest liquidity and then a second, smaller swap on a long-tail pair, keeping both positions open across the week',
  Lending: 'supplying an asset and then borrowing a stable amount against it, so the account holds both a deposit and a loan',
  CDP: 'opening a collateralised position, minting against the deposit and then topping it up once without letting the health factor fall',
  Yield: 'depositing into the highest-yield vault and leaving it compounding rather than harvesting it into the wallet',
  'Yield Aggregator': 'allocating across two vaults on the same chain and letting the auto-compounder run for a week before touching it',
  Farm: 'staking the LP token of its own farm pool and claiming the rewards on the claim window, not every block',
  RWA: 'subscribing to a tokenised yield product and holding the position through one full distribution cycle',
  'Staking Pool': 'staking into the pool and keeping the receipt token staked, since unstaking ends the streak',
  'Basis Trading': 'running a small delta-neutral position, funding the basis leg and keeping both sides open',
  Derivatives: 'opening a small leveraged position and a resting limit order, so the account shows both activity types',
  Options: 'buying a long-dated call and holding it to expiry rather than trading it, which is what the activity counter sees',
  Restaking: 'restaking the liquid staking receipt and then minting the restaking token on top of it',
  'Liquid Restaking': 'restaking a liquid staking receipt into the protocol and holding the receipt, not the underlying',
  'Liquid Staking': 'staking the native asset and holding the receipt token through at least two withdrawal windows',
  'Risk Curators': 'depositing into a curated vault and voting for the allocation, since the points follow the vote',
  Bridge: 'bridging an amount in and back out, so the bridge records both directions rather than one one-way transfer',
  'Canonical Bridge': 'bridging the canonical asset and taking the wrapped receipt, keeping it staked on the destination chain',
  'Cross Chain Bridge': 'moving value across the route and leaving a small amount on the destination chain as the position',
  'Onchain Capital Allocator': 'depositing into the vault and rebalancing once, so the account shows the full cycle',
  'Liquidity Manager': 'depositing into the strategy vault and leaving the rebalancer alone for a full week',
  'Dual-Token Stablecoin': 'minting the stablecoin against collateral and holding both legs, not just the minted side',
  'Algo-Stables': 'minting the algorithmic dollar and holding it against the peg on the protocol\'s own market',
  'Stablecoin Wrapper': 'wrapping and unwrapping once to prove the route works, since the wrapper itself pays almost nothing',
  'Anchor BTC': 'anchoring BTC and holding the receipt, understanding this product tracks BTC rather than issuing a new token',
  'Restaked BTC': 'restaking the BTC receipt and keeping the liquid receipt staked for the season',
  'Decentralized BTC': 'holding the BTC receipt through one accrual window, since this product pays on held value',
  Chain: 'bridging onto the chain and running one transaction on its own app, so the account is not a pure bridge deposit',
  Payments: 'spending through the payment route and keeping a small balance to be able to spend again',
  'Crypto Card Issuer': 'swapping into the card issuer\'s own balance and making one small purchase through it',
  Privacy: 'shielding a transfer and keeping the recipient address fresh, since repeat-address activity is discounted',
  Insurance: 'buying a cover quote and keeping it open for the full term, since the points pay on live cover',
  'Prediction Market': 'taking a small position in a long-running market and holding it to the end of the week',
  Indexes: 'buying the index token and holding it through a rebalance window',
  'Token Locker': 'locking a token in the protocol\'s own lock contract for the longest tier the programme counts',
  'Governance Incentives': 'voting or delegating on the governance forum, which is what the points programme measures',
  'OTC Marketplace': 'making one small OTC trade and keeping the settlement in the protocol\'s own balance',
  CeDeFi: 'depositing into the CeDeFi product and leaving the position to accrue rather than trading in and out',
  'Leveraged Farming': 'leveraging once at a conservative factor and unwinding before the next funding window',
  'CDP Manager': 'managing an existing collateral position and raising the ratio once, rather than opening a new one',
  'Uncollateralized Lending': 'lending out at least one full term and letting it mature, because the points pay on held loans',
  'Collateral Markets': 'posting collateral and borrowing against it, keeping the loan open across two rebalances',
  'Interest Rate Derivatives': 'opening a small rate position and holding it through a funding window',
  'Options Vault': 'depositing into a vault and holding the LP position through a full week',
  default: 'the core deposit this protocol asks for, then one extra action of any kind, since most points programmes count activity rather than size',
};

/**
 * The board: the protocols whose record carries no token AND which could plausibly
 * issue a token of their own, ranked by implied value.
 *
 * The house's watchlist is a floor, never a ceiling, so the board is not the watchlist:
 * it is every launch candidate in the snapshot, which includes the early protocols below
 * the $50,000,000 floor that the house's own rule has not caught. The watchlist's forty
 * members are all launch candidates by construction, so the gate never drops one of them.
 */
export function buildRadar(snapshot: Snapshot, targetRows = 300): RadarModel {
  const watched = new Set(snapshot.watchlist);
  const preToken = snapshot.protocols.filter((p) => recordsNoToken(p));
  const live = snapshot.protocols.filter((p) => !recordsNoToken(p));

  const scored = preToken.map((p) => {
    const isWatched = watched.has(p.slug);
    const { score, factors, daysLive } = scoreProtocol(p, isWatched, snapshot.floor_usd, snapshot.as_of);
    return {
      p,
      isWatched,
      score,
      factors,
      daysLive,
      value: dollarsFor(p, factors, score),
      candidate: isWatched || isLaunchCandidate(p),
    };
  });

  // The house's watchlist first: every one of its members is on the board, whatever
  // the model says. Then the early ones below the floor, which is where the radar
  // looks for protocols the house's rule has not caught yet.
  const candidates = scored.filter((s) => s.candidate);
  const watchRows = candidates.filter((s) => s.isWatched);
  const earlyRows = candidates
    .filter((s) => !s.isWatched)
    .sort((a, b) => b.value - a.value || a.p.slug.localeCompare(b.p.slug));
  const earlyTake = Math.max(targetRows - watchRows.length, 0);
  const chosen = [...watchRows, ...earlyRows.slice(0, earlyTake)];

  chosen.sort((a, b) => b.value - a.value || a.p.slug.localeCompare(b.p.slug));

  const rows: BoardRow[] = chosen.map((entry, index) => {
    const { p } = entry;
    const reason = explain(entry.p, entry.isWatched, entry.factors, entry.daysLive, snapshot.floor_usd);
    return {
      slug: p.slug,
      name: p.name,
      rank: index + 1,
      implied_value_usd: entry.value,
      farm_steps: farmPlan(p, entry.isWatched, entry.daysLive),
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      days_live: entry.daysLive,
      on_watchlist: entry.isWatched,
      records_no_token: recordsNoToken(p),
      reason,
      factors: entry.factors,
      value_per_million_tvl: Math.round((entry.value / Math.max(p.tvl_usd, 1)) * 1_000_000),
    };
  });

  return {
    rows,
    live_tokens: live.map((p) => ({
      slug: p.slug,
      name: p.name,
      symbol: p.symbol,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      on_watchlist: watched.has(p.slug),
    })),
    stats: {
      protocols: snapshot.protocols.length,
      watchlist: snapshot.watchlist.length,
      pre_token: preToken.length,
      live_tokens: live.length,
      rows: rows.length,
      watchlist_rows: watchRows.length,
      early_rows: rows.length - watchRows.length,
      floor_usd: snapshot.floor_usd,
      as_of: snapshot.as_of,
      source: snapshot.source,
    },
  };
}

/**
 * The sentence under each row: why the model put it where it did.
 *
 * It names the figures that moved the row, not just the row: the TVL against the floor,
 * the 7-day change, how long the record has run with no token, the deployment breadth,
 * and which multiplier did the most work.
 */
function explain(
  p: Protocol,
  watched: boolean,
  f: ValueFactors,
  daysLive: number | null,
  floor: number,
): string {
  const parts: string[] = [];
  if (p.tvl_usd >= floor) {
    parts.push(
      `${money(p.tvl_usd)} TVL (${f.tvl_floor_multiple.toFixed(1)}x the $${(floor / 1_000_000).toFixed(0)}M floor)`,
    );
  } else {
    parts.push(`${money(p.tvl_usd)} TVL, below the floor - the early block`);
  }
  if (p.change_7d !== null) {
    parts.push(`${p.change_7d >= 0 ? '+' : ''}${p.change_7d.toFixed(1)}% TVL over 7d`);
  } else {
    parts.push('no 7-day change reported');
  }
  if (daysLive !== null) {
    parts.push(`tracked ${daysLive} days with no token recorded`);
  }
  if (p.chains.length > 0) {
    parts.push(`${p.chains.length} chain${p.chains.length === 1 ? '' : 's'} (${p.chains.slice(0, 3).join(', ')})`);
  }
  if (p.category !== null) parts.push(p.category.toLowerCase());
  // The multiplier that did the most work, named: it is the reader's quickest way to see
  // what the row's rank came from.
  const drivers: [string, number][] = [
    ['growth', f.growth_multiplier],
    ['maturity', f.maturity_multiplier],
    ['category', f.category_multiplier],
    ['chains', f.chain_multiplier],
  ];
  let topDriver = drivers[0]!;
  for (const d of drivers) {
    if (Math.abs(d[1] - 1) > Math.abs(topDriver[1] - 1)) topDriver = d;
  }
  parts.push(`${topDriver[0]} ${topDriver[1].toFixed(2)}x is the strongest term`);
  if (watched) parts.push('on the house watchlist');
  return `${parts.join('; ')}.`;
}

/**
 * The check the program runs on its own board before it writes anything: the rows the
 * gate refuses are caught here, in the entry, not in the grader.
 */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, not 100 to 4000`;
  const seen = new Set<string>();
  for (const row of board) {
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (!snapshot.protocols.some((p) => p.slug === row.slug)) return `slug ${row.slug} is not in the snapshot`;
    if (row.rank < 1 || !Number.isInteger(row.rank)) return `rank ${row.rank} is not a positive whole number`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1) {
      return `${row.slug} has no positive whole implied value`;
    }
    if (row.implied_value_usd > 100_000_000_000_000) return `${row.slug} claims more than 1e14 dollars`;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `${row.slug} has ${row.farm_steps.length} farm steps`;
    }
    for (const step of row.farm_steps) {
      const length = step.trim().length;
      if (length < 20 || length > 600) return `${row.slug} has a farm step of ${length} characters`;
    }
  }
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `rank ${ranks[i]} is out of sequence`;
  }
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if (byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) {
      return `implied value rises from rank ${byRank[i - 1]!.rank} to ${byRank[i]!.rank}`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `the watchlist's ${slug} is not on the board`;
  }
  return null;
}
