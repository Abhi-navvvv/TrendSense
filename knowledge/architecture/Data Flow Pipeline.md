---
type: architecture
title: Data Flow Pipeline
created: 2025-07-05
tags:
  - architecture
  - data-flow
  - pipeline
---

# Data Flow Pipeline

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/architecture/System Architecture|System Architecture]]

## Step-by-Step Data Journey

### Step 1: Train
A [[knowledge/ml-model/NumPy MLP Classifier|2-layer MLP classifier]] is trained in pure NumPy on synthetic market data. The model learns to map [[knowledge/ml-model/DeFi Features|15 continuous DeFi features]] to 3 trading actions: `BUY_ETH`, `BUY_USDC`, `HOLD`.

**Input:** Synthetic feature vectors in `[-1.0, 1.0]`
**Output:** Trained weight matrices `W1`, `b1`, `W2`, `b2`

### Step 2: Export
Model weights are [[knowledge/ml-model/Weight Serialization|serialized to `weights.bin`]] as float32, little-endian binary. A `config.json` and `test_case.json` are also exported for cross-validation.

**Files produced:** `model/weights/weights.bin`, `config.json`, `test_case.json`

### Step 3: Embed
The [[knowledge/zk-proofs/Guest Program|Rust guest program]] reads `weights.bin` dynamically from the host via `sp1_zkvm::io::read_vec()`. The host loads the weights and passes them as input to the zkVM.

**Binding:** Keccak-256 hash of weights is computed inside the guest and committed as a public value, creating a cryptographic binding between the proof and the exact model weights used.

### Step 4: Infer
The guest runs a forward pass inside the [[knowledge/zk-proofs/SP1 zkVM]]:
1. Parse weights from bytes (f32 from little-endian)
2. Read [[knowledge/concepts/Fixed-Point Arithmetic|fixed-point features]] (i32, scaled by 1e6) from host
3. Linear layer 1: `z1 = features * W1 + b1`
4. ReLU activation: `a1 = max(z1, 0)`
5. Linear layer 2: `z2 = a1 * W2 + b2`
6. Softmax: probability distribution over 3 classes
7. Argmax: predicted action token (14=BUY_ETH, 15=BUY_USDC, 16=HOLD)

### Step 5: Prove
The [[knowledge/zk-proofs/Host Prover Script]] generates a [[knowledge/zk-proofs/Groth16 Proof System|Groth16 proof]] of correct execution. The proof attests that the forward pass was computed correctly without revealing the weights.

**Committed public values:** [[knowledge/zk-proofs/Public Values ABI Encoding]]
- `int256[15]` — input features (fixed-point)
- `uint256` — predicted action token
- `bytes32` — Keccak-256 weights hash

### Step 6: Verify & Execute
The [[knowledge/smart-contracts/MLAgentVault Contract]] calls `ISP1Verifier.verifyProof()` to validate the Groth16 proof on-chain. It then:
1. Checks that `weightsHash == activeWeightsHash` (model integrity)
2. Gets live ETH price from [[knowledge/smart-contracts/Vault Operations|Chainlink oracle]]
3. Executes the trading action (swap USDC/WETH or HOLD)

## Data Format Transitions

| Stage | Format | Precision |
|-------|--------|-----------|
| Python training | NumPy float64 | Full floating-point |
| Weight export | float32 little-endian binary | 32-bit float |
| zkVM input features | i32 (scaled by 1e6) | 6 decimal places |
| zkVM internal compute | f32 | 32-bit float |
| Public values output | EVM ABI-encoded (544 bytes) | Big-endian int256/uint256/bytes32 |
| On-chain | Solidity uint256/int256 | Native EVM types |

## Related

- [[knowledge/architecture/System Architecture]] — High-level overview
- [[knowledge/concepts/Fixed-Point Arithmetic]] — Why floats become integers
- [[knowledge/concepts/Verifiable Computation]] — Theoretical foundation
