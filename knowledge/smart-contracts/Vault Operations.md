---
type: smart-contracts
title: Vault Operations
created: 2025-07-05
tags:
  - solidity
  - defi
  - vault
  - deposits
  - withdrawals
  - rebalancing
---

# Vault Operations

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/smart-contracts/MLAgentVault Contract|MLAgentVault Contract]]

The [[knowledge/smart-contracts/MLAgentVault Contract|MLAgentVault]] supports three core operations: deposits, withdrawals, and ZK-verified rebalancing.

## Deposits

Users deposit USDC or WETH into the vault:

```solidity
function depositUsdc(uint256 amount) external whenNotPaused nonReentrant;
function depositWeth(uint256 amount) external whenNotPaused nonReentrant;
```

**Requirements:**
- Amount > 0
- User must have approved the vault to spend their tokens
- Vault must not be paused

**Effects:**
- Tokens transferred from user to vault
- `userUsdcDeposits[user]` / `userWethDeposits[user]` updated
- `lastDepositTimestamp[user]` set to `block.timestamp`

## User Withdrawals

```solidity
function userWithdrawUsdc(uint256 amount) external whenNotPaused nonReentrant;
function userWithdrawWeth(uint256 amount) external whenNotPaused nonReentrant;
```

**Requirements:**
- Amount > 0
- User has sufficient deposit balance
- **24-hour cooldown** since last deposit (see [[knowledge/smart-contracts/Security Mechanisms]])
- Within [[knowledge/smart-contracts/Security Mechanisms|epoch withdrawal limits]] (20% of vault per epoch)

## Owner Emergency Withdrawals

```solidity
function withdrawUsdc(uint256 amount, address to) external onlyOwner nonReentrant;
function withdrawWeth(uint256 amount, address to) external onlyOwner nonReentrant;
```

Subject to the same epoch limits but no cooldown requirement.

## Rebalancing

The core ML-driven operation:

```solidity
function rebalance(
    bytes calldata publicValues,   // ABI-encoded [features, action, weightsHash]
    bytes calldata proofBytes,     // Groth16 proof seal
    uint256 minAmountOut           // Slippage protection
) external onlyOperator whenNotPaused nonReentrant
```

### Rebalance Flow

1. **Verify proof** via [[knowledge/smart-contracts/On-Chain Verification|ISP1Verifier]]
2. **Decode** [[knowledge/zk-proofs/Public Values ABI Encoding|public values]]
3. **Check weights hash** matches `activeWeightsHash`
4. **Get ETH price** from Chainlink oracle (staleness < 1 hour)
5. **Execute action:**

| Action Token | Behavior |
|-------------|----------|
| 14 (`BUY_ETH`) | Swap `rebalanceRatio%` of USDC → WETH |
| 15 (`BUY_USDC`) | Swap `rebalanceRatio%` of WETH → USDC |
| 16 (`HOLD`) | No swap, emit event |

### Swap Mechanics

```solidity
// BUY_ETH: USDC → WETH
uint256 toSwap = (usdcBal * rebalanceRatio) / MAX_BPS;  // 50% of USDC
uint256 wethOut = (toSwap * 1e20) / (ethPrice * 1e6);    // Convert at oracle price
```

**Default parameters:**
- `rebalanceRatio = 5000` (50% of balance)
- `maxSlippageBps = 100` (1% max slippage)

## View Functions

```solidity
function vaultUsdcBalance() external view returns (uint256);
function vaultWethBalance() external view returns (uint256);
function getEthPrice() external view returns (uint256);
```

## Events

```solidity
event Deposited(address indexed user, address indexed token, uint256 amount);
event Withdrawn(address indexed user, address indexed token, uint256 amount);
event Rebalanced(
    int256[15] inputFeatures, 
    uint256 actionToken, 
    string actionName, 
    uint256 swapped, 
    uint256 received
);
```

## Related

- [[knowledge/smart-contracts/MLAgentVault Contract]] — Contract overview
- [[knowledge/smart-contracts/Security Mechanisms]] — Cooldowns, epoch limits, slippage
- [[knowledge/smart-contracts/On-Chain Verification]] — Proof verification step
- [[knowledge/frontend/Dashboard UI]] — UI for deposits and withdrawals
- [[knowledge/concepts/DeFi Vault]] — General vault concepts
