# TrendSense: Verifiable AI Quantitative Trading Agent

> An AI-first verifiable DeFi trading system combining a real quantitative machine learning pipeline (**80% ML**) with Succinct SP1 Zero-Knowledge Virtual Machine verification (**20% ZK Verification**).
>
> TrendSense trains and benchmarks classification and regression models on real crypto market data, performs out-of-sample walk-forward financial backtests against Buy-and-Hold, and exports a lightweight 2-layer MLP to a verifiable SP1 zkVM guest program for trustless on-chain execution in Ethereum/Sepolia smart contracts.

For a deeper architectural walkthrough, see [PROJECT_SUMMARY.md](./PROJECT_SUMMARY.md) and the documentation vault in [`knowledge/`](./knowledge/).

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
        │      └── Non-lookahead chronological split: 80% train (1,976), 20% test (494)
        │      └── StandardScaler fit strictly on train partition; parameters serialized
        │
        ├── 3. Model Benchmark & Backtesting (ml/03_train_eval.py)
        │      └── Classifiers: Logistic Regression, Random Forest, XGBoost, Verifiable 2-Layer MLP
        │      └── Regressors: Ridge Regression, Random Forest Regressor, XGBoost Regressor
        │      └── Walk-forward backtest simulating Uniswap V3 spot execution with 5 bps fee vs Buy & Hold
        │      └── Reports & plots: equity curves, confusion matrices, feature importance
        │
        └── 4. ZK-Ready Model Export (ml/04_export.py)
               └── Serializes verifiable 2-Layer MLP (459 params) to IEEE 754 float32 weights.bin
               └── Computes Keccak-256 model weights hash
               └── Exports feature scaling parameters (means, stds, fixed-point scale 10^6)
               └── Generates real-market test vector for cross-language parity checks
        │
        ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                       20% ZERO-KNOWLEDGE PROOF & ON-CHAIN VERIFICATION LAYER           │
└────────────────────────────────────────────────────────────────────────────────────────┘
        │
        ├── 5. SP1 zkVM Guest (program/src/main.rs)
        │      └── Executes MLP forward pass on 15 fixed-point quantitative features
        │      └── Computes Keccak-256 of weights inside zkVM & commits 544-byte ABI public values
        │
        ├── 6. SP1 Host / Prover (script/src/main.rs)
        │      └── Fast local simulation mode (~207k zkVM cycles, < 1 second)
        │      └── Verifies guest output matches Python model prediction
        │      └── Optional Groth16 proof generation via `--prove`
        │
        ├── 7. Smart Contract (contracts/src/MLAgentVault.sol)
        │      └── Verifies SP1 proof and Keccak-256 model weights hash on-chain
        │      └── Decodes public inputs: (int256[15] features, uint256 actionToken, bytes32 weightsHash)
        │      └── Executes spot rebalancing between USDC and WETH via Uniswap V3 SwapRouter
        │
        └── 8. Web Dashboard & APIs (apps/web/)
               └── Next.js 16 dashboard with live market oracle, feature matrix, autonomous keeper
                   loop, proof inspector, and RainbowKit/wagmi vault controls
```

---

## 2. Quantitative Feature Engineering Schema

The model ingests **15 continuous quantitative financial indicators** derived strictly from market OHLCV bars:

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
- **Classification Labels** ($\tau = 0.0020$):
  - **Class 0 (`BUY` / Token 14)**: $R_{t+1} > +0.20\%$ (bullish return signal $\to$ swap to WETH/BTC)
  - **Class 1 (`SELL` / Token 15)**: $R_{t+1} < -0.20\%$ (bearish downside risk $\to$ swap to USDC)
  - **Class 2 (`HOLD` / Token 16)**: $|R_{t+1}| \le 0.20\%$ (neutral market consolidation)
- **Regression Target**: $R_{t+1} \times 100$ (percentage next-period price return).

---

## 3. Empirical Model Benchmarking & Walk-Forward Backtest

Latest evaluation from [`ml/reports/model_comparison.md`](./ml/reports/model_comparison.md):
- **Train Partition**: 1,976 hourly candles (`2026-06-28 07:00 UTC` – `2026-09-18 14:00 UTC`)
- **Test Partition (out-of-sample)**: 494 hourly candles (`2026-09-18 15:00 UTC` – `2026-10-09 04:00 UTC`)
- **Benchmark**: BTC Buy-and-Hold return = **+2.31%**

### Classification Performance & Financial Backtest

Simulates spot DeFi portfolio management with a **0.05% (5 bps) Uniswap V3 swap fee**:
- `BUY` $\implies$ 100% asset exposure
- `SELL` $\implies$ 0% asset exposure (USDC cash)
- `HOLD` $\implies$ maintain previous allocation

| Model | Accuracy | Macro F1 | Precision | Recall | Strategy Return (%) | Buy & Hold (%) | Sharpe Ratio | Max Drawdown (%) | Win Rate (%) |
|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **XGBoost** | 59.51% | **0.3289** | 40.90% | **35.89%** | **+4.98%** | +2.31% | **3.27** | **-4.11%** | **53.26%** |
| **Random Forest** | **61.13%** | 0.2910 | **51.67%** | 34.66% | +3.86% | +2.31% | 2.72 | -5.16% | 51.08% |
| **Logistic Regression** | **61.13%** | 0.3134 | 40.47% | 35.59% | -1.44% | +2.31% | -0.91 | -6.98% | 50.81% |
| **2-Layer MLP (Verifiable)** | 58.50% | 0.2993 | 33.61% | 33.95% | -2.74% | +2.31% | -1.72 | -5.21% | 49.60% |

### Regression Benchmarks

| Model | RMSE (%) | MAE (%) | $R^2$ | Implied Strategy Return (%) | Sharpe Ratio | Max Drawdown (%) |
|:---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Ridge Regression** | **0.3655%** | 0.2437% | -0.0316 | -1.44% | -0.69 | -7.36% |
| **Random Forest Regressor** | 0.3686% | **0.2419%** | -0.0492 | **+1.66%** | **1.03** | -7.36% |
| **XGBoost Regressor** | 0.3776% | 0.2479% | -0.1009 | -0.80% | -0.34 | **-6.98%** |

### Key Findings
1. **Tree Ensembles Lead Out-of-Sample Returns**: XGBoost delivered **+4.98%** return (Sharpe **3.27**, Max Drawdown **-4.11%**) and Random Forest delivered **+3.86%** (Sharpe **2.72**), both outperforming BTC Buy-and-Hold (+2.31%).
2. **ZK-Verifiability Tradeoff**: Tree ensembles require heavy branching inside zkVMs, so TrendSense currently exports the **2-Layer MLP (15 → 24 → 3, 459 parameters, 1,836 bytes)** for low-cycle SP1 verification (~207k cycles). On the latest test window, the MLP kept max drawdown contained (-5.21%) but lagged on raw return (-2.74%), highlighting an active area for model/feature tuning.

Generated plots are saved in [`ml/reports/`](./ml/reports/):
- `backtest_equity_curve.png`
- `confusion_matrices.png`
- `feature_importance.png`
- `classification_comparison.csv` & `regression_comparison.csv`

---

## 4. Zero-Knowledge Integration (SP1 zkVM & EVM)

### Cryptographic Weights Commitment
To guarantee the on-chain agent executes the exact exported model weights:
1. `weights.bin` is hashed with Keccak-256:
   $$\text{WeightsHash} = \text{0xe4616721210ac642b340dc397555042e1bd0dd717cf985b51f71110b1eb2c7c7}$$
2. The SP1 guest program (`program/src/main.rs`) computes `tiny_keccak` over the weight bytes inside the zkVM and encodes the digest into 544-byte EVM ABI public values: `int256[15] features` (480 B) + `uint256 actionToken` (32 B) + `bytes32 weightsHash` (32 B).
3. `MLAgentVault.sol` verifies the proof via `ISP1Verifier` and checks:
   ```solidity
   if (weightsHash != activeWeightsHash) revert InvalidWeightsHash();
   ```

### Fixed-Point Quantization
Features are standardized with the training partition's $\mu$ and $\sigma$ and scaled by $10^6$:
$$x_{\text{scaled}} = \text{round}\left(\frac{x - \mu}{\sigma} \times 10^6\right) \in \mathbb{Z}$$
Inside the SP1 guest:
```rust
features[i] = input_features_scaled[i] as f32 / 1_000_000.0;
```

### Smart Contract Security Highlights (`MLAgentVault.sol`)
- Reentrancy protection (`nonReentrant`) on fund-moving functions
- 24-hour withdrawal cooldown after deposit
- Epoch withdrawal cap (20% of vault reserves per 24h window, with floor thresholds)
- 24-hour timelocked governance for updating the vKey, weights hash, or operator
- Chainlink price feed staleness check (1-hour threshold) and slippage bounds on swaps
- Owner-triggered circuit breaker pause

---

## 5. Web Dashboard & API Routes

Built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **RainbowKit**, **wagmi**, and **viem**.

- **UI (`apps/web/src/app/page.tsx`)**: Interactive 15-feature matrix with market regime presets, autonomous keeper loop, 4-stage pipeline visualizer, proof element inspector, and Web3 vault controls.
- **API Routes (`apps/web/src/app/api/`)**:
  - `POST /api/inference` — Pure TypeScript MLP forward pass using the exported `weights.bin`.
  - `GET /api/oracle` — Multi-source live market data aggregator (CoinGecko, Etherscan, DeFi Llama) with 30s caching.
  - `POST /api/prove` — Deterministic 544-byte EVM ABI encoding; supports `?mode=prove` to invoke the compiled `zk-llm-script` binary.

---

## 6. How to Reproduce & Run

### Prerequisites
- Python 3.11+
- Rust 1.80+ with `cargo` (and SP1 toolchain for proving)
- Foundry (`forge`)
- Node.js 18+ and `pnpm`

### 1. Set Up Python Environment
```bash
python3 -m venv venv
./venv/bin/pip install -r requirements.txt
```

### 2. Fetch Market Data
```bash
./venv/bin/python3 ml/01_fetch_data.py --symbol BTCUSDT --interval 1h --bars 2500
```

### 3. Engineer Features & Temporal Splits
```bash
./venv/bin/python3 ml/02_features.py --threshold 0.0020
```

### 4. Train Models & Run Backtest
```bash
./venv/bin/python3 ml/03_train_eval.py
```

### 5. Export Model to ZK & Web Layers
Serializes `weights.bin`, computes the Keccak-256 commitment, and syncs artifacts across `ml/weights/`, `model/weights/`, `program/`, and `apps/web/public/weights/`:
```bash
./venv/bin/python3 ml/04_export.py
```

### 6. Run SP1 zkVM Guest Simulation (or Groth16 Prove)
```bash
# Fast local execution mode
cargo run --manifest-path script/Cargo.toml

# Generate Groth16 proof
cargo run --manifest-path script/Cargo.toml -- --prove
```

### 7. Run Solidity Contract Tests
```bash
cd contracts && forge test -vvv
```

### 8. Run the Web Dashboard & E2E Tests
```bash
cd apps/web
pnpm install
pnpm dev          # http://localhost:3000
pnpm test:e2e     # Playwright end-to-end tests
```

---

## 7. Project Layout

```
TrendSense/
├── ml/
│   ├── 01_fetch_data.py          # Binance API & Kaggle CSV data ingestion
│   ├── 02_features.py            # 15 quantitative financial indicator pipeline
│   ├── 03_train_eval.py          # 7-model benchmark & walk-forward backtest
│   ├── 04_export.py              # ZK weights serialization & Keccak-256 commitment
│   ├── data/                     # Cleaned OHLCV datasets and feature metadata
│   ├── models/                   # Serialized trained model binaries (.joblib)
│   ├── reports/                  # Equity curves, confusion matrices, CSV/MD metrics
│   └── weights/                  # weights.bin, config.json, scaling_params.json, test_case.json
├── model/                        # Python reference MLP implementation & tests
├── program/
│   ├── Cargo.toml                # SP1 guest crate (sp1-zkvm 6.2.3, tiny-keccak)
│   └── src/main.rs               # RISC-V forward pass & 544-byte ABI encoder
├── script/
│   ├── Cargo.toml                # SP1 host runner crate
│   ├── build.rs                  # Compiles program/ to RISC-V ELF at build time
│   └── src/main.rs               # Prover host (local simulation / Groth16 network)
├── contracts/
│   ├── src/MLAgentVault.sol      # DeFi vault verifying SP1 proofs & Uniswap V3 swaps
│   ├── src/ISP1Verifier.sol      # SP1 verifier interface
│   ├── script/Deploy.s.sol       # Foundry deployment script
│   └── test/MLAgentVault.t.sol   # Foundry test suite
├── apps/web/
│   ├── src/app/api/inference/    # Weights forward pass API route
│   ├── src/app/api/oracle/       # Live market data oracle API route
│   ├── src/app/api/prove/        # ABI encoding & SP1 proving API route
│   ├── src/app/page.tsx          # Trading agent dashboard UI
│   ├── e2e/                      # Playwright end-to-end tests
│   └── public/weights/           # Synced model weights for web inference
├── scripts/                      # Helper scripts (copy-weights.js, fetch-oracle.py)
├── knowledge/                    # Obsidian-style architecture & concept docs
├── Makefile                      # Convenience targets (train, build, test-all, prove)
├── PROJECT_SUMMARY.md            # Extended technical documentation
├── requirements.txt              # Python dependencies
└── README.md                     # Repository overview
```

---

## 8. License

MIT
