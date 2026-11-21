# TrendSense Web Dashboard

Next.js 16 (App Router) dashboard for the **TrendSense** verifiable AI quantitative trading agent. See the root [README.md](../../README.md) and [PROJECT_SUMMARY.md](../../PROJECT_SUMMARY.md) for the full system architecture.

## Tech Stack
- Next.js 16, React 19, TypeScript, Tailwind CSS v4
- RainbowKit, wagmi, viem, TanStack React Query
- Playwright for end-to-end tests

## Getting Started

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) to inspect the live feature matrix, autonomous keeper loop, cryptographic proof elements, and Web3 vault controls.

## Scripts

| Command | Description |
|:---|:---|
| `pnpm dev` | Start the Next.js development server |
| `pnpm build` | Build for production |
| `pnpm start` | Run the production build |
| `pnpm lint` | Run ESLint |
| `pnpm test:e2e` | Run Playwright end-to-end tests |

## API Routes

| Route | Purpose |
|:---|:---|
| `POST /api/inference` | Runs the TypeScript MLP forward pass against exported `public/weights/weights.bin` |
| `GET /api/oracle` | Aggregates live market data from CoinGecko, Etherscan, and DeFi Llama (30s cache) |
| `POST /api/prove` | Produces deterministic 544-byte EVM ABI encoding; supports `?mode=prove` to invoke `zk-llm-script` |
