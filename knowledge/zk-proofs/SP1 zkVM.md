---
type: zk-proofs
title: SP1 zkVM
created: 2025-07-05
tags:
  - zk
  - sp1
  - zkvm
  - succinct
---

# SP1 zkVM

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/architecture/System Architecture|System Architecture]]

SP1 is a **zero-knowledge virtual machine** built by [Succinct Labs](https://succinct.xyz) that can execute arbitrary Rust programs and generate cryptographic proofs of correct execution.

## How It Works

1. You write a normal Rust program (the "[[knowledge/zk-proofs/Guest Program|guest]]")
2. The program is compiled to a custom ELF binary
3. SP1 executes the program inside a RISC-V-based VM
4. Every instruction is traced and can be proven
5. A [[knowledge/zk-proofs/Groth16 Proof System|Groth16 proof]] attests that the program ran correctly

## Key APIs

### Guest Side (`sp1-zkvm`)
```rust
sp1_zkvm::entrypoint!(main);           // Program entry point
sp1_zkvm::io::read_vec();              // Read dynamic bytes from host
sp1_zkvm::io::read::<T>();             // Read typed data from host
sp1_zkvm::io::commit_slice(&bytes);    // Commit public output values
```

### Host Side (`sp1-sdk`)
```rust
let client = ProverClient::from_env().await;
let pk = client.setup(ELF).await.unwrap();      // Setup proving key
let vk = pk.verifying_key();                      // Get verification key
client.execute(ELF, stdin).await;                  // Simulate (no proof)
client.prove(&pk, stdin).groth16().await;          // Generate Groth16 proof
```

## Guest/Host Architecture

```
┌──────────────────────────────────────┐
│              HOST (script/)          │
│  • Loads weights.bin + test_case     │
│  • Feeds inputs via SP1Stdin         │
│  • Runs simulation or generates      │
│    Groth16 proof                     │
│  • Reads committed public values     │
└──────────────┬───────────────────────┘
               │ SP1Stdin
               ▼
┌──────────────────────────────────────┐
│            GUEST (program/)          │
│  • Reads weights + features          │
│  • Computes Keccak-256 of weights    │
│  • Runs MLP forward pass             │
│  • ABI-encodes public values         │
│  • Commits output via commit_slice   │
└──────────────────────────────────────┘
```

## Image ID / ELF

The guest program is compiled to an ELF binary at build time via `include_elf!("zk-llm-program")`. This produces a deterministic [[knowledge/zk-proofs/Image ID and VKey|Image ID (VKey)]] that uniquely identifies the program.

## Version

This project uses SP1 **v6.2.3** with the `sp1-zkvm` and `sp1-sdk` crates.

## Why SP1?

- **General-purpose:** Any Rust code can run inside it (not just circuits)
- **Developer-friendly:** Write normal Rust, not circuit DSLs
- **EVM-compatible:** Proofs can be verified by Solidity contracts
- **Groth16 wrapper:** Converts internal STARKs to succinct ~260-byte proofs

## Related

- [[knowledge/zk-proofs/Guest Program]] — The Rust code running inside SP1
- [[knowledge/zk-proofs/Host Prover Script]] — The orchestrator feeding inputs
- [[knowledge/zk-proofs/Groth16 Proof System]] — The proof scheme
- [[knowledge/zk-proofs/Image ID and VKey]] — Program identity
- [[knowledge/concepts/Zero-Knowledge Proofs]] — Theoretical foundations
- [[knowledge/concepts/Verifiable Computation]] — What SP1 enables
