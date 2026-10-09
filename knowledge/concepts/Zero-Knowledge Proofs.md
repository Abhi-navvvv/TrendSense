---
type: concept
title: Zero-Knowledge Proofs
created: 2025-07-05
tags:
  - concept
  - zk
  - cryptography
  - theory
---

# Zero-Knowledge Proofs

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]]

A **zero-knowledge proof** (ZKP) is a cryptographic method where one party (the **prover**) can convince another party (the **verifier**) that a statement is true, without revealing any information beyond the validity of the statement itself.

## Three Properties

| Property | Meaning |
|----------|---------|
| **Completeness** | If the statement is true, an honest verifier will be convinced |
| **Soundness** | If the statement is false, no cheating prover can convince the verifier |
| **Zero-knowledge** | The verifier learns nothing beyond the fact that the statement is true |

## Types Used in This Project

### SNARKs (Succinct Non-interactive Arguments of Knowledge)
- **Succinct:** Proofs are small (constant size)
- **Non-interactive:** No back-and-forth between prover and verifier
- [[knowledge/zk-proofs/Groth16 Proof System|Groth16]] is a specific SNARK used for on-chain verification

### STARKs (Scalable Transparent Arguments of Knowledge)
- **Scalable:** Proving time scales quasi-linearly
- **Transparent:** No trusted setup required
- [[knowledge/zk-proofs/SP1 zkVM|SP1]] uses STARKs internally, then wraps them in Groth16

## In This Project

The ZK proof guarantees that the [[knowledge/ml-model/NumPy MLP Classifier|ML model]] inference was computed correctly:

```
Prover (off-chain):
  "I ran this model on these inputs and got this output"
  → generates Groth16 proof

Verifier (on-chain):
  Checks proof in ~200k gas
  → convinced the computation was honest
  → executes the trading action
```

The verifier never needs to re-execute the model — the proof is sufficient.

## Why ZK for ML?

| Problem | ZK Solution |
|---------|-------------|
| "Did the operator actually run the model?" | Proof of correct execution |
| "Did they use the right model weights?" | [[knowledge/ml-model/Weight Serialization\|Weights hash]] committed in proof |
| "Could they have manipulated the output?" | Computationally infeasible to forge |
| "Is the model execution transparent?" | [[knowledge/zk-proofs/Public Values ABI Encoding\|Public values]] reveal inputs/outputs |

## Related

- [[knowledge/zk-proofs/SP1 zkVM]] — The ZK runtime used
- [[knowledge/zk-proofs/Groth16 Proof System]] — The specific proof scheme
- [[knowledge/concepts/Verifiable Computation]] — The broader paradigm
- [[knowledge/concepts/Trustless Execution]] — What ZK proofs enable
- [[knowledge/smart-contracts/On-Chain Verification]] — Where proofs are verified
