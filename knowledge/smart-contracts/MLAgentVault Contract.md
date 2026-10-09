---
type: smart-contracts
title: MLAgentVault Contract
created: 2025-07-05
tags:
  - solidity
  - vault
  - defi
  - smart-contract
---

# MLAgentVault Contract

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/architecture/System Architecture|System Architecture]]

`MLAgentVault.sol` is the production DeFi vault managed by a ZK-verified ML model. It accepts deposits of USDC and WETH, and rebalances the portfolio based on cryptographically proven model decisions.

## Contract Address (Sepolia)

```
0x2f7eC068039995D4ec21b36bFa421ac2674937BB
```

## Core Functions

### `rebalance(publicValues, proofBytes, minAmountOut)`

The central function that:
1. Calls [[knowledge/smart-contracts/On-Chain Verification|ISP1Verifier.verifyProof()]] to validate the [[knowledge/zk-proofs/Groth16 Proof System|Groth16 proof]]
2. Decodes [[knowledge/zk-proofs/Public Values ABI Encoding|ABI-encoded public values]]
3. Checks `weightsHash == activeWeightsHash` (model integrity)
4. Gets live ETH price from Chainlink oracle
5. Executes the action: swap USDC→WETH, swap WETH→USDC, or HOLD

```solidity
function rebalance(bytes calldata publicValues, bytes calldata proofBytes, uint256 minAmountOut)
    external onlyOperator whenNotPaused nonReentrant
```

### Deposit Functions
- `depositUsdc(uint256 amount)` — Deposit USDC into the vault
- `depositWeth(uint256 amount)` — Deposit WETH into the vault

### Withdrawal Functions
- `userWithdrawUsdc(uint256 amount)` — User withdrawal with cooldown + epoch limits
- `userWithdrawWeth(uint256 amount)` — User withdrawal with cooldown + epoch limits
- `withdrawUsdc(uint256 amount, address to)` — Owner emergency withdrawal

See [[knowledge/smart-contracts/Vault Operations]] for full details.

## Immutable State

| Variable | Type | Purpose |
|----------|------|---------|
| `verifier` | `address` | [[knowledge/smart-contracts/On-Chain Verification\|ISP1Verifier]] contract |
| `usdc` | `IERC20` | USDC token contract |
| `weth` | `IERC20` | WETH token contract |
| `priceFeed` | `IPriceFeed` | Chainlink ETH/USD oracle |

## Mutable State

| Variable | Type | Purpose |
|----------|------|---------|
| `programVKey` | `bytes32` | [[knowledge/zk-proofs/Image ID and VKey\|Active program verification key]] |
| `activeWeightsHash` | `bytes32` | Keccak-256 hash of active model weights |
| `operator` | `address` | Authorized rebalance caller |
| `paused` | `bool` | Emergency pause flag |
| `rebalanceRatio` | `uint256` | % of balance to swap (default 50%) |
| `maxSlippageBps` | `uint256` | Max slippage in basis points (default 1%) |

## Action Token Constants

```solidity
uint256 public constant ACTION_BUY_ETH = 14;
uint256 public constant ACTION_BUY_USDC = 15;
uint256 public constant ACTION_HOLD = 16;
```

These match the [[knowledge/ml-model/NumPy MLP Classifier|model's output token mapping]].

## Security

See [[knowledge/smart-contracts/Security Mechanisms]] for reentrancy guards, timelocks, epoch limits, cooldowns, and access control.

## Model Upgrades

See [[knowledge/smart-contracts/Model Registry]] for versioned model management with 24-hour timelocks.

## Source Location

`contracts/src/MLAgentVault.sol`

## Related

- [[knowledge/smart-contracts/On-Chain Verification]] — Proof verification logic
- [[knowledge/smart-contracts/Security Mechanisms]] — All security features
- [[knowledge/smart-contracts/Model Registry]] — Model versioning
- [[knowledge/smart-contracts/Vault Operations]] — Deposit/withdraw/rebalance details
- [[knowledge/zk-proofs/Groth16 Proof System]] — The proofs being verified
- [[knowledge/frontend/Dashboard UI]] — Frontend that interacts with this contract
