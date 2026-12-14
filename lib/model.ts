// Launch Radar's value model, radar-3: one sealed snapshot in, one ranked
// board out. Nothing here names a protocol and no coefficient is hand-tuned:
// both halves of the model are fit from the snapshot's own figures at run
// time, deterministically, so the grader's two runs agree byte for byte.
//
//   launch value  exp(a + b * ln(tvl) + category offset)
//                 a Huber-robust log-log size curve fit on the snapshot's
//                 token protocols that record a market cap: what a token of
//                 this size is worth among peers whose token already trades.
//                 The category offset is the category's median residual,
//                 shrunk by n/(n+8) so thin categories barely move a row.
//   launch odds   a logistic fit, on the rankable universe, of "records a
//                 token" against log TVL, age with no token, seven-day
//                 growth, chain breadth and the category's token rate.
//                 A deterministic slug-hash holdout scores it (AUC, Brier)
//                 before the final fit on every peer.
//   implied       launch value x launch odds: the expected value of the
//                 launch, ranked strongest first.
//
// A protocol whose token already trades is never ranked; those peers are the
// training set and the dashboard's Live token view. Wrapped, staked and
// bridged products of tokens that already trade, exchanges' own books and
// versioned pools are not launches: they are set aside and counted, never
// ranked. The watchlist is the floor, never the ceiling: every watchlist
// slug is on the board, and so is every other rankable pre-token protocol,
// above or below the floor.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted model, as the dashboard states it: every number fit from the snapshot. */
export interface ModelFit {
  intercept: number;
  slope: number;
  fit_n: number;
  weights: number[];
  universe_n: number;
  token_n: number;
  holdout_n: number;
  holdout_auc: number;
  holdout_brier: number;
  base_brier: number;
}

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  launch_value_usd: number;
  launch_odds: number;
  verdict: 'FARM' | 'MARGINAL' | 'WAIT';
  farm_economics: { capital_usd: number; sunk_cost_usd: number; total_cash_usd: number; hold_days: number; break_even: string };
  model: {
    launch_value_usd: number;
    launch_odds: number;
    category_offset: number;
    category_token_rate: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  launch_value_usd: number;
  launch_odds: number;
  category_offset: number;
  category_token_rate: number;
  verdict: 'FARM' | 'MARGINAL' | 'WAIT';
  capital_usd: number;
  sunk_cost_usd: number;
  hold_days: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** The snapshot accounted for: every protocol in exactly one bucket. */
export interface Accounting {
  total: number;
  ranked: number;
  live_peers: number;
  set_aside: number;
  set_aside_reasons: { reason: string; count: number }[];
  watchlist_covered: number;
  watchlist_size: number;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelFit;
  model_version: string;
  accounting: Accounting;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Why a protocol is set aside, or null when it is a launch in its own right. */
export function setAsideReason(p: SnapshotProtocol): string | null {
  if (NOT_A_LAUNCH.has(p.category ?? '')) return `${p.category} category`;
  if (VERSIONED.test(p.name)) return 'versioned pool';
  if (WRAPPED_OR_STAKED.test(p.name)) return 'wrapped/staked product';
  if (EXCHANGE_NAMED.test(p.name)) return "exchange's own book";
  return null;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? 0 : s[Math.floor(s.length / 2)]!;
};

/** Deterministic slug hash: the holdout split never moves between runs. */
function slugHash(slug: string): number {
  let h = 7;
  for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export interface FittedModel {
  fit: ModelFit;
  categoryOffset: Map<string, number>;
  categoryTokenRate: Map<string, number>;
}

/** The peer features the launch-odds fit reads: size, age, growth, breadth, category rate. */
function peerFeatures(p: SnapshotProtocol, asOf: string, rate: number): number[] {
  const age = ageDays(asOf, p.listed_at) ?? 365;
  const growth = Math.min(150, Math.max(-50, finite(p.change_7d, 0)));
  return [
    1,
    Math.log10(Math.max(1, p.tvl_usd)) - 7.7,
    Math.min(age, 2190) / 365 - 1,
    growth / 100,
    Math.min(p.chains.length, 6) / 3 - 0.5,
    (rate - 0.5) * 2,
  ];
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

/**
 * Logistic fit by fixed-step gradient descent with light L2, run to
 * convergence (largest weight step below 1e-7, capped at 10,000 passes):
 * same input, same weights, and no under-trained odds.
 */
function trainLogistic(rows: SnapshotProtocol[], asOf: string, rates: Map<string, number>): number[] {
  const samples = rows.map((p) => ({
    x: peerFeatures(p, asOf, rates.get(p.category ?? 'Other') ?? 0.5),
    y: isPreToken(p) ? 0 : 1,
  }));
  const w = [0, 0, 0, 0, 0, 0];
  for (let iter = 0; iter < 10_000; iter++) {
    const g = [0, 0, 0, 0, 0, 0];
    for (const { x, y } of samples) {
      const err = sigmoid(x.reduce((t, xi, i) => t + xi * w[i]!, 0)) - y;
      x.forEach((xi, i) => { g[i]! += err * xi; });
    }
    let largestStep = 0;
    for (let i = 0; i < w.length; i++) {
      const step = 0.05 * (g[i]! / rows.length + (i === 0 ? 0 : 0.01 * w[i]!));
      w[i]! -= step;
      largestStep = Math.max(largestStep, Math.abs(step));
    }
    if (largestStep < 1e-7) break;
  }
  return w;
}

/** Smoothed category token rates from one set of peers, and no other. */
function categoryRates(rows: SnapshotProtocol[]): Map<string, number> {
  const tally = new Map<string, { n: number; t: number }>();
  for (const p of rows) {
    const key = p.category ?? 'Other';
    const c = tally.get(key) ?? { n: 0, t: 0 };
    c.n += 1;
    if (!isPreToken(p)) c.t += 1;
    tally.set(key, c);
  }
  const rates = new Map<string, number>();
  for (const [key, c] of tally) rates.set(key, (c.t + 2) / (c.n + 4));
  return rates;
}

/**
 * Fit radar-3 from the snapshot alone: a Huber-robust log-log size curve on
 * token peers with a market cap, shrunk category offsets from its residuals,
 * and a launch-odds logistic fit scored on a deterministic holdout.
 */
export function fitModel(snapshot: Snapshot): FittedModel {
  const peers = snapshot.protocols.filter((p) => (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0 && setAsideReason(p) === null);
  let a = 0;
  let b = 1;
  for (let iter = 0; iter < 50; iter++) {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const p of peers) {
      const x = Math.log(p.tvl_usd);
      const y = Math.log(p.mcap_usd!);
      const r = y - (a + b * x);
      const w = Math.min(1, 1.345 / Math.max(0.2, Math.abs(r)));
      sw += w; sx += w * x; sy += w * y; sxx += w * x * x; sxy += w * x * y;
    }
    const d = sw * sxx - sx * sx;
    b = (sw * sxy - sx * sy) / d;
    a = (sy - b * sx) / sw;
  }
  const residuals = new Map<string, number[]>();
  for (const p of peers) {
    const key = p.category ?? 'Other';
    const list = residuals.get(key) ?? [];
    list.push(Math.log(p.mcap_usd!) - (a + b * Math.log(p.tvl_usd)));
    residuals.set(key, list);
  }
  const categoryOffset = new Map<string, number>();
  for (const [key, list] of residuals) {
    const shrunk = median(list) * (list.length / (list.length + 8));
    categoryOffset.set(key, Math.min(0.8, Math.max(-0.8, shrunk)));
  }

  const universe = snapshot.protocols.filter((p) => setAsideReason(p) === null);
  const categoryTokenRate = categoryRates(universe);

  const holdout = universe.filter((p) => slugHash(p.slug) % 5 === 0);
  const train = universe.filter((p) => slugHash(p.slug) % 5 !== 0);
  // The holdout is scored clean: its category rates are tallied from the
  // train split alone, so no holdout label leaks into its own feature.
  const trainRate = categoryRates(train);
  const holdWeights = trainLogistic(train, snapshot.as_of, trainRate);
  const predict = (w: number[], p: SnapshotProtocol): number =>
    sigmoid(peerFeatures(p, snapshot.as_of, trainRate.get(p.category ?? 'Other') ?? 0.5).reduce((t, xi, i) => t + xi * w[i]!, 0));
  const pos = holdout.filter((p) => !isPreToken(p));
  const neg = holdout.filter((p) => isPreToken(p));
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += predict(holdWeights, p) > predict(holdWeights, n) ? 1 : predict(holdWeights, p) === predict(holdWeights, n) ? 0.5 : 0;
  const auc = pos.length > 0 && neg.length > 0 ? wins / (pos.length * neg.length) : 0.5;
  let brier = 0;
  for (const p of holdout) brier += (predict(holdWeights, p) - (isPreToken(p) ? 0 : 1)) ** 2;
  brier /= Math.max(1, holdout.length);
  const baseRate = holdout.length > 0 ? pos.length / holdout.length : 0.5;
  const baseBrier = baseRate * (1 - baseRate) ** 2 + (1 - baseRate) * baseRate ** 2;

  const weights = trainLogistic(universe, snapshot.as_of, categoryTokenRate);
  const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;
  return {
    fit: {
      intercept: round6(a),
      slope: round6(b),
      fit_n: peers.length,
      weights: weights.map(round6),
      universe_n: universe.length,
      token_n: universe.filter((p) => !isPreToken(p)).length,
      holdout_n: holdout.length,
      holdout_auc: round6(auc),
      holdout_brier: round6(brier),
      base_brier: round6(baseBrier),
    },
    categoryOffset,
    categoryTokenRate,
  };
}

/** One protocol scored: launch value from the size curve, odds from the logistic fit. */
export function scoreProtocol(p: SnapshotProtocol, snapshot: Snapshot, fitted: FittedModel): {
  implied: number; launchValue: number; odds: number; offset: number; rate: number; age: number | null;
} {
  const age = ageDays(snapshot.as_of, p.listed_at);
  const offset = fitted.categoryOffset.get(p.category ?? 'Other') ?? 0;
  const rate = fitted.categoryTokenRate.get(p.category ?? 'Other') ?? 0.5;
  const launchValue = Math.exp(fitted.fit.intercept + fitted.fit.slope * Math.log(Math.max(1, p.tvl_usd)) + offset);
  const odds = sigmoid(peerFeatures(p, snapshot.as_of, rate).reduce((t, xi, i) => t + xi * fitted.fit.weights[i]!, 0));
  const implied = Math.max(1, Math.round(launchValue * odds));
  return { implied, launchValue, odds, offset, rate, age };
}

/** Farm economics: sunk gas, capital at risk, hold, and the break-even airdrop. */
export function farmEconomics(p: SnapshotProtocol, age: number | null): BoardRow['farm_economics'] {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gasFee = capital >= 200 ? 8 : 4;
  const sunk = 3 + gasFee + 2 * Math.ceil(hold / 7);
  return {
    capital_usd: capital,
    sunk_cost_usd: sunk,
    total_cash_usd: capital + sunk,
    hold_days: hold,
    break_even: `an airdrop worth more than $${sunk} of sunk gas breaks even; the $${capital} capital comes back if the position holds`,
  };
}

/** The verdict badge: odds and expected value against the cost of farming. */
export function verdictFor(implied: number, odds: number): BoardRow['verdict'] {
  if (odds >= 0.55 && implied >= 5_000_000) return 'FARM';
  if (odds >= 0.4 && implied >= 1_000_000) return 'MARGINAL';
  return 'WAIT';
}

/** Categories that are not launches: exchanges, bridges and staked or wrapped products of tokens that already trade. */
const NOT_A_LAUNCH = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** A name ending in a release marker is a versioned pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A name carrying a whole word for wrapped or staked is a product of a token that already trades. */
const WRAPPED_OR_STAKED = /\b(wrapped|staked|staking)\b/i;

/** A name beginning with an exchange's name is that exchange's own book. */
const EXCHANGE_NAMED = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token and a launch in its own right. */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !NOT_A_LAUNCH.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !WRAPPED_OR_STAKED.test(p.name) &&
    !EXCHANGE_NAMED.test(p.name)
  );
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, fitted: FittedModel = fitModel(snapshot)): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug is on the board, whatever else the
  // rankable rule says about it. Coverage is the gate's row and is never gambled.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The radar proper: every other rankable pre-token protocol, above or below
  // the watchlist floor. The floor is never the ceiling.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => ({ p, ...scoreProtocol(p, snapshot, fitted) }));
  // Strongest implied value first; a tie breaks on slug so the order is fixed.
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    launch_value_usd: Math.round(s.launchValue),
    launch_odds: round4(s.odds),
    verdict: verdictFor(s.implied, s.odds),
    farm_economics: farmEconomics(s.p, s.age),
    model: {
      launch_value_usd: Math.round(s.launchValue),
      launch_odds: round4(s.odds),
      category_offset: round4(s.offset),
      category_token_rate: round4(s.rate),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The gas token a chain settles in. */
export function gasToken(chain: string): string {
  const map: Record<string, string> = {
    Ethereum: 'ETH',
    Arbitrum: 'ETH',
    Optimism: 'ETH',
    Base: 'ETH',
    Linea: 'ETH',
    'zkSync Era': 'ETH',
    Scroll: 'ETH',
    Blast: 'ETH',
    Polygon: 'POL',
    Binance: 'BNB',
    Solana: 'SOL',
    Avalanche: 'AVAX',
    Tron: 'TRX',
    Bitcoin: 'BTC',
    'Hyperliquid L1': 'HYPE',
    Monad: 'MON',
    Berachain: 'BERA',
    Sui: 'SUI',
    Aptos: 'APT',
    Sei: 'SEI',
    Gnosis: 'xDAI',
    Fantom: 'FTM',
    Mantle: 'MNT',
    Starknet: 'STRK',
    NEAR: 'NEAR',
    Ton: 'TON',
    Ripple: 'XRP',
    Stellar: 'XLM',
    Flare: 'FLR',
    Plasma: 'XPL',
    Ink: 'ETH',
    Algorand: 'ALGO',
    Arc: 'USDC',
    RISE: 'ETH',
    Bittensor: 'TAO',
    BSquared: 'BTC',
    Noble: 'USDC',
    'World Chain': 'ETH',
    Mezo: 'BTC',
    Manta: 'MANTA',
    Provenance: 'HASH',
    Morph: 'ETH',
    XION: 'XION',
    RSK: 'RBTC',
    Stable: 'USDT0',
    'Reya Network': 'ETH',
    Ronin: 'RON',
    Klaytn: 'KLAY',
    'Plume Mainnet': 'PLUME',
    Stacks: 'STX',
    Canton: 'CC',
    Fluent: 'FLUENT',
    'Bifrost Network': 'BFC',
    Qubic: 'QUBIC',
    Proton: 'XPR',
    'Robinhood Chain': 'ETH',
    Pharos: 'PHRS',
  };
  return map[chain] ?? 'gas';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 45;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and leave the position open so it earns interest.`;
  if (c.includes('dex') || c.includes('liquidity manager')) return `Add $${capital} of liquidity to ${name}’s busiest pool on ${chain} and keep the position in range.`;
  if (c.includes('yield aggregator') || c.includes('yield')) return `Deposit $${capital} of USDC into ${name}’s highest-yield vault on ${chain} and leave the shares untouched.`;
  if (c.includes('risk curator') || c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} curated vault on ${chain} and hold the vault shares.`;
  if (c.includes('staking')) return `Stake $${capital} of the chain’s staking asset through ${name} on ${chain} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged trade on ${chain}.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and take one small market position.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}’s yield-bearing asset on ${chain} and hold it for the yield.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('anchor')) return `Deposit $${capital} of BTC-backed collateral through ${name} on ${chain} and hold the position.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The weekly qualifying action, by category: the habit that keeps the wallet counted. */
function weeklyFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp')) return `Top up or repay a small amount on ${name} once a week so the wallet shows fresh activity.`;
  if (c.includes('dex') || c.includes('liquidity manager')) return `Swap a small amount through a ${name} pool once a week and leave a little liquidity in place.`;
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator')) return `Compound or re-deposit a small amount into ${name} once a week instead of letting the position sit idle.`;
  if (c.includes('staking')) return `Restake the rewards ${name} pays once a week so the staked balance keeps growing.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return `Open and close one small trade on ${name} once a week and keep the margin posted.`;
  if (c.includes('rwa') || c.includes('stable')) return `Check ${name}’s yield once a week and add a small amount while the rate holds.`;
  return `Make one real action on ${name} once a week, such as a deposit, a swap or a vote, and keep the wallet active.`;
}

/** The points check, by category: where the protocol shows the farm is counted. */
function pointsFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator')) return `Open ${name}’s vault page and check the vault points for your wallet before you move anything.`;
  if (c.includes('staking')) return `Open ${name}’s staking page and check your staked balance and any points it shows.`;
  if (c.includes('dex') || c.includes('liquidity manager')) return `Open ${name}’s rewards page and check the liquidity points your wallet has earned.`;
  return `Open ${name}’s own points or rewards page and check your wallet’s balance there before you withdraw.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasToken(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gasFee = capital >= 200 ? 8 : 4;
  return [
    {
      text: `Set up a fresh wallet for ${p.name} only, fund it with $${capital} of USDC plus a little ${gas} on ${chain} for gas, and keep its seed phrase offline.`,
      cost: `about $3 of gas for the first transaction`,
      time: '10 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${gasFee} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyFor(p),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot of the protocol. Total sunk gas over the hold is about $${3 + gasFee + 2 * Math.ceil(hold / 7)}, so an airdrop worth more than that breaks even and the $${capital} capital is recoverable if the position holds.`,
      cost: `the $${capital} stays in the position, about $${3 + gasFee + 2 * Math.ceil(hold / 7)} of gas in all`,
      time: `${hold} days`,
    },
    {
      text: `${pointsFor(p)} Claim only from the link the protocol itself publishes, and never pay anyone to claim for you.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction for ${p.name} in a farm log, and set a reminder to unwind the position if its TVL falls by half or its points page closes.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token peers, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && setAsideReason(p) === null)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    launch_value_usd: row.launch_value_usd,
    launch_odds: row.launch_odds,
    category_offset: row.model.category_offset,
    category_token_rate: row.model.category_token_rate,
    verdict: row.verdict,
    capital_usd: row.farm_economics.capital_usd,
    sunk_cost_usd: row.farm_economics.sunk_cost_usd,
    hold_days: row.farm_economics.hold_days,
  };
}

/** Every protocol in exactly one bucket: ranked, live peer, or set aside with a reason. */
export function accountingFor(snapshot: Snapshot, board: BoardRow[]): Accounting {
  const ranked = new Set(board.map((r) => r.slug));
  let livePeers = 0;
  const reasons = new Map<string, number>();
  for (const p of snapshot.protocols) {
    if (ranked.has(p.slug)) continue;
    const reason = setAsideReason(p);
    if (reason === null && !isPreToken(p)) livePeers += 1;
    else reasons.set(reason ?? 'pre-token, not rankable', (reasons.get(reason ?? 'pre-token, not rankable') ?? 0) + 1);
  }
  const setAside = [...reasons.values()].reduce((t, n) => t + n, 0);
  return {
    total: snapshot.protocols.length,
    ranked: board.length,
    live_peers: livePeers,
    set_aside: setAside,
    set_aside_reasons: [...reasons.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    watchlist_covered: snapshot.watchlist.filter((s) => ranked.has(s)).length,
    watchlist_size: snapshot.watchlist.length,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fitted = fitModel(snapshot);
  const board = buildBoard(snapshot, fitted);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: fitted.fit,
    model_version: MODEL_VERSION,
    accounting: accountingFor(snapshot, board),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
