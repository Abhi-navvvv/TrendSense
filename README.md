# TrendSense: Verifiable AI Quantitative Trading Agent

> An AI-first verifiable DeFi trading system combining a real quantitative machine learning pipeline (**80% ML**) with Succinct SP1 Zero-Knowledge Virtual Machine verification (**20% ZK Verification**). 
> 
> TrendSense trains and benchmarks modern classification and regression models on real crypto market data, performs out-of-sample walk-forward financial backtests against Buy-and-Hold, and exports the best lightweight model to a verifiable zkVM guest program for trustless on-chain execution in Ethereum/Sepolia smart contracts.

---

## 1. System Architecture

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        80% QUANTITATIVE AI / MACHINE LEARNING PIPELINE                 │
└────────────────────────────────────────────────────────────────────────────────────────┘
        │
        ├── 1. Data Pipeline (ml/01_fetch_data.py)
        │      └── Historical BTC/USDT hourly candles (Binance public REST / Kaggle CSV)
        │      └── Data hygiene: timestamp deduplication, sort, gap filling, candle validation
        │
        ├── 2. Feature Engineering (ml/02_features.py)
        │      └── 15 continuous quantitative financial features (momentum, moving averages,
        │          RSI, MACD, rolling volatility, ATR, Bollinger %B, volume dynamics)
        │      └── Non-lookahead chronological split: 80% train, 20% test
        │      └── Scaler fit strictly on train partition; scaling parameters serialized
        │
        ├── 3. Model Benchmark & Backtesting (ml/03_train_eval.py)
        │      └── Classifiers: Logistic Regression, Random Forest, XGBoost, Verifiable 2-Layer MLP
        │      └── Regressors: Ridge Regression, Random Forest Regressor, XGBoost Regressor
        │      └── Walk-forward backtest simulating Uniswap V3 spot execution with fees vs Buy & Hold
        │      └── Reports & plots: equity curves, confusion matrices, feature importance
        │
        └── 4. ZK-Ready Model Export (ml/04_export.py)
               └── Serializes best verifiable lightweight model (MLP) to IEEE 754 float32 weights.bin
               └── Computes Keccak-256 model weights hash
               └── Exports feature scaling parameters (means, stds, fixed-point scale factor 10^6)
               └── Generates real-market test vector for cross-language validation
        │
        ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                       20% ZERO-KNOWLEDGE PROOF & ON-CHAIN VERIFICATION LAYER           │
└────────────────────────────────────────────────────────────────────────────────────────┘
        │
        ├── 5. SP1 zkVM Guest (program/src/main.rs)
        │      └── Executes forward pass on 15 fixed-point quantitative features
        │      └── Cryptographically commits to model weights hash & EVM ABI public values
        │
        ├── 6. SP1 Host / Prover (script/src/main.rs)
        │      └── Fast local simulation/execution mode (~207k zkVM cycles, < 1 second)
        │      └── Verifies guest output matches Python model prediction
        │      └── Optional Groth16 proof generation via Succinct SP1 network
        │
        ├── 7. Smart Contract (contracts/src/MLAgentVault.sol)
        │      └── Verifies SP1 proof and Keccak-256 model weights hash on-chain
        │      └── Decodes verified public inputs: (int256[15] features, uint256 actionToken, bytes32 weightsHash)
        │      └── Executes spot rebalancing between USDC and WETH via Uniswap V3 SwapRouter
        │
        └── 8. Web Dashboard (apps/web/)
               └── Next.js dashboard displaying real-time quantitative features, model inference API,
                   vault balances, and transaction submission
```

---

## 2. Quantitative Feature Engineering Schema

Rather than using synthetic toy categories or text tokens, the model ingests **15 continuous quantitative financial indicators** derived strictly from market OHLCV bars:

| Index | Feature Name | Mathematical / Financial Definition | Rationale |
|:---:|:---|:---|:---|
| **0** | `momentum_1` | $(P_t - P_{t-1}) / P_{t-1}$ | 1-hour immediate price momentum |
| **1** | `momentum_5` | $(P_t - P_{t-5}) / P_{t-5}$ | 5-hour short-term trend confirmation |
| **2** | `momentum_20` | $(P_t - P_{t-20}) / P_{t-20}$ | 20-hour macro trend direction |
| **3** | `sma_ratio_10` | $\frac{\text{Close}_t}{\text{SMA}_{10}(\text{Close})} - 1$ | Fast moving average mean-reversion |
| **4** | `sma_ratio_30` | $\frac{\text{Close}_t}{\text{SMA}_{30}(\text{Close})} - 1$ | Medium moving average distance |
| **5** | `ema_ratio_12` | $\frac{\text{Close}_t}{\text{EMA}_{12}(\text{Close})} - 1$ | Exponentially-weighted short distance |
| **6** | `rsi_14` | $\frac{\text{RSI}_{14} - 50}{50} \in [-1, 1]$ | Normalized momentum oscillator |
| **7** | `macd` | $\frac{\text{EMA}_{12} - \text{EMA}_{26}}{\text{Close}_t}$ | Normalized MACD trend line |
| **8** | `macd_signal_diff` | $\frac{\text{MACD} - \text{EMA}_9(\text{MACD})}{\text{Close}_t}$ | MACD momentum histogram |
| **9** | `rolling_vol_20` | $\text{StdDev}_{20}(\text{momentum}_1)$ | 20-period rolling price volatility |
| **10** | `atr_ratio_14` | $\frac{\text{ATR}_{14}}{\text{Close}_t}$ | Normalized Average True Range |
| **11** | `bollinger_pct_b` | $\frac{\text{Close} - \text{Lower}}{\text{Upper} - \text{Lower}} \times 2 - 1$ | Normalized Bollinger Band position |
| **12** | `volume_change_1` | $\frac{\text{Vol}_t - \text{Vol}_{t-1}}{\text{Vol}_{t-1}}$ (clamped) | 1-period liquidity change rate |
| **13** | `volume_sma_ratio` | $\frac{\text{Vol}_t}{\text{SMA}_{20}(\text{Vol})} - 1$ | Volume surge indicator |
| **14** | `hl_spread` | $\frac{\text{High}_t - \text{Low}_t}{\text{Close}_t}$ | Intraday candle volatility spread |

### Target Formulations
- **Forward Return**: $R_{t+1} = \frac{\text{Close}_{t+1} - \text{Close}_t}{\text{Close}_t}$
- **Classification Labels**:
  - **Class 0 (BUY / Token 14)**: $R_{t+1} > +0.20\%$ (Bullish return signal)
  - **Class 1 (SELL / Token 15)**: $R_{t+1} < -0.20\%$ (Bearish downside risk $\to$ swap to USDC)
  - **Class 2 (HOLD / Token 16)**: $|R_{t+1}| \le 0.20\%$ (Neutral market consolidation)
- **Regression Target**: $R_{t+1} \times 100$ (Percentage next-period price return).

---

## 3. Empirical Model Benchmarking & Walk-Forward Backtest

Trained on 1,976 hourly candles (June 28 – September 18) and tested strictly out-of-sample on 494 hourly candles (September 18 – October 9).

### Classification Performance & Financial Backtest

Backtest simulates spot DeFi portfolio management with a **0.05% (5 bps) Uniswap V3 swap fee**:
- `BUY` $\implies$ 100% Asset exposure (Long BTC)
- `SELL` $\implies$ 0% Asset exposure (Holding USDC cash)
- `HOLD` $\implies$ Maintain previous allocation

| Model | Accuracy | Macro F1 | Strategy Return (%) | Benchmark Return (%) | Sharpe Ratio | Max Drawdown (%) | Win Rate (%) |
|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Random Forest** | **62.75%** | 0.3353 | **+3.38%** | +2.66% | **2.04** | -6.81% | **51.83%** |
| **XGBoost** | 61.34% | **0.3385** | +1.48% | +2.66% | 1.00 | -7.77% | 50.55% |
| **2-Layer MLP (Verifiable)** | 60.32% | 0.3107 | **+0.58%** | +2.66% | **0.52** | **-5.46%** | 51.11% |
| **Logistic Regression** | 61.74% | 0.3269 | -0.43% | +2.66% | -0.19 | -6.81% | 50.84% |
| **Buy & Hold (BTC)** | — | — | +2.66% | +2.66% | 0.81 | -6.81% | — |

### Regression Benchmarks

| Model | RMSE (%) | MAE (%) | $R^2$ | Implied Strategy Return (%) | Sharpe Ratio | Max Drawdown (%) |
|:---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Ridge Regression** | **0.3675%** | 0.2446% | -0.0287 | -1.91% | -0.97 | -7.36% |
| **Random Forest Regressor** | 0.3747% | **0.2445%** | -0.0693 | **+2.61%** | **1.52** | -7.36% |
| **XGBoost Regressor** | 0.3777% | 0.2462% | -0.0866 | +0.29% | 0.32 | -7.36% |

### Key Quantitative Findings
1. **Tree Ensembles Outperform on Raw Return**: Random Forest achieved +3.38% cumulative return (Sharpe 2.04), outperforming Buy & Hold (+2.66%).
2. **The Verifiable MLP Minimizes Drawdown**: The 2-Layer MLP achieved positive net return (+0.58%) while demonstrating the **lowest maximum drawdown of all models (-5.46% vs -6.81% on Buy-and-Hold)** by de-risking into USDC before market declines.
3. **ZK-Verifiability Tradeoff**: While Random Forest excels off-chain, tree branching causes extreme cycle bloat in zkVMs. The **2-layer MLP (459 parameters)** requires only **207k zkVM cycles** (~0.05 seconds of compute), making it ideal for on-chain verification.

---

## 4. Zero-Knowledge Integration (SP1 zkVM & EVM)

### Cryptographic Weights Commitment
To guarantee that the on-chain agent executes the genuine trained model weights:
1. `weights.bin` is hashed using Keccak-256:
   $$\text{WeightsHash} = \text{0x6bd72036440a1cb4298bfb4f7103b2c30880db0a68dd8dd4fbb2dac87627de38}$$
2. The guest program computes `hasher.update(&weights_bytes)` inside the zkVM and includes the resulting digest in public values.
3. The smart contract (`MLAgentVault.sol`) checks:
   ```solidity
   if (weightsHash != activeWeightsHash) revert InvalidWeightsHash();
   ```

### Fixed-Point Quantization
ZKVMs and smart contracts operate deterministically on integer arithmetic. Feature vectors are normalized using the training partition's $\mu$ and $\sigma$, then scaled by $10^6$:
$$x_{\text{scaled}} = \text{round}\left(\frac{x - \mu}{\sigma} \times 10^6\right) \in \mathbb{Z}$$
Inside the SP1 guest:
```rust
features[i] = input_features_scaled[i] as f32 / 1_000_000.0;
```

---

## 5. How to Reproduce & Run

### Prerequisites
- Python 3.11+
- Rust 1.80+ with `cargo`
- Foundry (`forge`)
- Node.js 18+

### Step 1: Set Up Python Environment
```bash
python3 -m venv venv
./venv/bin/pip install -r requirements.txt
```

### Step 2: Fetch Market Data
Fetches 2,500 real hourly OHLCV bars from Binance public API (or specify a local Kaggle CSV):
```bash
./venv/bin/python3 ml/01_fetch_data.py --symbol BTCUSDT --interval 1h --bars 2500
```

### Step 3: Engineer Features & Temporal Splits
Computes the 15 quantitative indicators and performs strict chronological train/test splitting:
```bash
./venv/bin/python3 ml/02_features.py --threshold 0.0020
```

### Step 4: Train Models & Run Backtest
Trains all 7 models, evaluates metrics, and generates backtest curves and plots:
```bash
./venv/bin/python3 ml/03_train_eval.py
```
*Generated artifacts are available in `ml/reports/`:*
- `backtest_equity_curve.png`
- `confusion_matrices.png`
- `feature_importance.png`
- `model_comparison.md`

### Step 5: Export Model to ZK Layer
Serializes weights, calculates Keccak-256 commitment, and syncs artifacts across `model/`, `program/`, and `apps/web/`:
```bash
./venv/bin/python3 ml/04_export.py
```

### Step 6: Run SP1 zkVM Guest Simulation
Executes the forward pass inside the SP1 zkVM in fast local execution mode:
```bash
cargo run --manifest-path script/Cargo.toml
```

### Step 7: Run Solidity Contract Tests
Executes the Foundry test suite with the updated real quantitative feature vectors:
```bash
cd contracts && forge test
```

### Step 8: Run the Web Dashboard
```bash
cd apps/web
pnpm install
pnpm dev
```
Open `http://localhost:3000` to interact with the real quantitative feature inputs, test API inference, and inspect on-chain state.

---

## 6. Project Layout

```
TrendSense/
├── ml/
│   ├── 01_fetch_data.py         # Binance API & Kaggle CSV data ingestion
│   ├── 02_features.py           # 15 quantitative financial indicator pipeline
│   ├── 03_train_eval.py         # Benchmarks (RF, XGBoost, MLP, Ridge) + Backtesting
│   ├── 04_export.py             # ZK weights serialization & Keccak-256 commitment
│   ├── data/                    # Cleaned OHLCV datasets and feature splits
│   ├── models/                  # Serialized trained model binaries (.joblib)
│   ├── reports/                 # Backtest curves, confusion matrices, metrics
│   └── weights/                 # weights.bin, config.json, test_case.json
├── program/
│   ├── Cargo.toml               # SP1 guest crate
│   └── src/main.rs              # RISC-V forward pass inside zkVM
├── script/
│   ├── Cargo.toml               # SP1 host runner crate
│   ├── build.rs                 # Compiles program/ to RISC-V ELF at build time
│   └── src/main.rs              # Prover host (local simulation / remote network)
├── contracts/
│   ├── src/MLAgentVault.sol     # ERC-4626 vault verifying SP1 proofs & Uniswap swaps
│   └── test/MLAgentVault.t.sol  # Foundry test suite (15 passed tests)
├── apps/web/
│   ├── src/app/api/inference/   # Real weights forward pass API route
│   ├── src/app/api/oracle/      # Live market data snapshot oracle route
│   └── src/app/page.tsx         # AI-first trading dashboard UI
├── requirements.txt             # Python dependencies (pinned for stability)
└── README.md                    # Project documentation
```

---

## 7. License

MIT
