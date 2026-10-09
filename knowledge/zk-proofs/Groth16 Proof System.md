---
type: zk-proofs
title: Groth16 Proof System
created: 2025-07-05
tags:
  - zk
  - groth16
  - proof
  - snark
  - cryptography
---

# Groth16 Proof System

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/zk-proofs/SP1 zkVM|SP1 zkVM]]

Groth16 is a **succinct non-interactive argument of knowledge (SNARK)** — a type of [[knowledge/concepts/Zero-Knowledge Proofs|zero-knowledge proof]] that produces extremely small proofs (~260 bytes) that can be verified cheaply on-chain.

## Why Groth16?

| Property | Value |
|----------|-------|
| Proof size | ~260 bytes (constant) |
| Verification gas cost | ~200k gas on EVM |
| Verification time | Milliseconds |
| Prover time | Minutes (heavy computation) |
| Trusted setup | Required (per-circuit) |

## SP1's Approach

SP1 internally uses **STARKs** (faster to prove, larger proofs) and then wraps them in a **Groth16 proof** for on-chain verification:

```
STARK (fast proving, large proof)
    ↓ recursive compression
Groth16 (slow wrapping, tiny proof)
    ↓
On-chain verification (~200k gas)
```

This gives the best of both worlds: fast proving + cheap verification.

## Usage in This Project

```rust
// In the host script
let proof = client.prove(&pk, stdin).groth16().await.unwrap();
```

The proof is saved to `proof.json` and its bytes can be submitted to the [[knowledge/smart-contracts/MLAgentVault Contract|MLAgentVault contract]]:

```solidity
ISP1Verifier(verifier).verifyProof(programVKey, publicValues, proofBytes);
```

## What the Proof Attests

The Groth16 proof guarantees that:
1. The [[knowledge/zk-proofs/Guest Program|guest program]] executed correctly
2. The committed [[knowledge/zk-proofs/Public Values ABI Encoding|public values]] are the genuine outputs
3. The program with the given [[knowledge/zk-proofs/Image ID and VKey|Image ID]] produced these outputs
4. No tampering occurred during execution

## Proof vs. Simulation

| Mode | Command | Speed | Produces Proof |
|------|---------|-------|----------------|
| Simulate | `cargo run --release --bin zk-llm-script` | Seconds | No |
| Prove | `cargo run --release --bin zk-llm-script -- --prove` | Minutes | Yes (Groth16) |

## Related

- [[knowledge/concepts/Zero-Knowledge Proofs]] — Theoretical foundations
- [[knowledge/zk-proofs/SP1 zkVM]] — The VM that generates these proofs
- [[knowledge/zk-proofs/Host Prover Script]] — Where proof generation is invoked
- [[knowledge/smart-contracts/On-Chain Verification]] — Where proofs are verified
- [[knowledge/concepts/Verifiable Computation]] — The paradigm this enables
