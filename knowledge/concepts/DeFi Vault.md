---
type: concept
title: DeFi Vault
created: 2025-07-05
tags:
  - concept
  - defi
  - vault
  - portfolio
---

# DeFi Vault

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]]

A **DeFi vault** is a smart contract that pools user deposits and executes automated trading strategies. Users deposit tokens, and the vault manages the portfolio according to a predefined strategy.

## How Vaults Typically Work

```
Users deposit tokens → Vault pools funds → Strategy executes → Returns generated
```

## The Trust Problem

Traditional DeFi vaults require trust in:
1. **The strategy operator** — they could front-run or manipulate trades
2. **The algorithm** — it could be changed without notice
3. **The execution** — no way to verify the algorithm actually ran

## How zk-ML Agent Vault Solves This

The [[knowledge/smart-contracts/MLAgentVault Contract|MLAgentVault]] eliminates trust by requiring [[knowledge/concepts/Zero-Knowledge Proofs|ZK proofs]] for every trading decision:

| Traditional Vault | zk-ML Agent Vault |
|-------------------|-------------------|
| Trust the operator | [[knowledge/smart-contracts/On-Chain Verification\|Verify the proof]] |
| Strategy is opaque | Model is [[knowledge/zk-proofs/Image ID and VKey\|cryptographically bound]] |
| Parameters can change silently | [[knowledge/smart-contracts/Model Registry\|24-hour timelocked upgrades]] |
| No execution proof | [[knowledge/zk-proofs/Groth16 Proof System\|Groth16 proof of every decision]] |

## Vault Assets

| Token | Purpose |
|-------|---------|
| USDC | Stablecoin position (risk-off) |
| WETH | ETH position (risk-on) |

The model decides how to rebalance between these based on [[knowledge/ml-model/DeFi Features|market conditions]].

## Security Features

The vault implements multiple [[knowledge/smart-contracts/Security Mechanisms|security mechanisms]]:
- Reentrancy guards on all state-changing functions
- 24-hour withdrawal cooldown after deposits
- Epoch-based withdrawal limits (20% of vault per day)
- Oracle staleness checks (< 1 hour)
- Slippage protection on swaps

## Related

- [[knowledge/smart-contracts/MLAgentVault Contract]] — The specific vault implementation
- [[knowledge/smart-contracts/Vault Operations]] — Deposit/withdraw/rebalance operations
- [[knowledge/smart-contracts/Security Mechanisms]] — Security features
- [[knowledge/concepts/Trustless Execution]] — The goal of ZK-verified vaults
- [[knowledge/concepts/Verifiable Computation]] — The enabling technology
