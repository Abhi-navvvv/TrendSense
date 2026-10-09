---
type: zk-proofs
title: Public Values ABI Encoding
created: 2025-07-05
tags:
  - zk
  - abi
  - encoding
  - evm
  - public-values
---

# Public Values ABI Encoding

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/zk-proofs/Guest Program|Guest Program]]

The [[knowledge/zk-proofs/Guest Program|guest program]] commits its outputs as **EVM ABI-encoded public values** — a 544-byte blob that the [[knowledge/smart-contracts/MLAgentVault Contract|Solidity contract]] can decode directly with `abi.decode()`.

## Format

```
Total: 17 × 32 bytes = 544 bytes

┌──────────────────────────────────────────────┐
│ Slot 0-14: int256[15] inputFeatures          │ 15 × 32 = 480 bytes
│   - Big-endian, signed two's complement      │
│   - Scaled by 1e6 (fixed-point)              │
├──────────────────────────────────────────────┤
│ Slot 15: uint256 actionToken                 │ 32 bytes
│   - 14 = BUY_ETH, 15 = BUY_USDC, 16 = HOLD │
├──────────────────────────────────────────────┤
│ Slot 16: bytes32 weightsHash                 │ 32 bytes
│   - Keccak-256 of weights.bin                │
└──────────────────────────────────────────────┘
```

## Solidity Decoding

```solidity
(int256[15] memory inputFeatures, uint256 actionToken, bytes32 weightsHash) = 
    abi.decode(publicValues, (int256[15], uint256, bytes32));
```

## Guest-Side Encoding (Rust)

The guest manually constructs the ABI encoding without using any ABI library:

```rust
fn abi_encode(features: &[i32; 15], action_token: u32, weights_hash: &[u8; 32]) -> [u8; 544] {
    let mut bytes = [0u8; 544];
    
    // Encode features (big-endian, two's complement for negatives)
    for i in 0..15 {
        let val = features[i] as i64;
        bytes[i * 32 + 24..(i + 1) * 32].copy_from_slice(&val.to_be_bytes());
        if val < 0 {
            for b in 0..24 { bytes[i * 32 + b] = 0xff; }  // Sign extension
        }
    }
    
    // Encode action token (big-endian uint256)
    // Encode weights hash (raw bytes32)
    ...
}
```

## Why ABI Encoding Inside the Guest?

The encoding is done *inside* the zkVM so it's part of the proven computation. This means:
1. The on-chain contract can trust that the ABI-encoded values weren't tampered with
2. No additional trust is needed for the encoding step
3. The [[knowledge/smart-contracts/On-Chain Verification|verifier]] can decode and use the values directly

## Sign Extension

For negative [[knowledge/concepts/Fixed-Point Arithmetic|fixed-point]] values, two's complement sign extension is required:
```
 0.5 → 500000 → 0x000...07A120
-0.3 → -300000 → 0xFFF...FB6C20
```

## Related

- [[knowledge/zk-proofs/Guest Program]] — Where encoding happens
- [[knowledge/zk-proofs/Host Prover Script]] — Where decoding is validated
- [[knowledge/smart-contracts/On-Chain Verification]] — Where values are used
- [[knowledge/concepts/Fixed-Point Arithmetic]] — Why features are integers
- [[knowledge/ml-model/DeFi Features]] — The 15 features being encoded
