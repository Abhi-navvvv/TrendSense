#!/usr/bin/env python3
"""
01_fetch_data.py
----------------
Data acquisition script for BTC/ETH OHLCV market data.

Supports:
1. Local CSV ingestion (e.g. Kaggle "Bitcoin Historical Data" format with timestamp/open/high/low/close/volume)
2. Automated public API retrieval (Binance public REST API / CoinGecko fallback) for real hourly OHLCV bars.
3. Resampling (e.g. 1m to 1h, 1h to 1d) and deduplication / missing value handling.
"""

import os
import sys
import argparse
import time
import requests
import pandas as pd
import numpy as np
from datetime import datetime, timezone

DATA_DIR = os.path.join(os.path.dirname(__file__), "data")
os.makedirs(DATA_DIR, exist_ok=True)

def load_local_kaggle_csv(file_path: str, resample_freq: str = "1h") -> pd.DataFrame:
    """
    Parses and resamples Kaggle Bitcoin historical data.
    Standard Kaggle columns: Timestamp, Open, High, Low, Close, Volume_(BTC), Volume_(Currency), Weighted_Price
    """
    print(f"[*] Loading Kaggle dataset from: {file_path}")
    df = pd.read_csv(file_path)
    
    # Normalize column names
    col_map = {}
    for col in df.columns:
        c_low = col.lower().strip()
        if "timestamp" in c_low or "date" in c_low or "time" in c_low:
            col_map[col] = "timestamp"
        elif "open" in c_low:
            col_map[col] = "open"
        elif "high" in c_low:
            col_map[col] = "high"
        elif "low" in c_low:
            col_map[col] = "low"
        elif "close" in c_low:
            col_map[col] = "close"
        elif "volume" in c_low and "btc" in c_low:
            col_map[col] = "volume"
        elif "volume" in c_low and "volume" not in col_map.values():
            col_map[col] = "volume"

    df = df.rename(columns=col_map)
    required = ["timestamp", "open", "high", "low", "close", "volume"]
    for req in required:
        if req not in df.columns:
            raise ValueError(f"Missing required column '{req}'. Available: {list(df.columns)}")

    # Convert timestamps
    if pd.api.types.is_numeric_dtype(df["timestamp"]):
        # Unix timestamp in seconds or ms
        if df["timestamp"].iloc[0] > 1e11:
            df["datetime"] = pd.to_datetime(df["timestamp"], unit="ms", utc=True)
        else:
            df["datetime"] = pd.to_datetime(df["timestamp"], unit="s", utc=True)
    else:
        df["datetime"] = pd.to_datetime(df["timestamp"], utc=True)

    df = df.sort_values("datetime").drop_duplicates(subset=["datetime"])
    df = df.set_index("datetime")
    
    # Forward-fill missing prices, fill volume with 0
    df[["open", "high", "low", "close"]] = df[["open", "high", "low", "close"]].ffill()
    df["volume"] = df["volume"].fillna(0)

    # Resample if required
    if resample_freq:
        print(f"[*] Resampling dataset to {resample_freq}...")
        df_resampled = pd.DataFrame()
        df_resampled["open"] = df["open"].resample(resample_freq).first()
        df_resampled["high"] = df["high"].resample(resample_freq).max()
        df_resampled["low"] = df["low"].resample(resample_freq).min()
        df_resampled["close"] = df["close"].resample(resample_freq).last()
        df_resampled["volume"] = df["volume"].resample(resample_freq).sum()
        df = df_resampled.dropna().reset_index()
    else:
        df = df.dropna().reset_index()

    return df[["datetime", "open", "high", "low", "close", "volume"]]

def fetch_binance_klines(symbol: str = "BTCUSDT", interval: str = "1h", limit: int = 1000, total_bars: int = 4000) -> pd.DataFrame:
    """
    Fetches real historical OHLCV bars from Binance public REST API (no auth required).
    Paginates backward in time to collect total_bars.
    """
    print(f"[*] Fetching {total_bars} bars of {symbol} ({interval}) from Binance public API...")
    url = "https://api.binance.com/api/v3/klines"
    
    all_rows = []
    end_time = None
    
    batches = (total_bars + limit - 1) // limit
    for b in range(batches):
        params = {
            "symbol": symbol,
            "interval": interval,
            "limit": min(limit, total_bars - len(all_rows))
        }
        if end_time:
            params["endTime"] = end_time

        try:
            resp = requests.get(url, params=params, timeout=10)
            resp.raise_for_status()
            data = resp.json()
            if not data or not isinstance(data, list):
                print(f"[!] No data returned on batch {b+1}")
                break

            # Binance klines format: [open_time, open, high, low, close, volume, close_time, ...]
            all_rows = data + all_rows
            end_time = data[0][0] - 1  # 1ms before oldest candle in this chunk
            print(f"    Chunk {b+1}/{batches}: Fetched {len(data)} bars (oldest timestamp: {datetime.fromtimestamp(data[0][0]/1000, tz=timezone.utc).isoformat()})")
            time.sleep(0.15)  # Rate limit courtesy
        except Exception as e:
            print(f"[!] Warning: Binance request failed: {e}")
            break

    if not all_rows:
        raise RuntimeError("Failed to fetch kline data from Binance API.")

    records = []
    for row in all_rows:
        records.append({
            "datetime": datetime.fromtimestamp(row[0] / 1000, tz=timezone.utc),
            "open": float(row[1]),
            "high": float(row[2]),
            "low": float(row[3]),
            "close": float(row[4]),
            "volume": float(row[5]),
        })

    df = pd.DataFrame(records).sort_values("datetime").drop_duplicates(subset=["datetime"]).reset_index(drop=True)
    return df

def fetch_coingecko_market_chart(coin_id: str = "bitcoin", days: int = 90) -> pd.DataFrame:
    """Fallback using CoinGecko public API."""
    print(f"[*] Fallback: Fetching {days} days of {coin_id} from CoinGecko API...")
    url = f"https://api.coingecko.com/api/v3/coins/{coin_id}/market_chart"
    params = {"vs_currency": "usd", "days": days}
    resp = requests.get(url, params=params, timeout=10)
    resp.raise_for_status()
    data = resp.json()
    
    prices = data.get("prices", [])
    volumes = data.get("total_volumes", [])
    
    rows = []
    vol_dict = {int(v[0]): float(v[1]) for v in volumes}
    for p in prices:
        ts = int(p[0])
        price = float(p[1])
        vol = vol_dict.get(ts, 0.0)
        rows.append({
            "datetime": datetime.fromtimestamp(ts / 1000, tz=timezone.utc),
            "open": price,
            "high": price,
            "low": price,
            "close": price,
            "volume": vol
        })
    df = pd.DataFrame(rows).sort_values("datetime").drop_duplicates(subset=["datetime"]).reset_index(drop=True)
    return df

def clean_and_validate(df: pd.DataFrame) -> pd.DataFrame:
    """Enforces data hygiene: sorted timestamps, no duplicates, no nulls, positive prices."""
    initial_len = len(df)
    df = df.dropna()
    df = df.drop_duplicates(subset=["datetime"])
    df = df.sort_values("datetime").reset_index(drop=True)
    
    # Assert positive values
    for col in ["open", "high", "low", "close"]:
        df = df[df[col] > 0]
    df = df[df["volume"] >= 0]
    
    # Clean high/low anomalies if any
    df["high"] = df[["high", "open", "close"]].max(axis=1)
    df["low"] = df[["low", "open", "close"]].min(axis=1)
    
    print(f"[✓] Data cleaned: {len(df)} valid OHLCV bars (dropped {initial_len - len(df)} anomalies).")
    return df

def main():
    parser = argparse.ArgumentParser(description="Acquire and clean historical crypto OHLCV data.")
    parser.add_argument("--csv", type=str, default="", help="Path to local Kaggle or custom CSV")
    parser.add_argument("--symbol", type=str, default="BTCUSDT", help="Binance symbol (e.g. BTCUSDT, ETHUSDT)")
    parser.add_argument("--interval", type=str, default="1h", help="Candle interval (1h, 1d)")
    parser.add_argument("--bars", type=int, default=4000, help="Number of bars to fetch from API")
    parser.add_argument("--output", type=str, default=os.path.join(DATA_DIR, "raw_market_data.csv"), help="Output path")
    args = parser.parse_args()

    df = None
    if args.csv and os.path.exists(args.csv):
        df = load_local_kaggle_csv(args.csv, resample_freq=args.interval)
    else:
        # Check if local Kaggle CSV already dropped in ml/data/
        kaggle_candidate = os.path.join(DATA_DIR, "btcusd_1-min_data.csv")
        if os.path.exists(kaggle_candidate):
            df = load_local_kaggle_csv(kaggle_candidate, resample_freq=args.interval)
        else:
            try:
                df = fetch_binance_klines(symbol=args.symbol, interval=args.interval, total_bars=args.bars)
            except Exception as e:
                print(f"[!] Binance fetch failed ({e}). Falling back to CoinGecko...")
                df = fetch_coingecko_market_chart(coin_id="bitcoin", days=90)

    df = clean_and_validate(df)
    df.to_csv(args.output, index=False)
    print(f"[✓] Market data successfully written to {args.output}")
    print(f"    Date range: {df['datetime'].iloc[0]} to {df['datetime'].iloc[-1]}")
    print(f"    Total periods: {len(df)}")
    print(df.head(3))

if __name__ == "__main__":
    main()
