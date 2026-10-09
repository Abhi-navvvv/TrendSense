---
type: architecture
title: System Architecture
created: 2025-07-05
tags:
  - architecture
  - overview
  - pipeline
---

# System Architecture

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]]

The zk-ML Agent Vault is a four-layer pipeline that takes a trained ML model, executes it inside a [[knowledge/zk-proofs/SP1 zkVM|zero-knowledge virtual machine]], generates a [[knowledge/zk-proofs/Groth16 Proof System|Groth16 proof]], and verifies it [[knowledge/smart-contracts/On-Chain Verification|on-chain]] before executing a DeFi trading action.

## Pipeline Diagram

```
┌─────────────┐      ┌──────────────────┐      ┌────────────────┐      ┌──────────────────┐
│  Python      │      │  SP1 zkVM Guest  │      │  SP1 Host      │      │  Solidity         │
│  NumPy MLP   │─────>│  Rust Program    │─────>│  Prover Script │─────>│  MLAgentVault.sol │
│  (Training)  │      │  (Inference)     │      │  (Groth16)     │      │  (Verification)  │
└─────────────┘      └──────────────────┘      └────────────────┘      └──────────────────┘
  model.py             program/src/main.rs       script/src/main.rs      contracts/src/
```

## The Four Layers

### 1. ML Model Layer (Python)
- [[knowledge/ml-model/NumPy MLP Classifier]] — Pure NumPy, no framework dependencies
- [[knowledge/ml-model/Training Pipeline]] — Synthetic data, SGD, 1000 epochs
- [[knowledge/ml-model/Weight Serialization]] — Exports `weights.bin` (float32, little-endian)

### 2. ZK Execution Layer (Rust + SP1)
- [[knowledge/zk-proofs/Guest Program]] — Reads weights + features, runs forward pass inside zkVM
- Computes [[knowledge/zk-proofs/Image ID and VKey|Keccak-256 hash]] of weights for integrity binding
- Uses [[knowledge/concepts/Fixed-Point Arithmetic]] for deterministic inputs (i32 scaled by 1e6)

### 3. Proving Layer (Rust + SP1 SDK)
- [[knowledge/zk-proofs/Host Prover Script]] — Feeds inputs via `SP1Stdin`, runs simulation or proof
- [[knowledge/zk-proofs/Groth16 Proof System]] — Wraps STARK into a succinct ~260 byte proof
- Outputs `proof.json` + [[knowledge/zk-proofs/Public Values ABI Encoding|ABI-encoded public values]]

### 4. On-Chain Layer (Solidity)
- [[knowledge/smart-contracts/MLAgentVault Contract]] — Verifies proof, checks weights hash, executes trade
- [[knowledge/smart-contracts/Security Mechanisms]] — Reentrancy guard, timelocks, epoch withdrawal limits
- [[knowledge/smart-contracts/Model Registry]] — Versioned model upgrades with 24h timelocks

## Key Insight

The [[knowledge/zk-proofs/Image ID and VKey|Image ID (VKey)]] cryptographically binds the *program code* to the proof. The [[knowledge/smart-contracts/MLAgentVault Contract|weights hash]] binds the *model parameters*. Together, they guarantee that a specific model with specific weights produced the trading decision — no tampering possible.

## Related

- [[knowledge/architecture/Data Flow Pipeline]] — Detailed step-by-step data journey
- [[knowledge/architecture/Tech Stack]] — Technology choices and versions
- [[knowledge/concepts/Verifiable Computation]] — The theoretical foundation
