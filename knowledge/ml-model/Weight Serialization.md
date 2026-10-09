---
type: ml-model
title: Weight Serialization
created: 2025-07-05
tags:
  - ml
  - serialization
  - binary
  - interop
---

# Weight Serialization

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/ml-model/NumPy MLP Classifier|NumPy MLP Classifier]]

The bridge between the Python training world and the Rust zkVM world is `weights.bin` — a raw binary file containing all model parameters in a deterministic layout.

## Binary Format

```
┌───────────────────────────────────────┐
│ W1: 15×16 float32 (960 bytes)        │ Row-major, little-endian
├───────────────────────────────────────┤
│ b1: 16 float32 (64 bytes)            │ Flattened from [1, 16]
├───────────────────────────────────────┤
│ W2: 16×3 float32 (192 bytes)         │ Row-major, little-endian
├───────────────────────────────────────┤
│ b2: 3 float32 (12 bytes)             │ Flattened from [1, 3]
└───────────────────────────────────────┘
Total: 1,228 bytes
```

## Python Export Code

```python
weights_bin = bytearray()
tensors = [
    ("W1", model.W1),           # [15, 16]
    ("b1", model.b1.flatten()), # [16]
    ("W2", model.W2),           # [16, 3]
    ("b2", model.b2.flatten())  # [3]
]
for name, t in tensors:
    t_f32 = t.astype(np.float32)
    weights_bin.extend(t_f32.tobytes())
```

## Rust Parsing Code

Inside the [[knowledge/zk-proofs/Guest Program|zkVM guest]], weights are read dynamically from the host:

```rust
let weights_bytes = sp1_zkvm::io::read_vec();

// Parse W1: [15, 16]
let mut w1 = [[0.0f32; HIDDEN_DIM]; INPUT_DIM];
for i in 0..INPUT_DIM {
    for j in 0..HIDDEN_DIM {
        let chunk: [u8; 4] = weights_bytes[offset..offset+4].try_into().unwrap();
        w1[i][j] = f32::from_le_bytes(chunk);
        offset += 4;
    }
}
```

## Integrity Binding

The [[knowledge/zk-proofs/Guest Program|guest program]] computes a **Keccak-256 hash** of the entire `weights_bytes` inside the zkVM:

```rust
let mut hasher = Keccak::v256();
hasher.update(&weights_bytes);
let mut weights_hash = [0u8; 32];
hasher.finalize(&mut weights_hash);
```

This hash is committed as a public value and checked on-chain against `activeWeightsHash` in the [[knowledge/smart-contracts/MLAgentVault Contract]]. This creates an unbreakable cryptographic link between the proof and the exact model weights that were used.

## Cross-Validation

A `test_case.json` is exported alongside the weights, containing a reference input/output pair:

```json
{
  "features": [0.1, 0.5, -0.3, ...],
  "scaled_features": [100000, 500000, -300000, ...],
  "pred_class": 0,
  "pred_token": 14,
  "pred_word": "BUY_ETH"
}
```

The [[knowledge/zk-proofs/Host Prover Script|host script]] uses this to verify that the Rust zkVM implementation matches the Python model exactly.

## File Locations

| File | Path | Purpose |
|------|------|---------|
| Source weights | `model/weights/weights.bin` | Canonical export from Python |
| Guest copy | `program/src/weights.bin` | Legacy baked copy (now dynamically loaded) |
| Config | `model/weights/config.json` | Hyperparameters + feature names |
| Test case | `model/weights/test_case.json` | Cross-validation reference |

## Related

- [[knowledge/ml-model/NumPy MLP Classifier]] — The model being serialized
- [[knowledge/ml-model/Training Pipeline]] — Where serialization happens
- [[knowledge/zk-proofs/Guest Program]] — Where weights are parsed and used
- [[knowledge/zk-proofs/Image ID and VKey]] — How program identity binds to weights
- [[knowledge/smart-contracts/Model Registry]] — How weights hash is managed on-chain
