---
type: concept
title: Fixed-Point Arithmetic
created: 2025-07-05
tags:
  - concept
  - fixed-point
  - arithmetic
  - determinism
  - encoding
---

# Fixed-Point Arithmetic

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]]

**Fixed-point arithmetic** represents fractional numbers as integers by scaling them by a fixed factor. In this project, floating-point [[knowledge/ml-model/DeFi Features|feature values]] are converted to integers by multiplying by `1,000,000` (1e6), giving 6 decimal places of precision.

## Why Not Use Floats Directly?

| Problem | Explanation |
|---------|-------------|
| **Non-determinism** | Floating-point operations can produce different results on different hardware |
| **EVM incompatibility** | The EVM has no native float type — only `uint256` and `int256` |
| **ZK reproducibility** | [[knowledge/zk-proofs/SP1 zkVM\|zkVM]] execution must be perfectly deterministic |

## The Encoding

```
Float value:    0.5
Scale factor:   × 1,000,000
Fixed-point:    500,000 (i32)

Float value:   -0.3
Scale factor:   × 1,000,000
Fixed-point:   -300,000 (i32)
```

## Usage in the Pipeline

### Python → zkVM (encoding)
```python
scaled_features = (test_features * 1_000_000).astype(np.int64)
```

### zkVM Guest (decoding back to float for computation)
```rust
let input_features_scaled = sp1_zkvm::io::read::<[i32; INPUT_DIM]>();
for i in 0..INPUT_DIM {
    features[i] = input_features_scaled[i] as f32 / 1_000_000.0;
}
```

### Solidity (native integer math)
```solidity
(int256[15] memory inputFeatures, ...) = abi.decode(publicValues, (int256[15], ...));
// Features are in fixed-point: 500000 = 0.5, -300000 = -0.3
```

## ABI Encoding

In [[knowledge/zk-proofs/Public Values ABI Encoding|EVM ABI encoding]], fixed-point values are stored as `int256` (32 bytes each, big-endian, two's complement):

```
 500,000 → 0x000000000000000000000000000000000000000000000000000000000007A120
-300,000 → 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFB6C20
```

Negative values use sign extension (padding with `0xFF`).

## Precision

6 decimal places is sufficient for normalized features in `[-1.0, 1.0]`:
- Minimum representable delta: `0.000001`
- Maximum representable value: `±2,147.483647` (i32 range)
- Feature range `[-1.0, 1.0]` is well within bounds

## Related

- [[knowledge/ml-model/DeFi Features]] — The features being encoded
- [[knowledge/zk-proofs/Guest Program]] — Where fixed-point values are decoded
- [[knowledge/zk-proofs/Public Values ABI Encoding]] — Where they appear in proof output
- [[knowledge/architecture/Data Flow Pipeline]] — Where encoding happens in the pipeline
- [[knowledge/smart-contracts/Vault Operations]] — Where Solidity uses these values
