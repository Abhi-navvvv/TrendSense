---
type: ml-model
title: DeFi Features
created: 2025-07-05
tags:
  - ml
  - features
  - defi
  - oracle
---

# DeFi Features

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/ml-model/NumPy MLP Classifier|NumPy MLP Classifier]]

The model takes **15 continuous DeFi features**, each normalized to the range `[-1.0, 1.0]`. These represent on-chain and market signals that a DeFi keeper would monitor.

## Feature Table

| Index | Name | Description | Decision Role |
|-------|------|-------------|---------------|
| 0 | `price_momentum_1h` | Short-term price trend | Secondary |
| 1 | `price_momentum_24h` | Medium-term price trend | **Primary signal** |
| 2 | `volatility_index` | Market volatility measure | **Primary filter** |
| 3 | `volume_change_24h` | Trading volume delta | Contextual |
| 4 | `tvl_change_24h` | Total Value Locked delta | Contextual |
| 5 | `funding_rate` | Perpetual futures funding | Contextual |
| 6 | `gas_price_gwei` | Network congestion proxy | Contextual |
| 7 | `eth_dominance` | ETH market share | Contextual |
| 8 | `stablecoin_ratio` | Stablecoin allocation metric | Contextual |
| 9 | `dex_volume_ratio` | DEX vs CEX volume ratio | Contextual |
| 10 | `slippage_impact` | Expected trade slippage | Contextual |
| 11 | `net_inflows_million` | Capital flow direction | Contextual |
| 12 | `mvrv_ratio` | Market Value to Realized Value | Contextual |
| 13 | `network_growth` | On-chain adoption rate | Contextual |
| 14 | `active_addresses_change` | User activity delta | Contextual |

## Decision Boundaries

The [[knowledge/ml-model/Training Pipeline|synthetic training data]] uses these clean rules:

```
IF momentum_24h > 0.2 AND volatility < 0.2 → BUY_ETH
IF momentum_24h < -0.2                     → BUY_USDC  
ELSE                                       → HOLD
```

While all 15 features are fed to the model, the [[knowledge/ml-model/NumPy MLP Classifier|MLP]] primarily learns to rely on features 1 and 2. The remaining features provide noise robustness.

## Fixed-Point Encoding

For [[knowledge/zk-proofs/Guest Program|zkVM execution]], features are converted to [[knowledge/concepts/Fixed-Point Arithmetic|fixed-point integers]]:

```python
scaled_features = (features * 1_000_000).astype(np.int64)
# e.g., 0.5 → 500000, -0.3 → -300000
```

Inside the guest, they're converted back:
```rust
features[i] = input_features_scaled[i] as f32 / 1_000_000.0;
```

## Frontend Interaction

The [[knowledge/frontend/Dashboard UI|dashboard]] provides 15 sliders for manual feature adjustment, plus three presets:
- **BULL**: momentum_24h=0.5, volatility=-0.3 → triggers `BUY_ETH`
- **BEAR**: momentum_24h=-0.5, volatility=0.6 → triggers `BUY_USDC`
- **CRAB**: momentum_24h=0.05, volatility=0.1 → triggers `HOLD`

## Related

- [[knowledge/ml-model/NumPy MLP Classifier]] — Model that processes these features
- [[knowledge/ml-model/Training Pipeline]] — How features are used in training
- [[knowledge/concepts/Fixed-Point Arithmetic]] — Float-to-int conversion
- [[knowledge/zk-proofs/Public Values ABI Encoding]] — How features appear in proof output
