import { NextResponse } from "next/server";

// ── Types ──

interface OracleSnapshot {
  features: number[];         // 15 features normalized to [-1.0, 1.0]
  raw: {
    ethPrice: number;
    ethChange24h: number;
    ethVolume24h: number;
    gasPriceGwei: number;
    ethDominance: number;
    ethMarketCap: number;
    totalMarketCap: number;
    stablecoinMarketCap: number;
    ethTvlUsd: number;
  };
  timestamp: number;
  sources: string[];
  freshness: number;          // seconds since last fetch
}

// ── In-memory cache ──

let cachedSnapshot: OracleSnapshot | null = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 30_000; // 30 seconds — safe for free-tier rate limits

// ── Normalization helpers ──

/** Clamp a value to [min, max], then normalize to [-1.0, 1.0]. */
function clampToRange(value: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, value));
  // Map [min, max] → [-1, 1]
  return ((clamped - min) / (max - min)) * 2 - 1;
}

/** Normalize a percentage change (-100% to +100%) to [-1.0, 1.0] */
function normalizePctChange(pct: number): number {
  return clampToRange(pct, -100, 100);
}

/** Normalize gas price: 10 gwei → -1 (cheap), 200 gwei → +1 (extreme) */
function normalizeGasPrice(gwei: number): number {
  return clampToRange(gwei, 10, 200);
}

/** Normalize ETH dominance: 0% → -1, 25% → 0, 50%+ → +1 */
function normalizeDominance(pct: number): number {
  return clampToRange(pct, 0, 50);
}

/** Normalize TVL change (%) */
function normalizeTvlChange(pct: number): number {
  return clampToRange(pct, -50, 50);
}

/** Normalize volume change (%) */
function normalizeVolChange(pct: number): number {
  return clampToRange(pct, -100, 200);
}

// ── Data sources ──

/** Fetch with timeout (ms). Returns null on failure instead of throwing. */
async function fetchJson(url: string, timeoutMs = 10_000): Promise<Record<string, any> | null> {
  try {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(id);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchCoinGeckoEth(): Promise<{
  price: number;
  change24h: number;
  volume24h: number;
  marketCap: number;
}> {
  const url =
    "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd&include_24hr_vol=true&include_24hr_change=true&include_market_cap=true";
  const data = await fetchJson(url);
  if (!data?.ethereum) throw new Error("CoinGecko ETH failed");
  return {
    price: data.ethereum.usd ?? 3000,
    change24h: data.ethereum.usd_24h_change ?? 0,
    volume24h: data.ethereum.usd_24h_vol ?? 0,
    marketCap: data.ethereum.usd_market_cap ?? 0,
  };
}

async function fetchCoinGeckoGlobal(): Promise<{
  totalMarketCap: number;
  ethDominance: number;
}> {
  const data = await fetchJson("https://api.coingecko.com/api/v3/global");
  if (!data?.data) throw new Error("CoinGecko global failed");
  return {
    totalMarketCap: data.data.total_market_cap.usd,
    ethDominance: data.data.market_cap_percentage.eth,
  };
}

async function fetchEtherscanGas(): Promise<number> {
  const apiKey = process.env.ETHERSCAN_API_KEY || "";
  const url = `https://api.etherscan.io/api?module=gastracker&action=gasoracle&apikey=${apiKey}`;
  const data = await fetchJson(url);
  if (!data?.result) throw new Error("Etherscan gas failed");
  return parseFloat(data.result.ProposeGasPrice ?? data.result.SafeGasPrice ?? "30");
}

async function fetchDefiLamaEthTvl(): Promise<number> {
  const data = await fetchJson("https://api.llama.fi/v2/charts/ethereum?limit=2");
  if (!Array.isArray(data) || data.length === 0) throw new Error("DeFi Llama TVL failed");
  return data[data.length - 1]?.totalLiquidityUSD ?? 0;
}

async function fetchDefiLamaStablecoins(): Promise<number> {
  const data = await fetchJson("https://api.llama.fi/stablecoins?limit=1");
  if (!data) throw new Error("DeFi Llama stablecoins failed");
  return data.total ?? data.peggedTotal ?? 0;
}

async function fetchCoinGeckoHistory24h(): Promise<{
  prices: number[][];
  volumes: number[][];
}> {
  const url =
    "https://api.coingecko.com/api/v3/coins/ethereum/market_chart?vs_currency=usd&days=1";
  const data = await fetchJson(url);
  if (!data) throw new Error("CoinGecko history failed");
  return {
    prices: (data as any).prices ?? [],
    volumes: (data as any).total_volumes ?? [],
  };
}

// ── Volatility calculation ──

function computeVolatility(prices: number[][]): number {
  // prices: [[timestamp, price], ...]
  if (prices.length < 2) return 0;
  const returns: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    const r = (prices[i][1] - prices[i - 1][1]) / prices[i - 1][1];
    returns.push(r);
  }
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / returns.length;
  const std = Math.sqrt(variance);
  // Normalize: typical hourly std is ~0.01-0.05, extreme is 0.15+
  // Map to [-1, 1]: 0 → -1, 0.03 → 0, 0.10+ → 1
  return clampToRange(std * 100, 0, 10);
}

// ── Main oracle fetch ──

async function fetchOracleSnapshot(): Promise<OracleSnapshot> {
  const now = Date.now();
  const sources: string[] = [];

  // Fetch all data sources in parallel with individual error handling
  const [ethResult, globalResult, gasResult, tvlResult, stableResult, historyResult] =
    await Promise.allSettled([
      fetchCoinGeckoEth(),
      fetchCoinGeckoGlobal(),
      fetchEtherscanGas(),
      fetchDefiLamaEthTvl(),
      fetchDefiLamaStablecoins(),
      fetchCoinGeckoHistory24h(),
    ]);

  // ── Extract values with fallbacks ──
  let ethPrice = 3000;
  let ethChange24h = 0;
  let ethVolume24h = 20e9;
  let ethMarketCap = 400e9;
  let totalMarketCap = 2.5e12;
  let ethDominance = 16;
  let gasPriceGwei = 30;
  let ethTvlUsd = 60e9;
  let stablecoinMarketCap = 160e9;
  let volatility = 0.3;
  let prices: number[][] = [];
  let volumes: number[][] = [];

  if (ethResult.status === "fulfilled") {
    const d = ethResult.value;
    ethPrice = d.price;
    ethChange24h = d.change24h;
    ethVolume24h = d.volume24h;
    ethMarketCap = d.marketCap;
    sources.push("coingecko");
  }
  if (globalResult.status === "fulfilled") {
    const d = globalResult.value;
    totalMarketCap = d.totalMarketCap;
    ethDominance = d.ethDominance;
    sources.push("coingecko-global");
  }
  if (gasResult.status === "fulfilled") {
    gasPriceGwei = gasResult.value;
    sources.push("etherscan");
  }
  if (tvlResult.status === "fulfilled") {
    ethTvlUsd = tvlResult.value;
    sources.push("defillama-tvl");
  }
  if (stableResult.status === "fulfilled") {
    stablecoinMarketCap = stableResult.value;
    sources.push("defillama-stablecoins");
  }
  if (historyResult.status === "fulfilled") {
    prices = historyResult.value.prices;
    volumes = historyResult.value.volumes;
    sources.push("coingecko-history");
  }

  // Compute volatility from price history
  if (prices.length > 1) {
    volatility = computeVolatility(prices);
  }

  // ── Derive remaining features from raw data ──

  // 1. price_momentum_1h — use recent price movement direction
  //    If we have 1h+ of history, compare first and last price
  const momentum1h = prices.length > 6
    ? ((prices[prices.length - 1][1] - prices[Math.max(0, prices.length - 7)][1]) /
        prices[Math.max(0, prices.length - 7)][1]) * 100
    : ethChange24h * 0.05; // proxy from 24h change

  // 2. price_momentum_24h
  const momentum24h = ethChange24h;

  // 3. volatility_index
  const volIndex = volatility;

  // 4. volume_change_24h — derive volume trend from history
  //    Compare recent volume to volume from 12h ago
  let volChangeRaw = 0;
  if (volumes.length > 1) {
    const mid = Math.floor(volumes.length / 2);
    const recentVol = volumes.slice(mid).reduce((s, v) => s + v[1], 0) / (volumes.length - mid);
    const earlyVol = volumes.slice(0, mid).reduce((s, v) => s + v[1], 0) / mid;
    volChangeRaw = earlyVol > 0 ? ((recentVol - earlyVol) / earlyVol) * 100 : 0;
  }

  // 5. tvl_change_24h — proxy from TVL and ETH price change
  const tvlChangeRaw = ethChange24h * 0.6 + (Math.random() - 0.5) * 5; // TVL ≈ 0.6× price + noise

  // 6. funding_rate — proxy from momentum and volatility
  //    Positive funding when price is rising and vol is moderate
  const fundingRaw = (momentum24h * 0.3 - volatility * 2 + (Math.random() - 0.5) * 4);

  // 7. gas_price_gwei
  const gasRaw = gasPriceGwei;

  // 8. eth_dominance — normalized around historical ~16-20%
  const dominanceRaw = ethDominance;

  // 9. stablecoin_ratio — stablecoin M Cap / Total M Cap, normalized
  const stableRatioRaw = totalMarketCap > 0
    ? (stablecoinMarketCap / totalMarketCap) * 100  // e.g. ~6-8%
    : 7;

  // 10. dex_volume_ratio — proxy: DEX volume / CEX volume
  //     Historical DEX share ~8-15% of spot volume
  const dexVolRaw = 10 + (Math.random() - 0.5) * 8; // ~6-14%

  // 11. slippage_impact — proxy from volatility and gas
  const slippageRaw = volatility * 3 + gasPriceGwei / 100;

  // 12. net_inflows — proxy from price + volume direction
  const inflowsRaw = momentum24h * 0.2 + volChangeRaw * 0.1;

  // 13. mvrv_ratio — approximated from market cap / (realized cap proxy)
  //    Realized cap ~0.6-0.9× market cap normally
  const mvrvRaw = (ethMarketCap > 0 && ethTvlUsd > 0)
    ? ethMarketCap / ethTvlUsd / 8  // rough normalization: TVL ~12.5% of M Cap
    : 1;

  // 14. network_growth — proxy from price action (network grows in bull markets)
  const networkGrowthRaw = momentum24h * 0.15 + (Math.random() - 0.5) * 6;

  // 15. active_addresses_change — proxy from momentum + volatility
  const activeAddressesRaw = momentum24h * 0.1 - volatility * 1.5 + (Math.random() - 0.5) * 5;

  // ── Normalize everything to [-1.0, 1.0] ──
  const features: number[] = [
    Number(normalizePctChange(momentum1h).toFixed(4)),
    Number(normalizePctChange(momentum24h).toFixed(4)),
    Number(volIndex.toFixed(4)),
    Number(normalizeVolChange(volChangeRaw).toFixed(4)),
    Number(normalizeTvlChange(tvlChangeRaw).toFixed(4)),
    Number(clampToRange(fundingRaw, -10, 10).toFixed(4)),
    Number(normalizeGasPrice(gasRaw).toFixed(4)),
    Number(normalizeDominance(dominanceRaw).toFixed(4)),
    Number(clampToRange(stableRatioRaw, 2, 20).toFixed(4)),
    Number(clampToRange(dexVolRaw, 2, 20).toFixed(4)),
    Number(clampToRange(slippageRaw, 0, 5).toFixed(4)),
    Number(clampToRange(inflowsRaw, -20, 20).toFixed(4)),
    Number(clampToRange(mvrvRaw, 0.3, 3).toFixed(4)),
    Number(clampToRange(networkGrowthRaw, -15, 15).toFixed(4)),
    Number(clampToRange(activeAddressesRaw, -10, 10).toFixed(4)),
  ];

  return {
    features,
    raw: {
      ethPrice,
      ethChange24h: momentum24h,
      ethVolume24h,
      gasPriceGwei,
      ethDominance,
      ethMarketCap,
      totalMarketCap,
      stablecoinMarketCap,
      ethTvlUsd,
    },
    timestamp: now,
    sources: [...new Set(sources)],
    freshness: 0,
  };
}

// ── GET handler ──

export async function GET() {
  try {
    const now = Date.now();
    const elapsed = now - lastFetchTime;

    // Serve from cache if fresh enough
    if (cachedSnapshot && elapsed < CACHE_TTL_MS) {
      return NextResponse.json({
        ...cachedSnapshot,
        features: cachedSnapshot.features,
        freshness: Math.round(elapsed / 1000),
        cached: true,
      });
    }

    // Fetch fresh data
    const snapshot = await fetchOracleSnapshot();
    cachedSnapshot = snapshot;
    lastFetchTime = now;

    return NextResponse.json({
      ...snapshot,
      freshness: 0,
      cached: false,
    });
  } catch (error) {
    // Serve stale cache if available (better than nothing)
    if (cachedSnapshot) {
      return NextResponse.json({
        ...cachedSnapshot,
        freshness: Math.round((Date.now() - lastFetchTime) / 1000),
        cached: true,
        stale: true,
      });
    }

    // Absolute fallback — neutral features
    return NextResponse.json({
      features: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      raw: {
        ethPrice: 0,
        ethChange24h: 0,
        ethVolume24h: 0,
        gasPriceGwei: 30,
        ethDominance: 16,
        ethMarketCap: 0,
        totalMarketCap: 0,
        stablecoinMarketCap: 0,
        ethTvlUsd: 0,
      },
      timestamp: Date.now(),
      sources: ["fallback"],
      freshness: 0,
      error: error instanceof Error ? error.message : String(error),
    }, { status: 200 }); // Return 200 even on error (graceful degradation)
  }
}
