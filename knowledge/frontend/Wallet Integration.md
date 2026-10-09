---
type: frontend
title: Wallet Integration
created: 2025-07-05
tags:
  - frontend
  - wallet
  - wagmi
  - rainbowkit
  - web3
---

# Wallet Integration

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/frontend/Dashboard UI|Dashboard UI]]

The [[knowledge/frontend/Dashboard UI|dashboard]] uses **RainbowKit** for wallet connection UI and **wagmi + viem** for type-safe Ethereum interactions on Sepolia testnet.

## Stack

| Library | Purpose |
|---------|---------|
| `@rainbow-me/rainbowkit` | Wallet connection modal + chain switching |
| `wagmi` | React hooks for contract reads/writes |
| `viem` | Low-level Ethereum utilities (formatUnits, parseUnits) |

## Contract Addresses (Sepolia)

```typescript
const USDC_ADDRESS  = "0x694396ce69C9b4A481d9BeC383f0690C3eAB9Bd1";
const WETH_ADDRESS  = "0x1C2AaD970D2CC65D88bfce33A70072FE64E604CF";
const VAULT_ADDRESS = "0x2f7eC068039995D4ec21b36bFa421ac2674937BB";
```

## Wagmi Hooks Used

### Read Operations
```typescript
useReadContract({ abi: erc20Abi, address: USDC_ADDRESS, functionName: "balanceOf", args: [address] });
useReadContract({ abi: vaultAbi, address: VAULT_ADDRESS, functionName: "vaultUsdcBalance" });
useReadContract({ abi: vaultAbi, address: VAULT_ADDRESS, functionName: "operator" });
useReadContract({ abi: vaultAbi, address: VAULT_ADDRESS, functionName: "paused" });
```

### Write Operations
```typescript
const { writeContractAsync } = useWriteContract();

// Deposit
await writeContractAsync({ abi: vaultAbi, address: VAULT_ADDRESS, functionName: "depositUsdc", args: [amount] });

// Withdraw
await writeContractAsync({ abi: vaultAbi, address: VAULT_ADDRESS, functionName: "userWithdrawUsdc", args: [amount] });

// Rebalance (operator only)
await writeContractAsync({ abi: vaultAbi, address: VAULT_ADDRESS, functionName: "rebalance", args: [publicValues, proofBytes, 0n] });
```

## On-Chain Rebalance Attempt

During the inference cycle, the dashboard attempts a real `rebalance()` call if a wallet is connected:

```typescript
if (address && isConnected) {
    const hash = await writeContractAsync({
        abi: vaultAbi,
        address: VAULT_ADDRESS,
        functionName: "rebalance",
        args: [abiEncoded, mockProof, BigInt(0)],
    });
}
```

This will revert in practice because the mock proof won't pass the [[knowledge/smart-contracts/On-Chain Verification|SP1 verifier]], but it demonstrates the full flow.

## Approval Flow

Before depositing, users must approve the vault contract to spend their tokens:

```typescript
await writeContractAsync({
    abi: erc20Abi,
    address: tokenAddr,
    functionName: "approve",
    args: [VAULT_ADDRESS, amount],
});
```

## Cryptographic Constants

```typescript
const PROGRAM_VKEY = "0x0068453615d1a0e97aa7f7c0900a1f0e0750faa076cce92ee58f1064e7a4aa00";
const CONTRACT_WEIGHTS_HASH = "0xfe4c2e47d1821e7d9c4d91c846fc1ac7d1ee0f04cbbf434a7366b998e54cb108";
```

These correspond to the [[knowledge/zk-proofs/Image ID and VKey|Image ID]] and [[knowledge/ml-model/Weight Serialization|weights hash]] registered on-chain.

## Source Location

- Provider setup: `apps/web/src/app/providers.tsx`
- Main page: `apps/web/src/app/page.tsx`

## Related

- [[knowledge/frontend/Dashboard UI]] — The UI using these hooks
- [[knowledge/smart-contracts/MLAgentVault Contract]] — The contract being called
- [[knowledge/smart-contracts/Vault Operations]] — Deposit/withdraw/rebalance operations
- [[knowledge/zk-proofs/Image ID and VKey]] — VKey displayed in proof elements panel
