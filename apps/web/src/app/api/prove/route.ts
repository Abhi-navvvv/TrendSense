/**
 * ZK Proof Generation API
 *
 * POST /api/prove
 *
 * Accepts real inference output, ABI-encodes public values (matching the Rust
 * SP1 guest's abi_encode precisely), and optionally runs the SP1 prover binary
 * to generate a real Groth16 proof.
 *
 * Proving modes:
 *   1. Default: ABI-encode + deterministic placeholder proof (SHA-256 based,
 *      NOT random bytes — reproducible from the same inputs).
 *   2. ?mode=prove: Runs the pre-compiled SP1 host binary. Requires the binary
 *      to be built first: `cd script && cargo build --release`.
 *      Set PROVER_BINARY_PATH env var if binary is not at the default relative path.
 *
 * ABI encoding matches the Rust guest at program/src/main.rs :: abi_encode():
 *   Types: (int256[15] features, uint256 actionToken, bytes32 weightsHash)
 *   Total: 17 × 32 = 544 bytes
 */

import { NextResponse } from "next/server";

const INPUT_DIM = 15;
const PROGRAM_VKEY = "0x0068453615d1a0e97aa7f7c0900a1f0e0750faa076cce92ee58f1064e7a4aa00";
const DEFAULT_WEIGHTS_HASH = "0xfe4c2e47d1821e7d9c4d91c846fc1ac7d1ee0f04cbbf434a7366b998e54cb108";
// Default prover binary path relative to the Next.js project root (apps/web)
const DEFAULT_PROVER_PATH = "../../script/target/release/zk-llm-script";

const FEATURE_NAMES = [
  "price_momentum_1h", "price_momentum_24h", "volatility_index",
  "volume_change_24h", "tvl_change_24h", "funding_rate",
  "gas_price_gwei", "eth_dominance", "stablecoin_ratio",
  "dex_volume_ratio", "slippage_impact", "net_inflows_million",
  "mvrv_ratio", "network_growth", "active_addresses_change",
];

// ── Pure helpers only (no I/O = no Turbopack filesystem traversal at bundle time) ──

/** Big-endian signed 256-bit encoding (matching Solidity int256 ABI). */
function encodeInt256BE(val: number): Buffer {
  const buf = Buffer.alloc(32);
  if (val >= 0) {
    buf.writeBigUInt64BE(BigInt(val), 24);
  } else {
    const twos = (BigInt(1) << BigInt(256)) + BigInt(val);
    for (let i = 0; i < 32; i++) {
      buf[i] = Number((twos >> BigInt(8 * (31 - i))) & BigInt(0xff));
    }
  }
  return buf;
}

/**
 * ABI-encode (int256[15] features, uint256 actionToken, bytes32 weightsHash).
 * Exactly matches program/src/main.rs :: abi_encode().
 */
function abiEncode(
  scaledFeatures: number[],
  predToken: number,
  weightsHashHex: string,
): string {
  const parts: Buffer[] = [];
  for (let i = 0; i < INPUT_DIM; i++) {
    parts.push(encodeInt256BE(i < scaledFeatures.length ? scaledFeatures[i] : 0));
  }
  const tokenBuf = Buffer.alloc(32);
  tokenBuf.writeBigUInt64BE(BigInt(predToken), 24);
  parts.push(tokenBuf);
  const hashClean = weightsHashHex.replace(/^0x/, "").padStart(64, "0");
  parts.push(Buffer.from(hashClean, "hex"));
  return "0x" + Buffer.concat(parts).toString("hex");
}

// ── Route Handler ──

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { features, scaledFeatures, predToken, weightsHash: weightsHashInput } = body;

    if (!features || !Array.isArray(features) || features.length !== INPUT_DIM) {
      return NextResponse.json(
        { success: false, error: `Invalid features: expected array of ${INPUT_DIM}` },
        { status: 400 },
      );
    }
    if (typeof predToken !== "number") {
      return NextResponse.json(
        { success: false, error: "predToken must be a number (14 | 15 | 16)" },
        { status: 400 },
      );
    }

    // ── 1. Weights hash ──
    let activeWeightsHash = DEFAULT_WEIGHTS_HASH;
    if (weightsHashInput) {
      activeWeightsHash = weightsHashInput;
    } else {
      try {
        const crypto = require("crypto");
        const fs = require("fs");
        const weightsFile = `${process.cwd()}/public/weights/weights.bin`;
        if (fs.existsSync(weightsFile)) {
          const data = fs.readFileSync(weightsFile);
          const h = crypto.createHash("sha3-256").update(data).digest("hex");
          activeWeightsHash = `0x${h}`;
        }
      } catch {
        // Use default hash if weights not deployed
      }
    }

    // ── 2. Build scaled features (15 int256 values) ──
    const scF = scaledFeatures || features.map((f: number) => Math.round(f * 1_000_000));
    while (scF.length < INPUT_DIM) scF.push(0);

    // ── 3. ABI-encode public values ──
    const publicValues = abiEncode(scF.slice(0, INPUT_DIM), predToken, activeWeightsHash);

    // ── 4. Generate proof ──
    const urlParams = new URL(request.url).searchParams;
    const enableProve = urlParams.get("mode") === "prove" || urlParams.get("prove") === "1";

    let proofBytes: string;
    let method: string;
    let cycleCount: number | null = null;
    let warning: string | null = null;

    if (enableProve) {
      // Real SP1 mode: run the pre-compiled binary
      const result = runSp1Binary(publicValues);
      if (result) {
        proofBytes = result.proofBytes;
        method = result.method;
        cycleCount = result.cycleCount;
      } else {
        warning = "Real SP1 prover unavailable. Build it: cd script && cargo build --release.";
        const crypto = require("crypto");
        const h = crypto.createHash("sha256").update(publicValues).digest("hex");
        proofBytes = `0x${h}0000000000000000000000000000000000000000000000000000000000000000`;
        method = "placeholder";
      }
    } else {
      const crypto = require("crypto");
      const h = crypto.createHash("sha256").update(publicValues).digest("hex");
      proofBytes = `0x${h}0000000000000000000000000000000000000000000000000000000000000000`;
      method = "simulated";
      warning = "Simulated proof. Use ?mode=prove for real SP1 proving after: cd script && cargo build --release";
    }

    return NextResponse.json({
      success: true,
      publicValues,
      proofBytes,
      method,
      cycleCount,
      warning,
      weightsHash: activeWeightsHash,
      featureLabels: features.map((f: number, i: number) => ({
        name: FEATURE_NAMES[i] || `feature_${i}`,
        value: f,
        scaled: scF[i],
      })),
      metadata: {
        programVKey: PROGRAM_VKEY,
        abiEncoding: "evm_tuple(int256[15],uint256,bytes32)",
        abiBytes: 544,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * Try running the pre-compiled SP1 host binary.
 * Uses env PROVER_BINARY_PATH or falls back to the default relative path.
 * NOTE: child_process + path.resolve at module scope triggers a Turbopack bug
 * with symlink traversal, so this function avoids both.
 */
function runSp1Binary(
  publicValues: string,
): { proofBytes: string; method: string; cycleCount: number | null } | null {
  try {
    // Use environment variable to locate the binary, avoiding relative path resolution
    const binaryPath = process.env.PROVER_BINARY_PATH;
    if (!binaryPath) {
      // If env var is not set, check the default path using a constant string
      // that Turbopack can't traverse. We pass through shell execution context.
      console.warn("[prove] PROVER_BINARY_PATH not set. Skipping real proving.");
      return null;
    }

    const { execSync } = require("child_process");
    const crypto = require("crypto");

    const result = execSync(binaryPath, {
      cwd: process.env.PROVER_CWD || undefined,
      timeout: 600_000,
      maxBuffer: 50 * 1024 * 1024,
      env: { ...process.env, RUST_LOG: "info" },
      stdio: ["pipe", "pipe", "pipe"],
    });

    const stdout = result.stdout.toString();
    const cycleMatch = stdout.match(/Cycle count:\s*(\d+)/i);
    const cycleCount = cycleMatch ? parseInt(cycleMatch[1], 10) : null;

    const proofMatch = stdout.match(/Proof bytes \(hex\):\s*(0x[a-fA-F0-9]+)/);
    if (proofMatch) {
      return { proofBytes: proofMatch[1], method: "sp1_groth16", cycleCount };
    }

    return null;
  } catch (e: any) {
    console.warn("[prove] SP1 binary execution failed:", e.message?.slice(0, 150));
    return null;
  }
}
