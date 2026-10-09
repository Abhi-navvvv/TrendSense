#!/usr/bin/env python3
"""
Real Oracle Data Fetcher for host prover script.

Fetches live DeFi market data from public APIs and generates
a test_case.json that can be used by the SP1 host prover
(script/src/main.rs) with real market conditions.

Usage:
    python scripts/fetch-oracle.py                    # prints JSON
    python scripts/fetch-oracle.py --output test_case.json  # saves to file
    python scripts/fetch-oracle.py --features-only     # prints just the 15 features

Zero dependencies — uses only Python stdlib.
"""

import json
import os
import sys
import time
import urllib.request
import urllib.error
from typing import Any

# ── Normalization helpers ──

def clamp_to_range(value: float, min_v: float, max_v: float) -> float:
    clamped = max(min_v, min(max_v, value))
    return ((clamped - min_v) / (max_v - min_v)) * 2 - 1


def normalize_pct_change(pct: float) -> float:
    return clamp_to_range(pct, -100, 100)


def normalize_gas_price(gwei: float) -> float:
    return clamp_to_range(gwei, 10, 200)


def normalize_dominance(pct: float) -> float:
    return clamp_to_range(pct, 0, 50)


# ── Generic JSON fetcher with timeout ──

def fetch_json(url: str, timeout: int = 10) -> dict[str, Any] | None:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "zk-llm-agent/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode())
    except Exception as e:
        print(f"  ⚠ {url.split('/')[2]}: {e}", file=sys.stderr)
        return None


# ── Data fetchers ──

def fetch_oracle_data() -> dict[str, Any]:
    data: dict[str, Any] = {"sources": [], "timestamp": int(time.time())}

    # CoinGecko: ETH price
    cg = fetch_json(
        "https://api.coingecko.com/api/v3/simple/price"
        "?ids=ethereum&vs_currencies=usd"
        "&include_24hr_vol=true&include_24hr_change=true&include_market_cap=true"
    )
    if cg and "ethereum" in cg:
        eth = cg["ethereum"]
        data["eth_price"] = eth.get("usd", 3000)
        data["eth_change_24h"] = eth.get("usd_24h_change", 0)
        data["eth_volume_24h"] = eth.get("usd_24h_vol", 20e9)
        data["eth_market_cap"] = eth.get("usd_market_cap", 400e9)
        data["sources"].append("coingecko")

    # CoinGecko: global
    global_data = fetch_json("https://api.coingecko.com/api/v3/global")
    if global_data and "data" in global_data:
        dd = global_data["data"]
        data["eth_dominance"] = dd["market_cap_percentage"]["eth"]
        data["total_market_cap"] = dd["total_market_cap"]["usd"]
        data["sources"].append("coingecko-global")

    # Etherscan: gas
    api_key = os.environ.get("ETHERSCAN_API_KEY", "")
    gas_url = f"https://api.etherscan.io/api?module=gastracker&action=gasoracle&apikey={api_key}"
    gas_data = fetch_json(gas_url)
    if gas_data and gas_data.get("status") == "1":
        data["gas_price_gwei"] = float(
            gas_data["result"].get("ProposeGasPrice")
            or gas_data["result"].get("SafeGasPrice")
            or 30
        )
        data["sources"].append("etherscan")

    # DeFi Llama: TVL for Ethereum
    tvl_data = fetch_json(
        "https://api.llama.fi/protocol/ethereum"
    )
    if tvl_data and isinstance(tvl_data, dict):
        # tvlData is an array of TVL snapshots in reverse chronological order
        tvl_arr = tvl_data.get("tvl", []) or tvl_data.get("chainTvls", {}).get("Ethereum", [])
        if isinstance(tvl_arr, list) and len(tvl_arr) > 0:
            latest_tvl = tvl_arr[-1]
            if isinstance(latest_tvl, dict):
                data["eth_tvl_usd"] = latest_tvl.get("totalLiquidityUSD", latest_tvl.get("tvl", 60e9))
            else:
                data["eth_tvl_usd"] = 60e9
        else:
            data["eth_tvl_usd"] = 60e9
        data["sources"].append("defillama-tvl")

    # DeFi Llama: stablecoins
    sc_data = fetch_json("https://stablecoins.llama.fi/stablecoins")
    if sc_data:
        data["stablecoin_market_cap"] = sc_data.get("total", sc_data.get("peggedTotal", 160e9))
        data["sources"].append("defillama-stablecoins")

    # CoinGecko: price history
    hist = fetch_json(
        "https://api.coingecko.com/api/v3/coins/ethereum/market_chart"
        "?vs_currency=usd&days=1"
    )
    if hist:
        data["prices"] = hist.get("prices", [])
        data["volumes"] = hist.get("total_volumes", [])
        data["sources"].append("coingecko-history")

    # Set defaults for missing values
    data.setdefault("eth_price", 3000)
    data.setdefault("eth_change_24h", 0)
    data.setdefault("eth_dominance", 16)
    data.setdefault("gas_price_gwei", 30)
    data.setdefault("eth_tvl_usd", 60e9)
    data.setdefault("eth_market_cap", 400e9)
    data.setdefault("total_market_cap", 2.5e12)
    data.setdefault("stablecoin_market_cap", 160e9)
    data.setdefault("prices", [])
    data.setdefault("volumes", [])

    return data


def compute_volatility(prices: list[list[float]]) -> float:
    if len(prices) < 2:
        return 0
    returns = [(prices[i][1] - prices[i - 1][1]) / prices[i - 1][1] for i in range(1, len(prices))]
    mean = sum(returns) / len(returns)
    variance = sum((r - mean) ** 2 for r in returns) / len(returns)
    std = variance ** 0.5
    return clamp_to_range(std * 100, 0, 10)


def compute_features(data: dict[str, Any]) -> list[float]:
    eth_change = data.get("eth_change_24h", 0)
    gas_price = data.get("gas_price_gwei", 30)
    eth_dominance = data.get("eth_dominance", 16)
    total_mcap = data.get("total_market_cap", 2.5e12)
    stable_mcap = data.get("stablecoin_market_cap", 160e9)
    eth_tvl = data.get("eth_tvl_usd", 60e9)
    eth_mcap = data.get("eth_market_cap", 400e9)
    prices = data.get("prices", [])
    volumes = data.get("volumes", [])

    volatility = compute_volatility(prices)

    momentum_1h = (
        ((prices[-1][1] - prices[max(0, len(prices) - 7)][1])
         / prices[max(0, len(prices) - 7)][1]) * 100
        if len(prices) > 6 else eth_change * 0.05
    )

    vol_change = 0
    if len(volumes) > 1:
        mid = len(volumes) // 2
        recent = sum(v[1] for v in volumes[mid:]) / (len(volumes) - mid) if (len(volumes) - mid) > 0 else 0
        early = sum(v[1] for v in volumes[:mid]) / mid if mid > 0 else 0
        vol_change = ((recent - early) / early) * 100 if early > 0 else 0

    tvl_change = eth_change * 0.6
    funding = eth_change * 0.3 - volatility * 2
    stable_ratio = (stable_mcap / total_mcap) * 100 if total_mcap > 0 else 7
    dex_vol = 10  # ~10% proxy
    slippage = volatility * 3 + gas_price / 100
    inflows = eth_change * 0.2 + vol_change * 0.1
    mvrv = eth_mcap / (eth_tvl * 8) if eth_tvl > 0 else 1
    network_growth = eth_change * 0.15
    active_addresses = eth_change * 0.1 - volatility * 1.5

    FEATURE_NAMES = [
        "price_momentum_1h", "price_momentum_24h", "volatility_index",
        "volume_change_24h", "tvl_change_24h", "funding_rate",
        "gas_price_gwei", "eth_dominance", "stablecoin_ratio",
        "dex_volume_ratio", "slippage_impact", "net_inflows_million",
        "mvrv_ratio", "network_growth", "active_addresses_change",
    ]

    features = [
        round(normalize_pct_change(momentum_1h), 4),
        round(normalize_pct_change(eth_change), 4),
        round(volatility, 4),
        round(clamp_to_range(vol_change, -100, 200), 4),
        round(clamp_to_range(tvl_change, -50, 50), 4),
        round(clamp_to_range(funding, -10, 10), 4),
        round(normalize_gas_price(gas_price), 4),
        round(normalize_dominance(eth_dominance), 4),
        round(clamp_to_range(stable_ratio, 2, 20), 4),
        round(clamp_to_range(dex_vol, 2, 20), 4),
        round(clamp_to_range(slippage, 0, 5), 4),
        round(clamp_to_range(inflows, -20, 20), 4),
        round(clamp_to_range(mvrv, 0.3, 3), 4),
        round(clamp_to_range(network_growth, -15, 15), 4),
        round(clamp_to_range(active_addresses, -10, 10), 4),
    ]

    # Print feature values with bars
    print(f"\n   {'Feature':>28s}  {'Value':>8s}  Direction", file=sys.stderr)
    print(f"   {'-'*28}  {'-'*8}  {'-'*9}", file=sys.stderr)
    for name, val in zip(FEATURE_NAMES, features):
        bar = "█" * int(abs(val) * 15)
        direction = "bullish  " if val > 0.05 else "bearish  " if val < -0.05 else "neutral  "
        print(f"   {name:>28s}: {val:>+7.4f}  {direction} {bar}", file=sys.stderr)

    return features


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Fetch real DeFi oracle data")
    parser.add_argument("--output", "-o", type=str, help="Path to write test_case.json")
    parser.add_argument("--features-only", action="store_true", help="Print only the feature array")
    args = parser.parse_args()

    script_dir = os.path.dirname(os.path.abspath(__file__))
    weights_dir = os.path.join(script_dir, "..", "model", "weights")

    print("🌐 Fetching real DeFi market data...", file=sys.stderr)
    data = fetch_oracle_data()
    features = compute_features(data)

    print(f"\n  Sources: {', '.join(data['sources'])}", file=sys.stderr)
    print(f"  ETH: ${data.get('eth_price', 'N/A')} ({data.get('eth_change_24h', 0):+.2f}%)", file=sys.stderr)
    print(f"  Gas: {data.get('gas_price_gwei', 0):.1f} gwei", file=sys.stderr)
    print(f"  Dominance: {data.get('eth_dominance', 0):.1f}%", file=sys.stderr)

    if args.features_only:
        print(json.dumps(features))
        return

    scaled = [round(f * 1_000_000) for f in features]
    print(f"\n   Scaled features: {scaled}", file=sys.stderr)

    output = {
        "features": features,
        "scaled_features": scaled,
        "probs": [0.0, 0.0, 0.0],
        "pred_class": 2,
        "pred_token": 16,
        "pred_word": "HOLD",
        "source": "real_oracle",
        "timestamp": data["timestamp"],
    }

    if args.output:
        output_path = args.output
    else:
        output_path = os.path.join(weights_dir, "oracle_snapshot.json")

    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    with open(output_path, "w") as f:
        json.dump(output, f, indent=2)

    print(f"\n✅ Oracle snapshot written to {output_path}", file=sys.stderr)
    print(json.dumps(features))


if __name__ == "__main__":
    main()
