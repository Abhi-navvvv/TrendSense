---
type: smart-contracts
title: Security Mechanisms
created: 2025-07-05
tags:
  - solidity
  - security
  - reentrancy
  - access-control
  - epoch-limits
---

# Security Mechanisms

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/smart-contracts/MLAgentVault Contract|MLAgentVault Contract]]

The [[knowledge/smart-contracts/MLAgentVault Contract|MLAgentVault]] implements defense-in-depth with multiple security layers to protect deposited funds.

## 1. Access Control

```solidity
modifier onlyOwner()    { if (msg.sender != owner) revert Unauthorized(); _; }
modifier onlyOperator() { if (msg.sender != operator && msg.sender != owner) revert Unauthorized(); _; }
modifier whenNotPaused() { if (paused) revert VaultPaused(); _; }
```

| Role | Permissions |
|------|------------|
| **Owner** | All governance functions, emergency withdrawals, operator updates |
| **Operator** | Can call `rebalance()` (the keeper/bot) |
| **Users** | Deposit + withdraw their own funds (with cooldowns) |

## 2. Reentrancy Guard

```solidity
uint256 private constant _NOT_ENTERED = 1;
uint256 private constant _ENTERED = 2;
uint256 private _reentrancyStatus = _NOT_ENTERED;

modifier nonReentrant() {
    if (_reentrancyStatus == _ENTERED) revert ReentrantCall();
    _reentrancyStatus = _ENTERED;
    _;
    _reentrancyStatus = _NOT_ENTERED;
}
```

Applied to: `rebalance`, `depositUsdc`, `depositWeth`, all withdrawal functions.

## 3. Withdrawal Cooldown

```solidity
if (block.timestamp < lastDepositTimestamp[msg.sender] + 1 days) 
    revert TransferFailed();
```

Users must wait **24 hours** after their last deposit before withdrawing. This prevents flash-loan-style deposit→rebalance→withdraw attacks.

## 4. Epoch Withdrawal Limits

```solidity
uint256 public epochLength = 1 days;
uint256 public maxUsdcWithdrawalPerEpoch;  // 20% of vault balance
uint256 public maxWethWithdrawalPerEpoch;  // 20% of vault balance
```

Each epoch (24h), withdrawal limits are set to **20% of the vault's current balance**. This prevents bank-run scenarios.

Minimum floors prevent bricking when balances are low:
- USDC: `1000 * 1e6` (1,000 USDC)
- WETH: `1e17` (0.1 WETH)

## 5. Timelocked Governance

All critical parameter changes require a **24-hour timelock** via the [[knowledge/smart-contracts/Model Registry|Model Registry]] system. See that note for full details.

## 6. Slippage Protection

```solidity
uint256 public maxSlippageBps = 100; // 1%
```

The `rebalance()` function enforces minimum output amounts during swaps:
```solidity
uint256 effectiveMin = minOut > wethMin ? minOut : wethMin;
if (wethOut < effectiveMin) revert SlippageExceeded(effectiveMin, wethOut);
```

Both the contract's internal slippage check and the caller's `minAmountOut` parameter must be satisfied.

## 7. Oracle Staleness Check

```solidity
uint256 public constant STALENESS_THRESHOLD = 1 hours;

if (block.timestamp - updatedAt > STALENESS_THRESHOLD)
    revert StalePriceData(updatedAt, block.timestamp);
```

The Chainlink price feed must have been updated within the last hour.

## 8. Emergency Pause

The owner can pause all deposits, withdrawals, and rebalancing (subject to the 24h timelock):

```solidity
function proposePause() external onlyOwner;
function executePause() external onlyOwner;  // After 24h
```

## 9. ZK Proof Integrity

The [[knowledge/smart-contracts/On-Chain Verification|proof verification]] itself is a security mechanism — it's mathematically impossible to forge a valid [[knowledge/zk-proofs/Groth16 Proof System|Groth16 proof]] without actually running the computation.

## Custom Errors

```solidity
error InvalidProof();
error Unauthorized();
error TransferFailed();
error InvalidActionToken(uint256 token);
error ReentrantCall();
error SlippageExceeded(uint256 expected, uint256 actual);
error StalePriceData(uint256 updatedAt, uint256 currentTime);
error ZeroAmount();
error VaultPaused();
error InvalidSlippage(uint256 bps);
error ZeroAddress();
error InvalidWeightsHash();
error TimelockNotExpired(uint256 current, uint256 executeAfter);
error ActionNotQueued();
```

## Related

- [[knowledge/smart-contracts/MLAgentVault Contract]] — The contract these mechanisms protect
- [[knowledge/smart-contracts/Model Registry]] — Timelock system details
- [[knowledge/smart-contracts/Vault Operations]] — Protected operations
- [[knowledge/smart-contracts/On-Chain Verification]] — ZK proof verification
- [[knowledge/concepts/DeFi Vault]] — General vault security patterns
