---
type: smart-contracts
title: On-Chain Verification
created: 2025-07-05
tags:
  - solidity
  - verification
  - zk
  - sp1-verifier
---

# On-Chain Verification

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/smart-contracts/MLAgentVault Contract|MLAgentVault Contract]]

On-chain verification is the critical bridge between off-chain [[knowledge/zk-proofs/Groth16 Proof System|ZK proofs]] and on-chain execution. The [[knowledge/smart-contracts/MLAgentVault Contract|vault contract]] uses the SP1 Verifier to validate proofs before executing any trading action.

## Verification Flow

```
1. Operator calls rebalance(publicValues, proofBytes, minAmountOut)
2. Contract calls ISP1Verifier.verifyProof(programVKey, publicValues, proofBytes)
3. Verifier checks the Groth16 proof against the VKey
4. If valid → decode public values → check weights hash → execute trade
5. If invalid → revert with InvalidProof()
```

## The Verifier Interface

```solidity
interface ISP1Verifier {
    function verifyProof(
        bytes32 programVKey,     // Image ID of the guest program
        bytes calldata publicValues,  // ABI-encoded committed outputs
        bytes calldata proofBytes     // Groth16 proof seal
    ) external view;
}
```

## What Gets Verified

| Check | Guarantees |
|-------|-----------|
| [[knowledge/zk-proofs/Image ID and VKey\|programVKey]] matches | The correct program was executed |
| [[knowledge/zk-proofs/Groth16 Proof System\|Groth16 proof]] is valid | Computation was performed correctly |
| `weightsHash == activeWeightsHash` | The correct model weights were used |
| Oracle staleness check | Price data is fresh (< 1 hour old) |

## Public Values Decoding

After verification, the contract decodes the [[knowledge/zk-proofs/Public Values ABI Encoding|ABI-encoded public values]]:

```solidity
(int256[15] memory inputFeatures, uint256 actionToken, bytes32 weightsHash) = 
    abi.decode(publicValues, (int256[15], uint256, bytes32));
```

## Weights Hash Validation

```solidity
if (weightsHash != activeWeightsHash) revert InvalidWeightsHash();
```

This ensures the proof was generated with the [[knowledge/smart-contracts/Model Registry|currently registered model weights]], preventing stale or unauthorized model usage.

## Gas Cost

Groth16 verification costs approximately **~200k gas** on EVM, making it affordable for regular rebalancing operations.

## Error Handling

```solidity
try ISP1Verifier(verifier).verifyProof(programVKey, publicValues, proofBytes) {}
catch { revert InvalidProof(); }
```

## Related

- [[knowledge/smart-contracts/MLAgentVault Contract]] — The contract performing verification
- [[knowledge/zk-proofs/Groth16 Proof System]] — The proof being verified
- [[knowledge/zk-proofs/Image ID and VKey]] — Program identity checked during verification
- [[knowledge/zk-proofs/Public Values ABI Encoding]] — Format of decoded values
- [[knowledge/smart-contracts/Model Registry]] — How VKey and weights hash are managed
- [[knowledge/concepts/Verifiable Computation]] — The paradigm enabling this
