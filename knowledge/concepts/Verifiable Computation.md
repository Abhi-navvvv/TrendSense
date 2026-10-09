---
type: concept
title: Verifiable Computation
created: 2025-07-05
tags:
  - concept
  - verifiable-computation
  - theory
  - trust
---

# Verifiable Computation

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]]

**Verifiable computation** is the ability to prove that a computation was performed correctly, without requiring the verifier to re-execute it. This is the foundational paradigm behind the zk-ML Agent Vault.

## The Problem

In traditional DeFi, users must trust that:
1. The operator ran the correct trading algorithm
2. The algorithm used the claimed parameters
3. No manual override or manipulation occurred

This is an **unverifiable trust assumption**.

## The Solution

With [[knowledge/concepts/Zero-Knowledge Proofs|ZK proofs]], the computation becomes verifiable:

```
Traditional:    User trusts Operator → Operator runs model → Trade executes
Verifiable:     Operator runs model → ZK proof generated → Contract verifies → Trade executes
```

The [[knowledge/smart-contracts/MLAgentVault Contract|smart contract]] only executes the trade if the [[knowledge/zk-proofs/Groth16 Proof System|proof]] passes verification. No trust required.

## What's Verified in This Project

| Aspect | How It's Verified |
|--------|------------------|
| Program correctness | [[knowledge/zk-proofs/Image ID and VKey\|Image ID (VKey)]] binds to exact program code |
| Model weights | Keccak-256 hash committed and checked against [[knowledge/smart-contracts/Model Registry\|on-chain registry]] |
| Input integrity | [[knowledge/ml-model/DeFi Features\|Features]] are committed as [[knowledge/zk-proofs/Public Values ABI Encoding\|public values]] |
| Output integrity | Predicted action is committed and decoded on-chain |
| Execution correctness | [[knowledge/zk-proofs/Groth16 Proof System\|Groth16 proof]] attests to every instruction |

## Cost Trade-off

| | Prover (Off-chain) | Verifier (On-chain) |
|---|---|---|
| **Computation** | Heavy (minutes) | Light (~200k gas) |
| **Who pays** | Operator | Operator (gas) |
| **Trust required** | None | None |

The asymmetry is the key insight: expensive proving happens off-chain, cheap verification happens on-chain.

## Broader Applications

Verifiable computation extends beyond ML inference:
- **ZK bridges:** Prove cross-chain state transitions
- **ZK rollups:** Prove batch transaction validity
- **ZK identity:** Prove credential ownership without revealing details
- **ZK voting:** Prove vote validity without revealing the vote

## Related

- [[knowledge/concepts/Zero-Knowledge Proofs]] — The cryptographic foundation
- [[knowledge/concepts/Trustless Execution]] — What verifiable computation enables
- [[knowledge/zk-proofs/SP1 zkVM]] — The runtime that makes computation verifiable
- [[knowledge/smart-contracts/On-Chain Verification]] — Where verification happens
- [[knowledge/architecture/System Architecture]] — Full pipeline overview
