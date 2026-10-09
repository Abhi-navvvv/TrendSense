---
type: smart-contracts
title: Model Registry
created: 2025-07-05
tags:
  - solidity
  - governance
  - model-registry
  - timelock
  - upgrades
---

# Model Registry

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/smart-contracts/MLAgentVault Contract|MLAgentVault Contract]]

The Model Registry is a versioned, timelocked system for managing ML model upgrades on-chain. It ensures that model changes are transparent and cannot be executed instantly (preventing rug-pull scenarios).

## Registry State

```solidity
mapping(uint256 => bytes32) public modelVKeys;         // Version → VKey
mapping(uint256 => bytes32) public modelWeightsHashes;  // Version → Weights Hash
uint256 public activeModelVersion;                       // Currently active version
bytes32 public activeWeightsHash;                        // Current weights hash
bytes32 public programVKey;                              // Current program VKey
```

## Upgrade Process (2-Step with Timelock)

### Step 1: Propose (Day 0)
```solidity
function proposeModelUpgrade(
    uint256 version, 
    bytes32 newVKey, 
    bytes32 newWeightsHash
) external onlyOwner;
```
This queues the action with a **24-hour timelock**.

### Step 2: Execute (Day 1+)
```solidity
function executeModelUpgrade(
    uint256 version, 
    bytes32 newVKey, 
    bytes32 newWeightsHash
) external onlyOwner;
```
Can only execute after the timelock expires. Updates:
- `modelVKeys[version]` and `modelWeightsHashes[version]`
- `activeModelVersion`, `programVKey`, `activeWeightsHash`

## Timelock Mechanism

```solidity
uint256 public constant TIMELOCK_DELAY = 24 hours;

mapping(bytes32 => uint256) public timelockedActions;

function queueAction(bytes32 actionId) internal {
    timelockedActions[actionId] = block.timestamp + TIMELOCK_DELAY;
}

function checkTimelock(bytes32 actionId) internal {
    uint256 executeAfter = timelockedActions[actionId];
    if (executeAfter == 0) revert ActionNotQueued();
    if (block.timestamp < executeAfter) revert TimelockNotExpired(...);
    delete timelockedActions[actionId];
}
```

## Timelocked Operations

| Operation | Propose Function | Execute Function |
|-----------|-----------------|-----------------|
| Update VKey | `proposeProgramVKey()` | `executeProgramVKey()` |
| Full model upgrade | `proposeModelUpgrade()` | `executeModelUpgrade()` |
| Change rebalance ratio | `proposeRebalanceRatio()` | `executeRebalanceRatio()` |
| Pause vault | `proposePause()` | `executePause()` |
| Unpause vault | `proposeUnpause()` | `executeUnpause()` |

## Why Timelocks?

Without timelocks, an owner could:
1. Deploy a malicious model that always outputs `BUY_ETH`
2. Instantly register its VKey + weights hash
3. Drain the vault before anyone notices

The 24-hour delay gives depositors time to withdraw if they disagree with a proposed model change.

## Dual Binding Refresher

| Binding | What Changes | When |
|---------|-------------|------|
| [[knowledge/zk-proofs/Image ID and VKey\|VKey]] | When guest program code changes | Recompile guest → new ELF → new VKey |
| Weights Hash | When model is retrained | Train model → new weights.bin → new Keccak hash |

Both must be updated together for a full model upgrade.

## Related

- [[knowledge/smart-contracts/MLAgentVault Contract]] — The contract housing the registry
- [[knowledge/smart-contracts/Security Mechanisms]] — Other security features
- [[knowledge/zk-proofs/Image ID and VKey]] — What VKey represents
- [[knowledge/ml-model/Weight Serialization]] — How weights hash is computed
- [[knowledge/smart-contracts/On-Chain Verification]] — Where registered values are used
