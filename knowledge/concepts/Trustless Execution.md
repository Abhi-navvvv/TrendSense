---
type: concept
title: Trustless Execution
created: 2025-07-05
tags:
  - concept
  - trustless
  - decentralization
  - philosophy
---

# Trustless Execution

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]]

**Trustless execution** means that no participant in a system needs to trust any other participant for the system to function correctly. Instead of trust, the system relies on **mathematical guarantees**.

## The Trust Spectrum

```
Full Trust          Partial Trust          Trustless
   ↓                    ↓                    ↓
"Trust me,           "Trust the             "Verify the
 I ran the model"     multisig"              ZK proof"
```

## How This Project Achieves Trustlessness

### Before (Trusted Model)
```
Operator says: "I ran the model and it said BUY_ETH"
Users:         "We trust you" (or don't)
```

### After (Trustless with ZK)
```
Operator:      Generates Groth16 proof of model execution
Contract:      Verifies proof mathematically
Users:         Don't need to trust anyone — math guarantees correctness
```

## What Makes It Trustless

| Component | Trust Assumption Removed |
|-----------|------------------------|
| [[knowledge/zk-proofs/Groth16 Proof System\|ZK Proof]] | "Did the model actually run?" |
| [[knowledge/zk-proofs/Image ID and VKey\|Image ID]] | "Was the right program used?" |
| [[knowledge/ml-model/Weight Serialization\|Weights Hash]] | "Were the right weights used?" |
| [[knowledge/zk-proofs/Public Values ABI Encoding\|Public Values]] | "Were inputs/outputs honest?" |
| [[knowledge/smart-contracts/Model Registry\|Timelocks]] | "Could the model change without notice?" |
| [[knowledge/smart-contracts/Security Mechanisms\|Epoch Limits]] | "Could all funds be drained instantly?" |

## Remaining Trust Assumptions

No system is fully trustless. Remaining assumptions:
1. **Cryptographic assumptions** — Groth16 relies on the hardness of certain mathematical problems
2. **Oracle trust** — Chainlink price feed must be honest
3. **Model quality** — ZK proves the model *ran correctly*, not that it's *profitable*
4. **Smart contract correctness** — The Solidity code must be bug-free

## Philosophy

Trustless execution is a core principle of blockchain and DeFi:
> "Don't trust, verify."

The zk-ML Agent Vault extends this principle from simple token transfers to **complex ML model inference**, proving that even sophisticated AI decisions can be verified on-chain.

## Related

- [[knowledge/concepts/Zero-Knowledge Proofs]] — The cryptographic foundation
- [[knowledge/concepts/Verifiable Computation]] — The enabling paradigm
- [[knowledge/concepts/DeFi Vault]] — The application context
- [[knowledge/smart-contracts/On-Chain Verification]] — Where trustlessness is enforced
- [[knowledge/architecture/System Architecture]] — The full trustless pipeline
