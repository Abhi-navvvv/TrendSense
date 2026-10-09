#!/usr/bin/env python3
"""
02_features.py
--------------
Feature engineering pipeline for verifiable AI trading.

Computes 15 continuous market features:
 0: momentum_1        (1-period return)
 1: momentum_5        (5-period return)
 2: momentum_20       (20-period return)
 3: sma_ratio_10      (Close / SMA(10) - 1)
 4: sma_ratio_30      (Close / SMA(30) - 1)
 5: ema_ratio_12      (Close / EMA(12) - 1)
 6: rsi_14            (Normalized RSI: (RSI - 50)/50)
 7: macd              (Normalized MACD line: (EMA12 - EMA26)/Close)
 8: macd_signal_diff  (Normalized MACD histogram: (MACD - EMA9)/Close)
 9: rolling_vol_20    (20-period rolling std of returns)
10: atr_ratio_14      (ATR(14) / Close)
11: bollinger_pct_b   (%B relative to 20-period +/- 2 sigma bands, mapped to [-1, 1])
12: volume_change_1   (1-period volume % change, clamped)
13: volume_sma_ratio  (Volume / SMA(Volume, 20) - 1)
14: hl_spread         ((High - Low) / Close)

Labels:
- Classification: 0: BUY (forward return > +tau), 1: SELL (forward return < -tau), 2: HOLD (|return| <= tau)
  Mapped to action tokens: 0 -> 14 (BUY_ETH/BTC), 1 -> 15 (BUY_USDC/SELL), 2 -> 16 (HOLD)
- Regression: next-period % return (forward return * 100)

Applies strict time-ordered train/test split (no lookahead, no shuffling).
Fits scaler ONLY on training partition and serializes normalization parameters.
"""

import os
import json
import argparse
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

DATA_DIR = os.path.join(os.path.dirname(__file__), "data")

FEATURE_NAMES = [
    "momentum_1",
    "momentum_5",
    "momentum_20",
    "sma_ratio_10",
    "sma_ratio_30",
    "ema_ratio_12",
    "rsi_14",
    "macd",
    "macd_signal_diff",
    "rolling_vol_20",
    "atr_ratio_14",
    "bollinger_pct_b",
    "volume_change_1",
    "volume_sma_ratio",
    "hl_spread"
]

CLASS_NAMES = ["BUY", "SELL", "HOLD"]
CLASS_TOKENS = [14, 15, 16]

def compute_rsi(series: pd.Series, period: int = 14) -> pd.Series:
    delta = series.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1.0/period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0/period, adjust=False).mean()
    rs = avg_gain / (avg_loss + 1e-10)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    return rsi

def compute_atr(df: pd.DataFrame, period: int = 14) -> pd.Series:
    high_low = df["high"] - df["low"]
    high_close = (df["high"] - df["close"].shift(1)).abs()
    low_close = (df["low"] - df["close"].shift(1)).abs()
    tr = pd.concat([high_low, high_close, low_close], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1.0/period, adjust=False).mean()
    return atr

def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Computes technical indicator feature matrix."""
    df = df.copy()
    close = df["close"]
    vol = df["volume"]
    
    # 0, 1, 2: Momentum
    df["momentum_1"] = close.pct_change(1)
    df["momentum_5"] = close.pct_change(5)
    df["momentum_20"] = close.pct_change(20)
    
    # 3, 4: Simple Moving Average ratios
    sma_10 = close.rolling(10).mean()
    sma_30 = close.rolling(30).mean()
    df["sma_ratio_10"] = (close / sma_10) - 1.0
    df["sma_ratio_30"] = (close / sma_30) - 1.0
    
    # 5: Exponential Moving Average ratio
    ema_12 = close.ewm(span=12, adjust=False).mean()
    df["ema_ratio_12"] = (close / ema_12) - 1.0
    
    # 6: Normalized RSI (centered at 0, scaled to roughly [-1, 1])
    raw_rsi = compute_rsi(close, 14)
    df["rsi_14"] = (raw_rsi - 50.0) / 50.0
    
    # 7, 8: MACD & MACD signal difference (normalized by Close)
    ema_26 = close.ewm(span=26, adjust=False).mean()
    macd_line = ema_12 - ema_26
    signal_line = macd_line.ewm(span=9, adjust=False).mean()
    df["macd"] = macd_line / close
    df["macd_signal_diff"] = (macd_line - signal_line) / close
    
    # 9: Rolling Volatility (20-period standard deviation of 1-period returns)
    df["rolling_vol_20"] = df["momentum_1"].rolling(20).std()
    
    # 10: ATR ratio (ATR / Close)
    atr = compute_atr(df, 14)
    df["atr_ratio_14"] = atr / close
    
    # 11: Bollinger Band %B
    rolling_mean_20 = close.rolling(20).mean()
    rolling_std_20 = close.rolling(20).std()
    upper_band = rolling_mean_20 + (2.0 * rolling_std_20)
    lower_band = rolling_mean_20 - (2.0 * rolling_std_20)
    pct_b = (close - lower_band) / (upper_band - lower_band + 1e-8)
    df["bollinger_pct_b"] = (pct_b * 2.0) - 1.0  # Scale to roughly [-1, 1]
    
    # 12: Volume 1-period change
    df["volume_change_1"] = vol.pct_change(1).clip(lower=-1.0, upper=5.0)
    
    # 13: Volume SMA ratio
    vol_sma_20 = vol.rolling(20).mean()
    df["volume_sma_ratio"] = (vol / (vol_sma_20 + 1e-8)) - 1.0
    
    # 14: High-Low Spread
    df["hl_spread"] = (df["high"] - df["low"]) / close

    # Clamp any extreme outliers
    for col in FEATURE_NAMES:
        df[col] = df[col].clip(lower=-10.0, upper=10.0)

    return df

def create_labels(df: pd.DataFrame, return_threshold: float = 0.0035) -> pd.DataFrame:
    """
    Creates next-period forward return and labels.
    BUY (0): return > +return_threshold
    SELL (1): return < -return_threshold
    HOLD (2): |return| <= return_threshold
    """
    df = df.copy()
    # Forward 1-period return (future price / current price - 1)
    df["target_forward_return"] = df["close"].pct_change(1).shift(-1)
    df["target_return_pct"] = df["target_forward_return"] * 100.0  # Regression target in %

    # Classification label
    conditions = [
        df["target_forward_return"] > return_threshold,
        df["target_forward_return"] < -return_threshold
    ]
    choices = [0, 1]  # 0: BUY, 1: SELL
    df["target_class"] = np.select(conditions, choices, default=2)  # 2: HOLD
    df["target_token"] = df["target_class"].map({0: 14, 1: 15, 2: 16})

    return df

def run_pipeline(input_path: str, train_ratio: float = 0.80, threshold: float = 0.0020):
    print(f"[*] Loading raw market data from {input_path}...")
    df = pd.read_csv(input_path)
    df["datetime"] = pd.to_datetime(df["datetime"])
    df = df.sort_values("datetime").reset_index(drop=True)

    print("[*] Generating 15 technical quantitative features...")
    df_feat = build_features(df)
    
    print(f"[*] Generating target labels (BUY/SELL threshold: +/-{threshold*100:.2f}%)...")
    df_labeled = create_labels(df_feat, return_threshold=threshold)

    # Drop NaNs created by rolling windows (e.g. 30 periods) and shift(-1)
    df_clean = df_labeled.dropna().reset_index(drop=True)
    print(f"[✓] Feature matrix built: {len(df_clean)} rows, {len(FEATURE_NAMES)} features.")

    # Chronological Split (no lookahead, no shuffle)
    split_idx = int(len(df_clean) * train_ratio)
    train_df = df_clean.iloc[:split_idx].copy()
    test_df = df_clean.iloc[split_idx:].copy()

    print(f"[*] Chronological Train/Test Split:")
    print(f"    Train: {len(train_df)} rows ({train_df['datetime'].iloc[0]} to {train_df['datetime'].iloc[-1]})")
    print(f"    Test:  {len(test_df)} rows ({test_df['datetime'].iloc[0]} to {test_df['datetime'].iloc[-1]})")

    # Class distribution
    print("\n[*] Training class distribution:")
    train_counts = train_df["target_class"].value_counts().sort_index()
    for c_id, count in train_counts.items():
        print(f"    Class {c_id} ({CLASS_NAMES[c_id]} / token {CLASS_TOKENS[c_id]}): {count} ({count/len(train_df)*100:.1f}%)")

    # Fit Scaler on TRAIN ONLY
    scaler = StandardScaler()
    X_train_raw = train_df[FEATURE_NAMES].values
    X_test_raw = test_df[FEATURE_NAMES].values

    scaler.fit(X_train_raw)

    # Add scaled columns
    scaled_feature_cols = [f"{col}_scaled" for col in FEATURE_NAMES]
    train_df[scaled_feature_cols] = scaler.transform(X_train_raw)
    test_df[scaled_feature_cols] = scaler.transform(X_test_raw)

    # Save datasets
    train_path = os.path.join(DATA_DIR, "train_features.csv")
    test_path = os.path.join(DATA_DIR, "test_features.csv")
    train_df.to_csv(train_path, index=False)
    test_df.to_csv(test_path, index=False)
    print(f"\n[✓] Saved train dataset: {train_path}")
    print(f"[✓] Saved test dataset:  {test_path}")

    # Save feature metadata & scaling parameters
    metadata = {
        "features": FEATURE_NAMES,
        "input_dim": len(FEATURE_NAMES),
        "class_names": CLASS_NAMES,
        "class_tokens": CLASS_TOKENS,
        "return_threshold": threshold,
        "train_samples": len(train_df),
        "test_samples": len(test_df),
        "means": scaler.mean_.tolist(),
        "stds": scaler.scale_.tolist(),
        "fixed_point_scale": 1_000_000,
        "train_start": str(train_df["datetime"].iloc[0]),
        "train_end": str(train_df["datetime"].iloc[-1]),
        "test_start": str(test_df["datetime"].iloc[0]),
        "test_end": str(test_df["datetime"].iloc[-1])
    }

    meta_path = os.path.join(DATA_DIR, "feature_metadata.json")
    with open(meta_path, "w") as f:
        json.dump(metadata, f, indent=2)
    print(f"[✓] Saved metadata & scaling parameters: {meta_path}")

def main():
    parser = argparse.ArgumentParser(description="Engineer 15 quantitative features and train/test splits.")
    parser.add_argument("--input", type=str, default=os.path.join(DATA_DIR, "raw_market_data.csv"), help="Raw OHLCV CSV")
    parser.add_argument("--train-ratio", type=float, default=0.80, help="Train ratio (default 0.80)")
    parser.add_argument("--threshold", type=float, default=0.0020, help="Return threshold for BUY/SELL labels (default 0.0020 = 0.20%)")
    args = parser.parse_args()

    run_pipeline(args.input, train_ratio=args.train_ratio, threshold=args.threshold)

if __name__ == "__main__":
    main()
