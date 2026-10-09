---
type: zk-proofs
title: Guest Program
created: 2025-07-05
tags:
  - zk
  - guest
  - rust
  - inference
  - zkvm
---

# Guest Program

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/zk-proofs/SP1 zkVM|SP1 zkVM]]

The guest program (`program/src/main.rs`) is the Rust code that executes **inside** the [[knowledge/zk-proofs/SP1 zkVM]]. It reimplements the [[knowledge/ml-model/NumPy MLP Classifier|Python MLP's forward pass]] identically in Rust, making every computation provable.

## What It Does

1. **Read weights** from host via `sp1_zkvm::io::read_vec()`
2. **Hash weights** using Keccak-256 (`tiny_keccak`) for integrity binding
3. **Parse weights** from little-endian f32 bytes (W1, b1, W2, b2)
4. **Read features** from host as [[knowledge/concepts/Fixed-Point Arithmetic|fixed-point i32]] (scaled by 1e6)
5. **Forward pass:** Linear → ReLU → Linear → Softmax → Argmax
6. **ABI-encode** results as [[knowledge/zk-proofs/Public Values ABI Encoding|EVM-compatible public values]]
7. **Commit** output via `sp1_zkvm::io::commit_slice()`

## Model Constants

```rust
const INPUT_DIM: usize = 15;
const HIDDEN_DIM: usize = 16;
const NUM_CLASSES: usize = 3;
```

## Forward Pass (Rust)

The forward pass is an exact reimplementation of the [[knowledge/ml-model/NumPy MLP Classifier|Python model]]:

```rust
// Linear 1: z1 = features * W1 + b1
// ReLU: a1 = max(z1, 0)
// Linear 2: z2 = a1 * W2 + b2
// Softmax + Argmax
```

## Action Token Mapping

```rust
let pred_token = match pred_class {
    0 => 14,  // BUY_ETH
    1 => 15,  // BUY_USDC
    _ => 16,  // HOLD
};
```

## Weights Integrity

The guest computes a Keccak-256 hash of the raw weights bytes and includes it in the [[knowledge/zk-proofs/Public Values ABI Encoding|committed public values]]. The [[knowledge/smart-contracts/MLAgentVault Contract|on-chain contract]] then checks this hash matches the registered `activeWeightsHash`, ensuring no weight tampering occurred.

## ABI Encoding

The guest manually encodes public values into EVM ABI format (544 bytes):
- 15 × `int256` — input features (big-endian, two's complement)
- 1 × `uint256` — action token
- 1 × `bytes32` — weights hash

See [[knowledge/zk-proofs/Public Values ABI Encoding]] for details.

## Key Property

Everything inside this program is **provable**. The [[knowledge/zk-proofs/SP1 zkVM|SP1 VM]] traces every instruction, meaning a verifier can confirm that the forward pass was computed correctly without re-executing it.

## Source Location

`program/src/main.rs`

## Related

- [[knowledge/zk-proofs/SP1 zkVM]] — The VM this program runs inside
- [[knowledge/zk-proofs/Host Prover Script]] — The orchestrator that feeds inputs
- [[knowledge/ml-model/NumPy MLP Classifier]] — The Python model this reimplements
- [[knowledge/ml-model/Weight Serialization]] — Binary format of weights.bin
- [[knowledge/zk-proofs/Public Values ABI Encoding]] — Output format
- [[knowledge/zk-proofs/Image ID and VKey]] — How this program gets its identity
