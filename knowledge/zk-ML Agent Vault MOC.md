---
type: moc
title: zk-ML Agent Vault - Map of Content
created: 2025-07-05
tags:
  - moc
  - index
  - hub
---

# zk-ML Agent Vault

> A verifiable DeFi portfolio agent that runs ML model inference inside the SP1 zero-knowledge virtual machine, generating cryptographic proofs that the trading decision was computed honestly before executing it on-chain.

---

## Architecture

- [[knowledge/architecture/System Architecture]] — End-to-end pipeline overview
- [[knowledge/architecture/Data Flow Pipeline]] — Step-by-step data journey from training to on-chain execution
- [[knowledge/architecture/Tech Stack]] — All technologies and their roles

## ML Model Layer

- [[knowledge/ml-model/NumPy MLP Classifier]] — The 2-layer neural network at the heart of the agent
- [[knowledge/ml-model/Training Pipeline]] — Synthetic data generation, backpropagation, weight export
- [[knowledge/ml-model/DeFi Features]] — The 15 continuous market indicators used as inputs
- [[knowledge/ml-model/Weight Serialization]] — Binary export format for cross-language interop

## ZK Proof Layer

- [[knowledge/zk-proofs/SP1 zkVM]] — The zero-knowledge virtual machine runtime
- [[knowledge/zk-proofs/Guest Program]] — Rust program that executes inside the zkVM
- [[knowledge/zk-proofs/Host Prover Script]] — Orchestrator that feeds inputs and generates proofs
- [[knowledge/zk-proofs/Groth16 Proof System]] — The succinct proof scheme used for on-chain verification
- [[knowledge/zk-proofs/Image ID and VKey]] — How program identity is cryptographically bound
- [[knowledge/zk-proofs/Public Values ABI Encoding]] — How committed outputs are structured for EVM

## Smart Contract Layer

- [[knowledge/smart-contracts/MLAgentVault Contract]] — The production DeFi vault
- [[knowledge/smart-contracts/On-Chain Verification]] — How the Solidity contract verifies ZK proofs
- [[knowledge/smart-contracts/Model Registry]] — Versioned model management with timelocks
- [[knowledge/smart-contracts/Security Mechanisms]] — Reentrancy guards, epoch limits, cooldowns, timelocks
- [[knowledge/smart-contracts/Vault Operations]] — Deposits, withdrawals, and rebalancing

## Frontend & API

- [[knowledge/frontend/Dashboard UI]] — Next.js keeper dashboard with autonomous mode
- [[knowledge/frontend/Inference API]] — The `/api/inference` endpoint running real model weights
- [[knowledge/frontend/Wallet Integration]] — RainbowKit + wagmi on-chain interactions

## Core Concepts

- [[knowledge/concepts/Zero-Knowledge Proofs]] — What ZK proofs are and why they matter
- [[knowledge/concepts/Verifiable Computation]] — Proving computation integrity without re-execution
- [[knowledge/concepts/DeFi Vault]] — Automated portfolio management vaults
- [[knowledge/concepts/Trustless Execution]] — Why this architecture removes trust assumptions
- [[knowledge/concepts/Fixed-Point Arithmetic]] — How floats become integers for deterministic ZK execution

---

## What the ZK Proof Guarantees

| Guaranteed | NOT Guaranteed |
|-----------|----------------|
| Model inference was executed exactly as specified | That the model is profitable |
| The exact model weights (bound to Image ID) were used | Real-time price data accuracy |
| Input tokens and output prediction are cryptographically committed | Optimal model architecture |
| No tampering occurred during inference | Protection against adversarial inputs |

---

## Quick Commands

```bash
# Train model
cd model && python model.py

# Copy weights to ZK guest
cp model/weights/weights.bin program/src/weights.bin

# Simulate ZK execution
cargo run --release --bin zk-llm-script

# Generate real Groth16 proof
cargo run --release --bin zk-llm-script -- --prove

# Test smart contracts
cd contracts && forge test -vvv

# Run frontend
pnpm install && pnpm dev:web
```
