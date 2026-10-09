---
type: architecture
title: Solutions - 5 Critical Weaknesses
created: 2025-07-05
tags:
  - solutions
  - fixes
  - roadmap
  - security
---

# Solutions — 5 Critical Weaknesses

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]]

This note documents the 5 critical weaknesses identified in the zk-ML Agent Vault and their concrete, implementable solutions.

---

## Fix 1: Swap Functions Don't Actually Swap

**Problem:** `_swapUsdcToWeth()` and `_swapWethToUsdc()` are `internal view` — they calculate amounts but never move tokens.

**Solution:** Integrate Uniswap V3 SwapRouter. Add an `ISwapRouter` interface, make the router an immutable constructor param, and replace the view functions with real swap calls.

See: `contracts/src/interfaces/ISwapRouter.sol` (new)
See: `contracts/src/MLAgentVault.sol` (modified swap functions)

---

## Fix 2: Model Learns If/Else on Synthetic Data

**Problem:** The synthetic training data has hardcoded decision boundaries using only 2 of 15 features. The model is just approximating `if/else`.

**Solution:** Use all 15 features in the decision logic with weighted multi-feature scoring, noisy labels, and non-linear boundaries that actually require a neural network.

See: `model/model.py` (modified `generate_synthetic_data`)

---

## Fix 3: No Real Oracle Pipeline

**Problem:** Features are either random (`Math.random` drift) or static (`test_case.json`). No real data source.

**Solution:** Add a `/api/oracle` endpoint that fetches real market data from CoinGecko + DeFi Llama free APIs, normalized to [-1.0, 1.0]. The frontend and the host prover script both call this endpoint.

See: `apps/web/src/app/api/oracle/route.ts` (new)
See: `script/src/main.rs` (modified to fetch from oracle)

---

## Fix 4: Frontend Proof Is Fake

**Problem:** The dashboard generates random bytes as the proof. It can never pass on-chain verification.

**Solution:** Add a `/api/prove` backend endpoint that shells out to the actual SP1 prover binary, returning a real Groth16 proof. The frontend calls this instead of generating random bytes.

See: `apps/web/src/app/api/prove/route.ts` (new)

---

## Fix 5: Epoch Withdrawal Limits Initialized to Zero

**Problem:** `maxUsdcWithdrawalPerEpoch` and `maxWethWithdrawalPerEpoch` start at 0. First-epoch withdrawals always revert.

**Solution:** Initialize epoch limits in the constructor using the same minimum-floor logic. One-line fix.

See: `contracts/src/MLAgentVault.sol` (modified constructor)

---

## Related

- [[knowledge/smart-contracts/MLAgentVault Contract]] — Contract being fixed
- [[knowledge/ml-model/Training Pipeline]] — Training being improved
- [[knowledge/frontend/Dashboard UI]] — Frontend being upgraded
- [[knowledge/smart-contracts/Security Mechanisms]] — Security being hardened
