---
type: ml-model
title: Training Pipeline
created: 2025-07-05
tags:
  - ml
  - training
  - backpropagation
  - synthetic-data
---

# Training Pipeline

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/ml-model/NumPy MLP Classifier|NumPy MLP Classifier]]

## Overview

The [[knowledge/ml-model/NumPy MLP Classifier|MLP model]] is trained end-to-end in pure NumPy using manual backpropagation on synthetically generated market data.

## Synthetic Data Generation

```python
def generate_synthetic_data(num_samples=1000):
    X = np.random.uniform(-1.0, 1.0, (num_samples, INPUT_DIM))
    # Decision boundary based on 24h momentum + volatility
```

**Decision rules** (clean, interpretable boundaries):

| Condition | Target |
|-----------|--------|
| `momentum_24h > 0.2` AND `volatility < 0.2` | `BUY_ETH` (class 0) |
| `momentum_24h < -0.2` | `BUY_USDC` (class 1) |
| Otherwise | `HOLD` (class 2) |

The key features driving the decision are:
- `price_momentum_24h` (feature index 1) — primary signal
- `volatility_index` (feature index 2) — secondary filter

See [[knowledge/ml-model/DeFi Features]] for all 15 features.

## Training Configuration

| Parameter | Value |
|-----------|-------|
| Training samples | 2,000 |
| Validation samples | 500 |
| Epochs | 1,000 |
| Learning rate | 1.0 |
| Optimizer | SGD (manual) |
| Loss | Cross-entropy |
| Random seed | 42 |

## Backpropagation

Manual gradient computation through each layer:

1. **Softmax + Cross-entropy gradient:** `dz2 = (probs - one_hot) / B`
2. **Layer 2 gradients:** `dW2 = a1.T @ dz2`, `db2 = sum(dz2)`
3. **Backprop through ReLU:** `dz1 = (dz2 @ W2.T) * (z1 > 0)`
4. **Layer 1 gradients:** `dW1 = X.T @ dz1`, `db1 = sum(dz1)`
5. **Weight update:** `W -= lr * dW`

## Validation

Every 100 epochs, validation accuracy is computed:
```python
val_preds = np.argmax(val_probs, axis=1)
acc = np.mean(val_preds == y_val)
```

The model achieves high accuracy because the synthetic decision boundaries are clean and linearly separable after the ReLU transformation.

## Exports

After training, three artifacts are produced:
1. [[knowledge/ml-model/Weight Serialization|`weights.bin`]] — Binary weights for Rust consumption
2. `config.json` — Model hyperparameters and feature names
3. `test_case.json` — Reference input/output pair for cross-validation with the [[knowledge/zk-proofs/Guest Program|zkVM guest]]

## Related

- [[knowledge/ml-model/NumPy MLP Classifier]] — Model architecture
- [[knowledge/ml-model/DeFi Features]] — Input feature definitions
- [[knowledge/ml-model/Weight Serialization]] — Export format details
- [[knowledge/architecture/Data Flow Pipeline]] — Where training fits in the full pipeline
