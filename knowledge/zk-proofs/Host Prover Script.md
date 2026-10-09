---
type: zk-proofs
title: Host Prover Script
created: 2025-07-05
tags:
  - zk
  - host
  - prover
  - sp1-sdk
---

# Host Prover Script

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/zk-proofs/SP1 zkVM|SP1 zkVM]]

The host script (`script/src/main.rs`) is the **orchestrator** that runs outside the [[knowledge/zk-proofs/SP1 zkVM|zkVM]]. It loads data, feeds inputs to the [[knowledge/zk-proofs/Guest Program|guest]], and generates [[knowledge/zk-proofs/Groth16 Proof System|Groth16 proofs]].

## Execution Flow

```
1. Initialize ProverClient
2. Setup proving key (pk) and verification key (vk)
3. Load model/weights/weights.bin
4. Load model/weights/test_case.json
5. Prepare SP1Stdin (weights + scaled features)
6. Execute simulation (fast, no proof)
7. Decode and validate public values
8. Optionally generate Groth16 proof (--prove flag)
```

## Key Operations

### 1. Setup
```rust
let client = ProverClient::from_env().await;
let pk = client.setup(ELF).await.unwrap();
let vk = pk.verifying_key();
println!("Model Image ID / Program VKey: {}", vk.bytes32());
```

The [[knowledge/zk-proofs/Image ID and VKey|VKey]] is printed here — this is the value stored on-chain.

### 2. Input Preparation
```rust
let mut stdin = SP1Stdin::new();
stdin.write_slice(&weights_bytes);      // Dynamic model weights
stdin.write(&input_features);           // Fixed-point i32[15] features
```

### 3. Simulation
```rust
let (mut public_values, execution_report) = client.execute(ELF, stdin.clone()).await.unwrap();
println!("Cycle count: {}", execution_report.total_instruction_count());
```

Simulation runs the guest program without generating a proof — fast for testing.

### 4. Public Values Decoding
The host decodes the [[knowledge/zk-proofs/Public Values ABI Encoding|ABI-encoded public values]] (544 bytes):
- Features: `int256[15]` at offsets 0..480
- Action token: `uint256` at offset 480..512
- Weights hash: `bytes32` at offset 512..544

### 5. Cross-Validation
```rust
if action_token as usize == test_case.pred_token {
    println!("✅ ZKVM output matches Python model prediction!");
}
```

### 6. Proof Generation (Optional)
```rust
let proof = client.prove(&pk, stdin).groth16().await.unwrap();
serde_json::to_writer_pretty(&mut proof_file, &proof).unwrap();
```

Run with `--prove` flag to generate a real [[knowledge/zk-proofs/Groth16 Proof System|Groth16 proof]].

## Running

```bash
# Simulation only (fast)
cargo run --release --bin zk-llm-script

# With real proof generation
cargo run --release --bin zk-llm-script -- --prove
```

## Build System

The `script/build.rs` file uses `sp1_build::build_program("../program")` to compile the guest ELF at build time. The host then loads it via `include_elf!("zk-llm-program")`.

## Source Location

`script/src/main.rs`

## Related

- [[knowledge/zk-proofs/SP1 zkVM]] — The VM runtime
- [[knowledge/zk-proofs/Guest Program]] — The program being proven
- [[knowledge/zk-proofs/Groth16 Proof System]] — The proof scheme used
- [[knowledge/zk-proofs/Image ID and VKey]] — Program identity from setup
- [[knowledge/zk-proofs/Public Values ABI Encoding]] — Output format
- [[knowledge/ml-model/Weight Serialization]] — Weights loaded by the host
