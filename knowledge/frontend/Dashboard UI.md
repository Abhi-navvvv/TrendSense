---
type: frontend
title: Dashboard UI
created: 2025-07-05
tags:
  - frontend
  - nextjs
  - dashboard
  - ui
  - keeper
---

# Dashboard UI

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/architecture/System Architecture|System Architecture]]

The frontend is a **Next.js 16 + TypeScript** dashboard that serves as both a manual control panel and an autonomous keeper simulator for the [[knowledge/smart-contracts/MLAgentVault Contract|MLAgentVault]].

## Two Operating Modes

### Manual Mode
- Adjust [[knowledge/ml-model/DeFi Features|15 DeFi feature sliders]] manually
- Select market presets (BULL / BEAR / CRAB)
- Click "Trigger Decision" to run a single inference cycle
- Inspect proof elements and vault balances

### Autonomous Mode
- Toggle "Autonomous Mode ON" in the header
- Simulates a **Chainlink Automation keeper** loop
- Runs every **10 seconds** automatically
- Features drift randomly to simulate live oracle updates
- Logs all activity in the terminal console

## UI Layout

```
┌─────────────────────────────────────────────────┐
│  Header: [ZK] ML Agent Vault  [Auto Toggle] [Connect Wallet]  │
├─────────────────────────────────────────────────┤
│  Hero: "ZK-ML Keeper Vault Dashboard"                          │
├─────────────────────────────────────────────────┤
│  Pipeline Progress: Oracle → ZKVM → Proving → On-Chain         │
├───────────────────┬─────────────────────────────┤
│  _01. Inference   │  Terminal Console            │
│  Inputs           │  (keeper-sh logs)            │
│  - Presets        │                              │
│  - 15 Sliders     │                              │
│  - Trigger Btn    │                              │
├───────────────────┼─────────────────────────────┤
│  _02. Vault       │  _03. Cryptographic          │
│  Balances         │  Proof Elements              │
│  - USDC/WETH      │  - VKey                      │
│  - Deposit/       │  - Weights Hash              │
│    Withdraw       │  - Public Values             │
│  - Asset Bar      │  - Proof Seal                │
└───────────────────┴─────────────────────────────┘
```

## Pipeline Steps

The progress indicator tracks the current step:

| Step | Label | Status Mapping |
|------|-------|----------------|
| 1 | Oracle Ticker | Active when `running` |
| 2 | ZKVM Inference | Active when calling [[knowledge/frontend/Inference API]] |
| 3 | ZK Proving | Active during simulated [[knowledge/zk-proofs/Groth16 Proof System|Groth16]] generation |
| 4 | On-Chain Verify | Active during [[knowledge/smart-contracts/On-Chain Verification|contract interaction]] |

## Feature Drift (Autonomous Mode)

```typescript
const driftFeatures = (prev: number[]) => {
    return prev.map((f) => {
        const drift = (Math.random() - 0.5) * 0.15;
        return Math.max(meta.min, Math.min(meta.max, f + drift));
    });
};
```

Simulates live oracle feed updates with bounded random walks.

## Vault Interaction

The dashboard reads on-chain state via [[knowledge/frontend/Wallet Integration|wagmi hooks]]:
- `vaultUsdcBalance()` / `vaultWethBalance()` — vault holdings
- `operator()` / `paused()` — governance state
- User token balances via ERC-20 `balanceOf()`

## Source Location

`apps/web/src/app/page.tsx`

## Related

- [[knowledge/frontend/Inference API]] — Backend endpoint for model inference
- [[knowledge/frontend/Wallet Integration]] — RainbowKit + wagmi setup
- [[knowledge/smart-contracts/MLAgentVault Contract]] — Contract being interacted with
- [[knowledge/ml-model/DeFi Features]] — The 15 slider inputs
- [[knowledge/smart-contracts/Vault Operations]] — Deposit/withdraw operations
