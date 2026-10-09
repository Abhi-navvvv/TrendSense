---
type: frontend
title: Inference API
created: 2025-07-05
tags:
  - frontend
  - api
  - inference
  - nextjs
  - route
---

# Inference API

> [[knowledge/zk-ML Agent Vault MOC|Back to MOC]] | [[knowledge/frontend/Dashboard UI|Dashboard UI]]

The inference API (`/api/inference`) is a Next.js API route that runs **real model inference** using the trained weights — not a simulation.

## Endpoint

```
POST /api/inference
```

## Request

```json
{
  "features": [0.1, 0.5, -0.3, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.6, 0.0, 0.0, 0.0]
}
```

An array of 15 continuous [[knowledge/ml-model/DeFi Features|DeFi features]], each in `[-1.0, 1.0]`.

## Response

```json
{
  "success": true,
  "inputTokens": [1, 3, 4, 7, 9, 13, 0, 0],
  "prompt": ["<bos>", "MARKET", "BULL", "VOLATILITY", "LOW", "ACTION"],
  "probs": { "BUY_ETH": 0.92, "BUY_USDC": 0.03, "HOLD": 0.05 },
  "predClass": 0,
  "predToken": 14,
  "predWord": "BUY_ETH",
  "confidence": 0.92
}
```

## How It Works

1. Loads `model/weights/weights.bin` and `model/weights/config.json`
2. Parses weight matrices (W1, b1, W2, b2) from binary
3. Runs the [[knowledge/ml-model/NumPy MLP Classifier|MLP forward pass]] in TypeScript/JavaScript
4. Returns probabilities, predicted class, and confidence

## Integration with Dashboard

The [[knowledge/frontend/Dashboard UI|dashboard]] calls this endpoint during each inference cycle:

```typescript
const res = await fetch("/api/inference", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ features: currentFeatures }),
});
```

The response probabilities are displayed in the terminal console, and the predicted action drives the simulated rebalance.

## Source Location

`apps/web/src/app/api/inference/route.ts`

## Related

- [[knowledge/frontend/Dashboard UI]] — Frontend that calls this API
- [[knowledge/ml-model/NumPy MLP Classifier]] — The model being run
- [[knowledge/ml-model/Weight Serialization]] — weights.bin format loaded by the API
- [[knowledge/ml-model/DeFi Features]] — Input features
