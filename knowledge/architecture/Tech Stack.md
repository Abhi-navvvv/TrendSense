---
type: architecture
title: Tech Stack
created: 2025-07-05
tags:
  - architecture
  - tech-stack
  - tools
---

# Tech Stack

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/architecture/System Architecture|System Architecture]]

## Technology Matrix

| Layer | Technology | Version | Purpose |
|-------|-----------|---------|---------|
| ML Model | Python 3 + NumPy | 3.9+ | [[knowledge/ml-model/NumPy MLP Classifier\|2-layer MLP]] training + [[knowledge/ml-model/Weight Serialization\|weight export]] |
| ZK Guest | Rust + SP1 zkVM | v6.2.3 | [[knowledge/zk-proofs/Guest Program\|Deterministic inference]] in provable environment |
| ZK Host | Rust + SP1 SDK + Tokio | latest | [[knowledge/zk-proofs/Host Prover Script\|Proof generation]] (Groth16 wrapper) |
| Smart Contract | Solidity 0.8.20 | ^0.8.20 | [[knowledge/smart-contracts/On-Chain Verification\|Proof verification]] + [[knowledge/smart-contracts/Vault Operations\|vault management]] |
| Frontend | Next.js 16 + TypeScript | 16.x | [[knowledge/frontend/Dashboard UI\|Dashboard]] with live [[knowledge/frontend/Inference API\|inference API]] |
| Contract Testing | Foundry (forge) | latest | Unit + fuzz tests for Solidity |
| Wallet | RainbowKit + wagmi + viem | latest | [[knowledge/frontend/Wallet Integration\|Web3 wallet connection]] |

## Project Structure

```
zk-ml-agent/
├── model/                # Python ML layer
│   ├── model.py          # NumPy MLP: training + export
│   └── weights/          # Serialized model artifacts
├── program/              # SP1 zkVM guest (Rust)
│   └── src/main.rs       # Forward pass inside zkVM
├── script/               # SP1 host prover (Rust)
│   └── src/main.rs       # Proof generation orchestrator
├── contracts/            # Solidity smart contracts
│   ├── src/              # MLAgentVault.sol + interfaces
│   └── test/             # Foundry test suite
├── apps/web/             # Next.js frontend
│   └── src/app/          # Dashboard + API routes
├── Cargo.toml            # Rust workspace root
└── package.json          # pnpm workspace root
```

## Build System

- **Rust workspace:** `Cargo.toml` manages `program/` and `script/` crates
- **pnpm workspace:** `pnpm-workspace.yaml` manages `apps/web/`
- **Foundry:** `contracts/foundry.toml` manages Solidity compilation and testing
- **SP1 build:** `script/build.rs` compiles the guest ELF at build time via `include_elf!`

## Key Dependencies

### Rust
- `sp1-zkvm` — Guest-side zkVM syscalls (read, write, commit)
- `sp1-sdk` — Host-side prover client, stdin, proof generation
- `tiny-keccak` — Keccak-256 hashing inside the guest
- `serde` / `serde_json` — Serialization for test case loading
- `tokio` — Async runtime for SP1 network proving
- `hex` — Hex encoding for proof bytes display

### Solidity
- `ISP1Verifier` — Interface for the SP1 on-chain verifier
- `IERC20` / `IPriceFeed` — Standard DeFi interfaces

### Frontend
- `wagmi` / `viem` — Type-safe Ethereum interactions
- `@rainbow-me/rainbowkit` — Wallet connection UI

## Related

- [[knowledge/architecture/System Architecture]] — How these technologies connect
- [[knowledge/architecture/Data Flow Pipeline]] — Data journey across the stack
