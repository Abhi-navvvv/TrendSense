---
type: ml-model
title: NumPy MLP Classifier
created: 2025-07-05
tags:
  - ml
  - neural-network
  - mlp
  - numpy
---

# NumPy MLP Classifier

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/architecture/System Architecture|System Architecture]]

The core ML model is a **2-layer Multi-Layer Perceptron (MLP) classifier** implemented in pure NumPy — no PyTorch, no TensorFlow, no framework dependencies. This is deliberate: the model must be simple enough to reimplement identically in Rust for [[knowledge/zk-proofs/Guest Program|zkVM execution]].

## Architecture

```
Input (15 features) → Linear(15, 16) → ReLU → Linear(16, 3) → Softmax → Argmax
```

| Layer | Shape | Parameters |
|-------|-------|------------|
| W1 (weights) | `[15, 16]` | 240 |
| b1 (bias) | `[16]` | 16 |
| W2 (weights) | `[16, 3]` | 48 |
| b2 (bias) | `[3]` | 3 |
| **Total** | | **307 parameters** |

## Forward Pass

```python
def forward(self, X):
    z1 = np.dot(X, self.W1) + self.b1      # Linear 1
    a1 = np.maximum(z1, 0)                   # ReLU
    z2 = np.dot(a1, self.W2) + self.b2      # Linear 2
    exp_z2 = np.exp(z2 - np.max(z2, axis=1, keepdims=True))
    probs = exp_z2 / np.sum(exp_z2, axis=1, keepdims=True)  # Softmax
    return probs
```

## Output Classes

| Class | Token ID | Action |
|-------|----------|--------|
| 0 | 14 | `BUY_ETH` |
| 1 | 15 | `BUY_USDC` |
| 2 | 16 | `HOLD` |

## Weight Initialization

Uses Xavier/He-style initialization:
```python
self.W1 = np.random.randn(input_dim, hidden_dim) * np.sqrt(2.0 / input_dim)
```

This ensures gradients flow properly through the ReLU activation.

## Why Pure NumPy?

1. **Determinism** — No framework-specific ops that might differ across versions
2. **Portability** — Easy to reimplement the exact same math in Rust
3. **Simplicity** — The [[knowledge/zk-proofs/Guest Program|zkVM guest]] must replicate every operation identically
4. **ZK-friendliness** — Smaller models = fewer cycles = faster [[knowledge/zk-proofs/Groth16 Proof System|proof generation]]

## Honesty Note

This is **NOT** a Large Language Model. It's a 307-parameter MLP classifier. The name "zk-ML Agent" reflects that it is a verifiable *machine learning* model, not a generative language model.

## Related

- [[knowledge/ml-model/Training Pipeline]] — How the model is trained
- [[knowledge/ml-model/DeFi Features]] — The 15 input features
- [[knowledge/ml-model/Weight Serialization]] — How weights are exported for Rust
- [[knowledge/zk-proofs/Guest Program]] — Identical forward pass in Rust inside zkVM
- [[knowledge/concepts/Fixed-Point Arithmetic]] — Float-to-integer conversion for ZK inputs
