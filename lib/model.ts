// Token Launch Radar — the model.
//
// Written for token-radar-01. Everything on the board is derived from the sealed
// snapshot's own ten fields; no protocol is named anywhere in this file, so the
// same code would rank a snapshot fetched next year without edits.
//
// The question the board answers: "if this protocol issued a token today and the
// token were priced the way comparable already-trading protocols are priced
// against their TVL, what would that token be worth — and what should a farmer
// actually do, step by step, before it exists?"
//
// implied_value_usd = TVL x category multiple x growth factor x maturity factor
//
//   category multiple — what one dollar of TVL is worth as token market value,
//     by business type. A lending market or DEX keeps fees on every dollar it
//     holds, so its token trades at a healthy fraction of TVL; a bridge or a
//     staking wrapper mostly passes value through, so the market pays far less
//     per TVL dollar. The multiples below are the model's stated assumptions,
//     printed on the dashboard so a reader can disagree with them.
//   growth factor — 1 + change_7d/100, clamped to [0.55, 1.65]. A protocol
//     whose TVL grew 20% this week is not worth the same as one that shrank
//     20%; the clamp stops one wild week (the snapshot holds a +4,448% print)
//     from swamping the ranking. Unreported change counts as flat.
//   maturity factor — how long the protocol has run with no token, measured
//     from listed_at to the snapshot's as_of date. A launch gets likelier and
//     better earned the longer a real product runs tokenless, so the factor
//     rises with age: 0.80 under six months, then 0.92 / 1.05 / 1.18 / 1.30 at
//     the 1 / 2 / 3 / 4-year marks. Unlisted dates count as six months.
//
// Separation: a protocol "records a token" when gecko_id, symbol or mcap_usd is
// present. Those never enter the pre-token ranking — they are written to the
// dashboard's data as the live comparison set instead. Wrapped, staked and
// bridged products (the categories the watchlist rule itself excludes, plus
// names carrying a whole word wrapped/staked/staking or ending in a version
// marker) are also set aside: their value belongs to a token that already
// trades, so ranking them as future launches would double-count it.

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

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

/** One scored protocol, before ranks are stamped: the row plus its dashboard detail. */
export interface Scored {
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number;
  multiple: number;
  growth_factor: number;
  maturity_factor: number;
  implied_value_usd: number;
  watchlist: boolean;
  rank: number;
  farm_steps: string[];
}

export interface Radar {
  as_of: string;
  source: string;
  floor_usd: number;
  board: Scored[];
  live: { slug: string; name: string; symbol: string | null; mcap_usd: number; tvl_usd: number; ratio: number }[];
  counts: { protocols: number; watchlist: number; rows: number; early: number; live: number; set_aside: number };
}

/** FDV/TVL multiple by category — the model's stated price for one TVL dollar. */
const CATEGORY_MULTIPLE: Record<string, number> = {
  'Dexs': 0.55,
  'Lending': 0.5,
  'CDP': 0.5,
  'Derivatives': 0.6,
  'Yield': 0.35,
  'Yield Aggregator': 0.35,
  'Risk Curators': 0.3,
  'Onchain Capital Allocator': 0.3,
  'RWA': 0.45,
  'Basis Trading': 0.4,
  'Leveraged Farming': 0.4,
  'Chain': 0.9,
  'Payments': 0.5,
  'Insurance': 0.5,
  'Restaking': 0.45,
  'Collateral Markets': 0.35,
  'Stablecoin Wrapper': 0.25,
  'Staking Pool': 0.2,
  'Governance Incentives': 0.35,
  'CeDeFi': 0.3,
};
const DEFAULT_MULTIPLE = 0.35;

/** Categories whose TVL is a pass-through product of a token that already trades. */
const SET_ASIDE_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** How many pre-token protocols the board carries (watchlist members always included). */
export const BOARD_SIZE = 260;

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot.json does not carry protocols and watchlist arrays');
  }
  return raw;
}

/** True when the snapshot records a token for this protocol. */
export function recordsToken(p: Protocol): boolean {
  return p.gecko_id !== null || p.symbol !== null || p.mcap_usd !== null;
}

/** True for wrapped/staked/bridged products and versioned re-launches of a known protocol. */
export function isSetAside(p: Protocol): boolean {
  if (p.category !== null && SET_ASIDE_CATEGORIES.has(p.category)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  if (VERSION_SUFFIX.test(p.name)) return true;
  return false;
}

function ageDays(p: Protocol, asOf: string): number {
  if (p.listed_at === null) return 183;
  const days = Math.floor((Date.parse(asOf) - Date.parse(p.listed_at)) / 86_400_000);
  return Math.max(0, days);
}

function growthFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  return Math.min(1.65, Math.max(0.55, 1 + change7d / 100));
}

function maturityFactor(days: number): number {
  if (days < 183) return 0.8;
  if (days < 365) return 0.92;
  if (days < 730) return 1.05;
  if (days < 1095) return 1.18;
  return 1.3;
}

/** The implied value of one protocol, in whole dollars, from the formula above. */
export function impliedValue(p: Protocol, asOf: string): { value: number; multiple: number; growth: number; maturity: number; age: number } {
  const multiple = CATEGORY_MULTIPLE[p.category ?? ''] ?? DEFAULT_MULTIPLE;
  const growth = growthFactor(p.change_7d);
  const age = ageDays(p, asOf);
  const maturity = maturityFactor(age);
  const value = Math.max(1, Math.round(p.tvl_usd * multiple * growth * maturity));
  return { value, multiple, growth, maturity, age };
}

function money(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${n}`;
}

function pct(change7d: number | null): string {
  if (change7d === null) return 'an unreported';
  const sign = change7d >= 0 ? '+' : '';
  return `a ${sign}${change7d.toFixed(1)}%`;
}

/**
 * The farm plan for one protocol, built from its own category, chains and TVL.
 * Every step names a concrete action, a chain from the protocol's own list, and
 * where it matters a cost or a time budget, so no two categories read alike and
 * no step is a slogan.
 */
export function farmSteps(p: Protocol, implied: number): string[] {
  const cat = p.category ?? 'DeFi';
  const main = p.chains[0] ?? 'Ethereum';
  const second = p.chains[1] ?? main;
  const multi = p.chains.length > 1 ? ` and repeat on ${second}` : '';
  const size = p.tvl_usd >= 500_000_000 ? 'a $1,000–$5,000 position' : p.tvl_usd >= 50_000_000 ? 'a $250–$1,000 position' : 'a $50–$250 starter position';
  const trend = pct(p.change_7d);
  const steps: string[] = [
    `Open ${p.name} on ${main} and connect a fresh wallet you use only for pre-token farming, so this protocol's activity is never mixed with your main funds.`,
  ];
  switch (cat) {
    case 'Lending':
    case 'CDP':
      steps.push(`Supply ${size} of a major stablecoin or ETH on ${main}; lending markets weight supplied capital and time, and ${p.name} already holds ${money(p.tvl_usd)} of it.`);
      steps.push(`Borrow 30–50% against your supply and re-supply the borrowed asset once, then unwind within a week: one clean loop shows real usage without leaving liquidation risk open. Cost: roughly $2–$15 in gas on ${main}.`);
      break;
    case 'Dexs':
      steps.push(`Make 8–12 real swaps of $100–$500 each on ${main} across at least three separate weeks; DEX snapshots reward repeat traders over one-day volume spikes.`);
      steps.push(`Add ${size} to a top-three liquidity pool on ${main}${multi} and leave it for 30+ days — LP age is the cheapest signal to keep running.`);
      break;
    case 'Yield':
    case 'Yield Aggregator':
    case 'Onchain Capital Allocator':
    case 'Risk Curators':
      steps.push(`Deposit ${size} into ${p.name}'s flagship vault on ${main}; vault share age and deposit size are the two numbers curators can snapshot.`);
      steps.push(`Keep the position untouched for at least 60 days and claim or compound any yield weekly, so your wallet shows a depositor's pattern, not a tourist's.`);
      break;
    case 'RWA':
      steps.push(`Complete the onboarding/KYC on ${p.name} early (it can take 2–5 days to clear), then hold ${size} of its tokenised real-world asset on ${main} for a full quarter.`);
      steps.push(`Use one product feature beyond holding — a redemption, a secondary trade or a yield claim on ${second} — so your address reads as a customer, not a parked wallet.`);
      break;
    case 'Derivatives':
      steps.push(`Trade small size weekly on ${main}: 10+ sessions of $100–$300 notional over a month beats one large trade for perps activity snapshots. Budget $20–$50 total fees.`);
      steps.push(`Stake or deposit ${size} as margin/insurance capital on ${main} and leave it 30+ days; capital at risk is the signal perps protocols reward most.`);
      break;
    case 'Basis Trading':
    case 'Leveraged Farming':
    case 'CeDeFi':
      steps.push(`Deposit ${size} of stablecoins on ${main} and let the strategy run a full funding cycle (usually 2–4 weeks) before withdrawing anything.`);
      steps.push(`Re-deposit after your first withdrawal clears${multi}: two separate deposit epochs read as conviction in any points or snapshot system.`);
      break;
    case 'Chain':
    case 'Payments':
      steps.push(`Bridge $100–$300 of ETH or stablecoins to ${main} with the canonical bridge and make 15+ ordinary transactions over three weeks — transfers, swaps, one contract deployment if you can.`);
      steps.push(`Hold a small balance (about $50) on ${main} continuously for 60+ days; chains reward addresses that stay, not addresses that visit.`);
      break;
    default:
      steps.push(`Use ${p.name}'s core product on ${main} with ${size}, in at least four separate weekly sessions, so the wallet builds a dated history instead of a single spike.`);
      steps.push(`Repeat the core action on ${second} if the position allows it, and keep total gas spend under $25 — breadth across its ${p.chains.length} chain${p.chains.length === 1 ? '' : 's'} is worth more than size here.`);
  }
  steps.push(
    `Track the position monthly: ${p.name} shows ${trend} 7-day TVL change on a ${money(p.tvl_usd)} base, and the radar values a launch at ${money(implied)} — if TVL halves or the product shuts a market, exit rather than averaging down.`,
    `If a points programme, governance forum or snapshot vote appears for ${p.name}, join in the first week and keep screenshots of your positions; early, documented users are who retroactive launches reward.`,
  );
  return steps;
}

/** Build the ranked board and the dashboard's full data set from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: Radar } {
  const watch = new Set(snapshot.watchlist);
  const scored: Scored[] = [];
  const live: Radar['live'] = [];
  let setAside = 0;

  for (const p of snapshot.protocols) {
    if (recordsToken(p)) {
      if (p.mcap_usd !== null && p.mcap_usd > 0) {
        live.push({ slug: p.slug, name: p.name, symbol: p.symbol, mcap_usd: p.mcap_usd, tvl_usd: p.tvl_usd, ratio: Math.round((p.mcap_usd / Math.max(1, p.tvl_usd)) * 1000) / 1000 });
      }
      continue;
    }
    if (isSetAside(p) && !watch.has(p.slug)) {
      setAside += 1;
      continue;
    }
    const m = impliedValue(p, snapshot.as_of);
    scored.push({
      slug: p.slug,
      name: p.name,
      category: p.category ?? 'Uncategorised',
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: m.age,
      multiple: m.multiple,
      growth_factor: Math.round(m.growth * 1000) / 1000,
      maturity_factor: m.maturity,
      implied_value_usd: m.value,
      watchlist: watch.has(p.slug),
      rank: 0,
      farm_steps: farmSteps(p, m.value),
    });
  }

  // Rank by implied value; ties broken by TVL then slug so two runs agree byte for byte.
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const chosen = scored.slice(0, BOARD_SIZE);
  for (const s of scored) {
    if (watch.has(s.slug) && !chosen.includes(s)) chosen.push(s);
  }
  chosen.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  // Stamp strictly non-rising values: nudge any equal neighbour down a dollar so rank order is honest.
  for (let i = 1; i < chosen.length; i += 1) {
    if (chosen[i]!.implied_value_usd >= chosen[i - 1]!.implied_value_usd) {
      chosen[i]!.implied_value_usd = chosen[i - 1]!.implied_value_usd - 1;
    }
  }

  chosen.forEach((s, i) => { s.rank = i + 1; });
  const board: BoardRow[] = chosen.map((s, i) => ({
    slug: s.slug,
    name: s.name,
    rank: i + 1,
    implied_value_usd: s.implied_value_usd,
    farm_steps: s.farm_steps,
  }));

  live.sort((a, b) => b.mcap_usd - a.mcap_usd);
  const radar: Radar = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    board: chosen,
    live: live.slice(0, 40),
    counts: {
      protocols: snapshot.protocols.length,
      watchlist: snapshot.watchlist.length,
      rows: board.length,
      early: board.filter((r) => !watch.has(r.slug)).length,
      live: live.length,
      set_aside: setAside,
    },
  };
  return { board, radar };
}

/** The data file the dashboard reads: the whole radar as one script assignment. */
export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/** A gate-shaped self-check of the board against the snapshot; null when it passes. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  for (let i = 0; i < board.length; i += 1) {
    const row = board[i]!;
    if (!slugs.has(row.slug)) return `row ${i + 1}: slug ${row.slug} is not in the snapshot`;
    if (seen.has(row.slug)) return `row ${i + 1}: slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (row.rank !== i + 1) return `row ${i + 1}: rank is ${row.rank}, expected ${i + 1}`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `row ${i + 1}: implied value is not a positive whole number`;
    if (row.implied_value_usd > prev) return `row ${i + 1}: implied value rises as rank ascends`;
    prev = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `row ${i + 1}: ${row.farm_steps.length} farm steps, outside 3..12`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${i + 1}: a farm step is ${len} characters, outside 20..600`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  }
  return null;
}
