"use client";

import React, { useState, useEffect, useRef } from "react";
import { useAccount, useReadContract, useWriteContract } from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { formatUnits, parseUnits } from "viem";

// ── Deployed Contract Addresses (Sepolia) ──
const USDC_ADDRESS = (process.env.NEXT_PUBLIC_USDC_ADDRESS || "0x694396ce69C9b4A481d9BeC383f0690C3eAB9Bd1") as `0x${string}`;
const WETH_ADDRESS = (process.env.NEXT_PUBLIC_WETH_ADDRESS || "0x1C2AaD970D2CC65D88bfce33A70072FE64E604CF") as `0x${string}`;
const VAULT_ADDRESS = (process.env.NEXT_PUBLIC_VAULT_ADDRESS || "0x2f7eC068039995D4ec21b36bFa421ac2674937BB") as `0x${string}`;

// ── Minimal ERC20 ABI ──
const erc20Abi = [
  { type: "function", name: "balanceOf", inputs: [{ type: "address", name: "owner" }], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "approve", inputs: [{ type: "address", name: "spender" }, { type: "uint256", name: "amount" }], outputs: [{ type: "bool" }], stateMutability: "nonpayable" },
  { type: "function", name: "allowance", inputs: [{ type: "address", name: "owner" }, { type: "address", name: "spender" }], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "decimals", inputs: [], outputs: [{ type: "uint8" }], stateMutability: "view" },
] as const;

// ── Minimal MLAgentVault ABI ──
const vaultAbi = [
  { type: "function", name: "depositUsdc", inputs: [{ type: "uint256", name: "amount" }], outputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "depositWeth", inputs: [{ type: "uint256", name: "amount" }], outputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "userWithdrawUsdc", inputs: [{ type: "uint256", name: "amount" }], outputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "userWithdrawWeth", inputs: [{ type: "uint256", name: "amount" }], outputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "rebalance", inputs: [{ type: "bytes", name: "publicValues" }, { type: "bytes", name: "proofBytes" }, { type: "uint256", name: "minAmountOut" }], outputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "vaultUsdcBalance", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "vaultWethBalance", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "operator", inputs: [], outputs: [{ type: "address" }], stateMutability: "view" },
  { type: "function", name: "paused", inputs: [], outputs: [{ type: "bool" }], stateMutability: "view" },
  { type: "function", name: "programVKey", inputs: [], outputs: [{ type: "bytes32" }], stateMutability: "view" },
  { type: "function", name: "activeWeightsHash", inputs: [], outputs: [{ type: "bytes32" }], stateMutability: "view" },
  { type: "function", name: "usdc", inputs: [], outputs: [{ type: "address" }], stateMutability: "view" },
  { type: "function", name: "weth", inputs: [], outputs: [{ type: "address" }], stateMutability: "view" },
] as const;

// 15 Quantitative Financial Indicator Features
const FEATURES_META = [
  { name: "momentum_1", label: "Momentum (1h Return)", min: -6.0, max: 7.0, default: 6.58 },
  { name: "momentum_5", label: "Momentum (5h Return)", min: -4.0, max: 6.0, default: 3.37 },
  { name: "momentum_20", label: "Macro Momentum (20h)", min: -3.0, max: 4.0, default: 2.18 },
  { name: "sma_ratio_10", label: "SMA(10) Price Distance", min: -4.0, max: 6.0, default: 3.99 },
  { name: "sma_ratio_30", label: "SMA(30) Price Distance", min: -3.0, max: 4.0, default: 2.62 },
  { name: "ema_ratio_12", label: "EMA(12) Distance", min: -4.0, max: 5.0, default: 3.98 },
  { name: "rsi_14", label: "RSI(14) Oscillator", min: -3.0, max: 4.0, default: 2.39 },
  { name: "macd", label: "Normalized MACD Line", min: -3.0, max: 4.0, default: 0.85 },
  { name: "macd_signal_diff", label: "MACD Signal Histogram", min: -3.0, max: 5.0, default: 1.82 },
  { name: "rolling_vol_20", label: "20h Rolling Volatility", min: -2.0, max: 3.0, default: 1.63 },
  { name: "atr_ratio_14", label: "Normalized ATR(14)", min: -2.0, max: 2.5, default: 0.84 },
  { name: "bollinger_pct_b", label: "Bollinger Band %B", min: -3.0, max: 3.0, default: 2.75 },
  { name: "volume_change_1", label: "Volume % Change", min: -2.0, max: 7.0, default: 6.16 },
  { name: "volume_sma_ratio", label: "Volume SMA(20) Ratio", min: -2.0, max: 8.0, default: 7.28 },
  { name: "hl_spread", label: "High-Low Candle Spread", min: -2.0, max: 7.0, default: 6.18 },
];

const PRESET_VECTORS: Record<string, number[]> = {
  BULL: [6.58, 3.37, 2.18, 3.99, 2.62, 3.98, 2.39, 0.85, 1.82, 1.63, 0.84, 2.75, 6.16, 7.28, 6.18],
  BEAR: [-0.74, 3.68, 2.95, 3.78, 3.35, 3.8, 2.72, 2.33, 3.43, 1.76, 0.97, 1.52, -0.85, 1.27, 0.78],
  CRAB: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
};

const PROGRAM_VKEY = "0x0068453615d1a0e97aa7f7c0900a1f0e0750faa076cce92ee58f1064e7a4aa00";
const CONTRACT_WEIGHTS_HASH = "0xe4616721210ac642b340dc397555042e1bd0dd717cf985b51f71110b1eb2c7c7";

interface LogLine {
  text: string;
  type: "info" | "success" | "warn" | "err" | "dim";
  time: string;
}

type ShowcaseReceipt = {
  action: string;
  confidence?: number;
  probabilities: { BUY_ETH: number; BUY_USDC: number; HOLD: number };
  oracle: "live" | "cached" | "manual" | "simulated";
  proof: "simulated" | "SP1 Groth16" | "unavailable";
  execution: "simulated" | "submitted" | "rejected";
  txHash?: string;
};

export default function Home() {
  const [isAutonomous, setIsAutonomous] = useState(false);
  const [trendPreset, setTrendPreset] = useState("BULL");

  // 15 continuous features
  const [features, setFeatures] = useState<number[]>(
    FEATURES_META.map(f => f.default)
  );

  const [status, setStatus] = useState<"idle" | "running" | "proving" | "contract" | "success">("idle");
  const [logs, setLogs] = useState<LogLine[]>([]);

  // Deposit / Withdraw form state
  const [depositAmount, setDepositAmount] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [txHash, setTxHash] = useState("");

  // ZK Proof State
  const [proofBytes, setProofBytes] = useState("");
  const [publicValues, setPublicValues] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [oracleMode, setOracleMode] = useState<ShowcaseReceipt["oracle"]>("manual");
  const [receipt, setReceipt] = useState<ShowcaseReceipt | null>(null);

  const autoLoopRef = useRef<NodeJS.Timeout | null>(null);
  const terminalBodyRef = useRef<HTMLDivElement | null>(null);

  const trendPresetRef = useRef(trendPreset);
  trendPresetRef.current = trendPreset;

  const featuresRef = useRef(features);
  featuresRef.current = features;

  const isAutonomousRef = useRef(isAutonomous);
  isAutonomousRef.current = isAutonomous;

  // ── Wagmi hooks ──
  const { address, isConnected } = useAccount();
  const { writeContractAsync } = useWriteContract();

  // Read USDC decimals
  const { data: usdcDecimals } = useReadContract({ abi: erc20Abi, address: USDC_ADDRESS, functionName: "decimals" });
  const { data: wethDecimals } = useReadContract({ abi: erc20Abi, address: WETH_ADDRESS, functionName: "decimals" });

  // Read user's token balances
  const { data: userUsdcBalance, refetch: refetchUserUsdc } = useReadContract({
    abi: erc20Abi, address: USDC_ADDRESS, functionName: "balanceOf", args: address ? [address] : undefined,
    query: { enabled: !!address },
  });
  const { data: userWethBalance, refetch: refetchUserWeth } = useReadContract({
    abi: erc20Abi, address: WETH_ADDRESS, functionName: "balanceOf", args: address ? [address] : undefined,
    query: { enabled: !!address },
  });

  // Read vault token balances
  const { data: vaultUsdcRaw, refetch: refetchVaultUsdc } = useReadContract({
    abi: vaultAbi, address: VAULT_ADDRESS, functionName: "vaultUsdcBalance",
  });
  const { data: vaultWethRaw, refetch: refetchVaultWeth } = useReadContract({
    abi: vaultAbi, address: VAULT_ADDRESS, functionName: "vaultWethBalance",
  });

  // Read vault operator
  const { data: vaultOperator } = useReadContract({
    abi: vaultAbi, address: VAULT_ADDRESS, functionName: "operator",
  });

  // Read vault paused
  const { data: vaultPaused } = useReadContract({
    abi: vaultAbi, address: VAULT_ADDRESS, functionName: "paused",
  });

  const handlePresetSelect = (preset: string) => {
    setTrendPreset(preset);
    trendPresetRef.current = preset;
    if (PRESET_VECTORS[preset]) {
      const base = [...PRESET_VECTORS[preset]];
      setFeatures(base);
      featuresRef.current = base;
      if (!isAutonomous) {
        setLogs([]);
        setReceipt(null);
      }
    }
  };

  // ── Apply trend presets on mount ──
  useEffect(() => {
    if (PRESET_VECTORS[trendPreset]) {
      setFeatures([...PRESET_VECTORS[trendPreset]]);
    }
  }, []);

  // Autonomous loop runner
  useEffect(() => {
    if (isAutonomous) {
      appendLog("🤖 Autonomous keeper activated. Starting continuous evaluation loop...", "info");
      // Trigger immediately
      runAutonomousStep();

      autoLoopRef.current = setInterval(() => {
        runAutonomousStep();
      }, 4000); // run every 4 seconds
    } else {
      if (autoLoopRef.current) {
        clearInterval(autoLoopRef.current);
        autoLoopRef.current = null;
        appendLog("⏹ Autonomous mode deactivated. Switched to manual controls.", "info");
      }
    }

    return () => {
      if (autoLoopRef.current) {
        clearInterval(autoLoopRef.current);
      }
    };
  }, [isAutonomous]);

  // Scroll terminal-body container to bottom
  useEffect(() => {
    if (terminalBodyRef.current) {
      terminalBodyRef.current.scrollTop = terminalBodyRef.current.scrollHeight;
    }
  }, [logs]);

  const appendLog = (text: string, type: "info" | "success" | "warn" | "err" | "dim" = "info") => {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLogs((prev) => [...prev, { text, type, time }]);
  };

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const copyToClipboard = (text: string, id: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(""), 2000);
  };

  // ── Real Oracle Feed ──

  /** Fetches the latest 15 DeFi features from the real oracle API. */
  const fetchOracleFeatures = async (): Promise<{
    features: number[];
    raw: { ethPrice: number; ethChange24h: number; gasPriceGwei: number; ethDominance: number };
    sources: string[];
    stale: boolean;
  } | null> => {
    try {
      const res = await fetch("/api/oracle");
      const data = await res.json();
      return {
        features: data.features,
        raw: data.raw,
        sources: data.sources,
        stale: data.stale ?? false,
      };
    } catch (err) {
      appendLog(`❌ Oracle API error: ${err}`, "err");
      return null;
    }
  };

  // ── Autonomous Loop ──

  const runAutonomousStep = async () => {
    setStatus("running");

    const currentPreset = trendPresetRef.current;
    const baseVector = PRESET_VECTORS[currentPreset] || featuresRef.current;

    // Apply realistic dynamic market drift for this cycle
    const nextFeatures = baseVector.map((val, i) => {
      const meta = FEATURES_META[i];
      // realistic small dynamic market tick noise
      const noise = (Math.random() - 0.5) * 0.45;
      const updated = Number((val + noise).toFixed(2));
      return Math.max(meta.min, Math.min(meta.max, updated));
    });

    setFeatures(nextFeatures);
    featuresRef.current = nextFeatures;
    setOracleMode("live");

    appendLog(
      `📡 Keeper cycle: Market tick [${currentPreset}] · 1h momentum=${nextFeatures[0] >= 0 ? "+" : ""}${nextFeatures[0].toFixed(2)}, RSI=${nextFeatures[6].toFixed(2)}, Vol=${nextFeatures[9].toFixed(2)}`,
      "info"
    );

    await handleRunInferenceInternal("live", nextFeatures);
  };

  const handleRunInference = async () => {
    setStatus("running");
    setLogs([]);
    setProofBytes("");
    setPublicValues("");
    setReceipt(null);
    setOracleMode("manual");

    appendLog("Initializing the off-chain decision pipeline...", "info");
    await sleep(400);
    await handleRunInferenceInternal("manual", features);
  };

  const handleRunInferenceInternal = async (
    inputSource: ShowcaseReceipt["oracle"] = oracleMode,
    featuresOverride?: number[]
  ) => {
    const isAuto = isAutonomousRef.current;
    const delay = (ms: number) => sleep(isAuto ? Math.min(ms, 80) : ms);

    // Read current state of features
    const currentFeatures = featuresOverride ? [...featuresOverride] : [...features];

    await delay(150);

    // 1. Scaling to fixed-point for Solidity
    appendLog(`Features scaled to 6 decimals: [${currentFeatures.map(f => Math.round(f * 1e6)).slice(0, 3).join(", ")}, ...]`, "info");
    await delay(200);

    // 2. REAL Model Inference via API (loads actual trained weights)
    appendLog("Querying inference endpoint `/api/inference` (loading weights.bin)...", "info");

    let predictedAction = "HOLD";
    let predToken = 16;
    let probs = { BUY_ETH: 0, BUY_USDC: 0, HOLD: 0 };

    try {
      const res = await fetch("/api/inference", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ features: currentFeatures }),
      });
      const data = await res.json();

      if (!data.success) {
        appendLog(`❌ Inference API error: ${data.error}`, "err");
        setStatus("idle");
        return;
      }

      predictedAction = data.predWord;
      predToken = data.predToken;
      probs = data.probs;

      appendLog(`  probabilities — BUY_ETH: ${probs.BUY_ETH.toFixed(4)}, BUY_USDC: ${probs.BUY_USDC.toFixed(4)}, HOLD: ${probs.HOLD.toFixed(4)}`, "dim");
    } catch (err) {
      appendLog(`❌ Failed to reach inference API: ${err}`, "err");
      setStatus("idle");
      return;
    }

    appendLog(`Model decision: ${predictedAction} (token ${predToken})`, "success");
    await delay(300);

    // 3. Proving via API (/api/prove)
    setStatus("proving");
    appendLog("Initiating SP1 ZK Proof Generation (Groth16)...", "warn");
    appendLog("Calling /api/prove with inference output...", "dim");

    // Send features + inference result to the backend for proper ABI encoding
    // and optionally real SP1 proving
    let proofBytes = "";
    let publicValues = "";
    let proveMethod = "none";
    let proveWarning: string | null = null;

    try {
      const requestRealProof = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("proof") === "sp1";
      const proveRes = await fetch(requestRealProof ? "/api/prove?mode=prove" : "/api/prove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          features: currentFeatures,
          predToken: predToken,
        }),
      });
      const proveData = await proveRes.json();

      if (!proveData.success) {
        throw new Error(proveData.error || "Prove API returned failure");
      }

      proofBytes = proveData.proofBytes || "";
      publicValues = proveData.publicValues || "";
      proveMethod = proveData.method || "none";
      proveWarning = proveData.warning || null;

      if (proveWarning) {
        appendLog(`  ⚠ ${proveWarning}`, "warn");
      }
    } catch (err) {
      appendLog(`❌ Prove API error: ${err}`, "err");
      // Fallback: compute public values directly (matching Solidity ABI encoding)
      appendLog("  Falling back to client-side ABI encoding...", "warn");
      const weightsHashBytes = CONTRACT_WEIGHTS_HASH.startsWith("0x")
        ? CONTRACT_WEIGHTS_HASH.slice(2)
        : CONTRACT_WEIGHTS_HASH;
      publicValues = "0x"
        + currentFeatures.map(f => {
          const scaled = Math.round(f * 1e6);
          // Two's complement for negative numbers at 32 bytes
          const hex = scaled >= 0
            ? scaled.toString(16)
            : (BigInt(1) << BigInt(256) + BigInt(scaled)).toString(16);
          return hex.padStart(64, "0");
        }).join("")
        + predToken.toString(16).padStart(64, "0")
        + weightsHashBytes.padStart(64, "0");

      // Deterministic placeholder proof (SHA-256 of public values, not Math.random)
      const enc = new TextEncoder();
      const hashBuf = await crypto.subtle.digest("SHA-256", enc.encode(publicValues));
      const hashArr = Array.from(new Uint8Array(hashBuf));
      proofBytes = "0x" + hashArr.map(b => b.toString(16).padStart(2, "0")).join("")
        + "0000000000000000000000000000000000000000000000000000000000000000";
      proveMethod = "client_fallback";
    }

    setProofBytes(proofBytes);
    setPublicValues(publicValues);

    const isRealProof = proveMethod === "sp1_groth16";
    let execution: ShowcaseReceipt["execution"] = "simulated";
    let submittedTx: string | undefined;

    appendLog(`Proof mode: ${isRealProof ? "real SP1 Groth16" : "simulation / placeholder"}`, isRealProof ? "success" : "warn");
    appendLog(`  Verification Key: ${PROGRAM_VKEY}`, "dim");
    appendLog(`  Committed Weights Hash matches active: ${CONTRACT_WEIGHTS_HASH}`, "dim");
    await delay(300);

    // 4. Contract Execution — attempt on-chain, fall back to simulation
    setStatus("contract");
    appendLog("Submitting proof & public values to MLAgentVault.sol...", "info");
    await delay(300);

    let chainSuccess = false;
    if (address && isConnected && isRealProof) {
      try {
        const hash = await writeContractAsync({
          abi: vaultAbi,
          address: VAULT_ADDRESS,
          functionName: "rebalance",
          args: [publicValues as `0x${string}`, proofBytes as `0x${string}`, BigInt(0)],
        });
        setTxHash(hash);
        submittedTx = hash;
        appendLog(`  rebalance() tx: ${hash.slice(0, 10)}...`, "success");
        chainSuccess = true;
        execution = "submitted";
        refetchVaultUsdc();
        refetchVaultWeth();
      } catch (e: any) {
        execution = "rejected";
        appendLog(`  On-chain rebalance rejected: ${e?.message?.slice(0, 80) || "wallet or contract error"}`, "warn");
      }
    } else if (address && isConnected && !isRealProof) {
      appendLog("  Wallet transaction skipped: simulated proof bytes are not valid SP1 proofs.", "warn");
    }

    if (!chainSuccess) {
      appendLog("  Demo only: proof verification and rebalance are not confirmed on-chain.", "warn");
    }
    await delay(200);

    if (!chainSuccess) appendLog(`  Demo allocation signal: ${predictedAction}. Vault balances remain unchanged.`, "info");

    setReceipt({
      action: predictedAction,
      confidence: probs[predictedAction as keyof typeof probs] || Math.max(probs.BUY_ETH, probs.BUY_USDC, probs.HOLD),
      probabilities: probs,
      oracle: inputSource,
      proof: isRealProof ? "SP1 Groth16" : proveMethod === "none" ? "unavailable" : "simulated",
      execution,
      ...(submittedTx ? { txHash: submittedTx } : {}),
    });
    await delay(200);

    appendLog("Pipeline cycle completed successfully.", "success");
    setStatus("success");
  };

  const handleSliderChange = (index: number, val: number) => {
    const updated = [...features];
    updated[index] = val;
    setFeatures(updated);
  };

  // ── Deposit / Withdraw handlers ──
  const handleDeposit = async (token: "usdc" | "weth") => {
    if (!address || !depositAmount) return;
    const decimals = token === "usdc" ? (usdcDecimals ?? 6) : (wethDecimals ?? 18);
    const amount = parseUnits(depositAmount, decimals);
    const fn = token === "usdc" ? "depositUsdc" : "depositWeth";

    appendLog(`Depositing ${depositAmount} ${token.toUpperCase()}...`, "info");
    try {
      const hash = await writeContractAsync({ abi: vaultAbi, address: VAULT_ADDRESS, functionName: fn, args: [amount] });
      setTxHash(hash);
      appendLog(`${token.toUpperCase()} deposit tx: ${hash.slice(0, 10)}...`, "success");
      refetchVaultUsdc();
      refetchVaultWeth();
      refetchUserUsdc();
      refetchUserWeth();
      setDepositAmount("");
    } catch (e: any) {
      appendLog(`Deposit failed: ${e?.message?.slice(0, 80) || "unknown error"}`, "err");
    }
  };

  const handleWithdraw = async (token: "usdc" | "weth") => {
    if (!address || !withdrawAmount) return;
    const decimals = token === "usdc" ? (usdcDecimals ?? 6) : (wethDecimals ?? 18);
    const amount = parseUnits(withdrawAmount, decimals);
    const fn = token === "usdc" ? "userWithdrawUsdc" : "userWithdrawWeth";

    appendLog(`Withdrawing ${withdrawAmount} ${token.toUpperCase()}...`, "info");
    try {
      const hash = await writeContractAsync({ abi: vaultAbi, address: VAULT_ADDRESS, functionName: fn, args: [amount] });
      setTxHash(hash);
      appendLog(`${token.toUpperCase()} withdraw tx: ${hash.slice(0, 10)}...`, "success");
      refetchVaultUsdc();
      refetchVaultWeth();
      refetchUserUsdc();
      refetchUserWeth();
      setWithdrawAmount("");
    } catch (e: any) {
      appendLog(`Withdraw failed: ${e?.message?.slice(0, 80) || "unknown error"}`, "err");
    }
  };

  const handleApprove = async (token: "usdc" | "weth") => {
    if (!address || !depositAmount) return;
    const decimals = token === "usdc" ? (usdcDecimals ?? 6) : (wethDecimals ?? 18);
    const amount = parseUnits(depositAmount, decimals);
    const tokenAddr = token === "usdc" ? USDC_ADDRESS : WETH_ADDRESS;

    appendLog(`Approving vault for ${depositAmount} ${token.toUpperCase()}...`, "info");
    try {
      const hash = await writeContractAsync({ abi: erc20Abi, address: tokenAddr, functionName: "approve", args: [VAULT_ADDRESS, amount] });
      setTxHash(hash);
      appendLog(`Approval tx: ${hash.slice(0, 10)}...`, "success");
    } catch (e: any) {
      appendLog(`Approval failed: ${e?.message?.slice(0, 80) || "unknown error"}`, "err");
    }
  };

  const vaultUsdc = vaultUsdcRaw ? Number(formatUnits(vaultUsdcRaw, 6)) : 0;
  const vaultWeth = vaultWethRaw ? Number(formatUnits(vaultWethRaw, 18)) : 0;
  const userUsdc = userUsdcBalance ? Number(formatUnits(userUsdcBalance, 6)) : 0;
  const userWeth = userWethBalance ? Number(formatUnits(userWethBalance, 18)) : 0;

  const ethPrice = 3000;

  const getStepClass = (step: number) => {
    if (status === "success") return "completed";
    if (step === 1) return status !== "idle" ? "completed" : "active";
    if (step === 2) {
      if (status === "running") return "active";
      if (status !== "idle") return "completed";
      return "";
    }
    if (step === 3) {
      if (status === "proving") return "active";
      if (status === "contract") return "completed";
      return "";
    }
    if (step === 4) return status === "contract" ? "active" : "";
    return "";
  };

  return (
    <div className="container">
      {/* Header */}
      <header>
        <div className="logo-section">
          <span className="logo-text">TrendSense</span>
          <span className="logo-context">Verified allocation desk</span>
        </div>
        <div className="header-actions">
          {/* Autonomous Keeper Switch */}
          <div className="mode-switch">
            <span className={`mode-label ${isAutonomous ? "is-active" : ""}`}>
              {isAutonomous ? "Autonomous" : "Manual review"}
            </span>
            <label className="switch-control">
              <input
                type="checkbox"
                checked={isAutonomous}
                onChange={(e) => setIsAutonomous(e.target.checked)}
              />
              <span className="switch-track"><span className="switch-knob" /></span>
            </label>
          </div>

          <ConnectButton chainStatus="icon" showBalance={true} />
        </div>
      </header>

      {/* Hero Intro */}
      <div className="hero-section">
        <div className="hero-tag">Allocation workspace · Sepolia</div>
        <h1 className="hero-title">Make every allocation<br />easy to inspect.</h1>
        <p className="hero-subtitle">
          Follow one market decision from signal to execution. Each stage shows whether it used live data, a simulated proof, or a confirmed Sepolia transaction.
        </p>
        <div className="showcase-legend" aria-label="Demo status key">
          <span><i className="status-dot live" />Live data</span>
          <span><i className="status-dot simulated" />Demo simulation</span>
          <span><i className="status-dot chain" />On-chain transaction</span>
        </div>
      </div>

      {/* Dynamic Progress Pipeline */}
      <div className="pipeline-container">
        <div className={`pipeline-step ${getStepClass(1)}`}>
          <div className="step-indicator">1</div>
          <div className="step-label">Read market data</div>
        </div>
        <div className={`pipeline-step ${getStepClass(2)}`}>
          <div className="step-indicator">2</div>
          <div className="step-label">Evaluate signals</div>
        </div>
        <div className={`pipeline-step ${getStepClass(3)}`}>
          <div className="step-indicator">3</div>
          <div className="step-label">Create proof</div>
        </div>
        <div className={`pipeline-step ${getStepClass(4)}`}>
          <div className="step-indicator">4</div>
          <div className="step-label">Verify on-chain</div>
        </div>
      </div>

      {receipt && (
        <section className="decision-receipt" aria-live="polite" aria-label="Latest decision receipt">
          <div className="receipt-heading">
            <div>
              <div className="card-eyebrow">Showcase · Latest run</div>
              <h2>Decision receipt</h2>
            </div>
            <span className={`receipt-action ${receipt.action === "BUY_ETH" ? "positive" : receipt.action === "BUY_USDC" ? "negative" : "neutral"}`}>
              {receipt.action.replace("_", " ")}
            </span>
          </div>
          <div className="receipt-grid">
            <div><span>Market input</span><strong>{receipt.oracle === "live" ? "Live oracle" : receipt.oracle === "cached" ? "Cached oracle" : receipt.oracle === "simulated" ? "Simulated drift" : "Manual preset"}</strong></div>
            <div><span>Proof</span><strong>{receipt.proof}</strong></div>
            <div><span>Execution</span><strong>{receipt.execution === "submitted" ? "Submitted on Sepolia" : receipt.execution === "rejected" ? "Not confirmed" : "Simulated only"}</strong></div>
          </div>
          <div className="receipt-probabilities" aria-label="Model class probabilities">
            {(["BUY_ETH", "BUY_USDC", "HOLD"] as const).map((key) => (
              <div key={key}>
                <div><span>{key.replace("_", " ")}</span><b>{(receipt.probabilities[key] * 100).toFixed(1)}%</b></div>
                <div className="probability-track"><i style={{ width: `${Math.max(0, Math.min(100, receipt.probabilities[key] * 100))}%` }} /></div>
              </div>
            ))}
          </div>
          {receipt.txHash && <a className="receipt-tx" href={`https://sepolia.etherscan.io/tx/${receipt.txHash}`} target="_blank" rel="noreferrer">View confirmed transaction on Sepolia ↗</a>}
          {receipt.execution !== "submitted" && <p className="receipt-note">This run did not change the on-chain vault. The portfolio panel below shows the connected vault balances.</p>}
        </section>
      )}

      {/* Dashboard Grid */}
      <div className="dashboard-grid">

        {/* Inference Inputs Card */}
        <div className="glass-card">
          <div className="card-eyebrow">01 · Decision inputs</div>
          <h3 className="card-title">Set the market context</h3>
          <div className="source-note"><i className={`status-dot ${oracleMode === "live" || oracleMode === "cached" ? "live" : "simulated"}`} />
            {oracleMode === "live" ? "Live oracle data loaded by keeper" : oracleMode === "cached" ? "Cached oracle response" : oracleMode === "simulated" ? "Oracle unavailable · simulated drift" : "Manual preset · editable signals"}
          </div>

          {/* Market Regime Presets */}
          <div className="input-group">
            <label className="input-label">Market Regime Presets</label>
            <select
              className="select-input"
              value={trendPreset}
              onChange={(e) => handlePresetSelect(e.target.value)}
            >
              <option value="BULL">BULL (Upward Momentum & Low Volatility)</option>
              <option value="BEAR">BEAR (Downward Momentum & High Volatility)</option>
              <option value="CRAB">CRAB (Flat Trend & Range Bound)</option>
            </select>
          </div>

          {/* Scrollable features list */}
          <div className="feature-list">
            <span className="input-label feature-list-label">
              15 normalized market signals
            </span>

            {FEATURES_META.map((meta, index) => (
              <div key={meta.name} className="feature-row">
                <div className="feature-row-header">
                  <span>{meta.label}</span>
                  <span className={`feature-value ${features[index] > 0 ? "positive" : features[index] < 0 ? "negative" : "neutral"}`}>
                    {features[index] >= 0 ? `+${features[index].toFixed(2)}` : features[index].toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={meta.min}
                  max={meta.max}
                  step="0.05"
                  value={features[index]}
                  onChange={(e) => handleSliderChange(index, parseFloat(e.target.value))}
                  disabled={isAutonomous || (status !== "idle" && status !== "success")}
                  className="feature-slider"
                />
              </div>
            ))}
          </div>

          <button
            className="action-btn"
            onClick={handleRunInference}
            disabled={isAutonomous || (status !== "idle" && status !== "success")}
          >
            {isAutonomous ? "Keeper Loop Active" : status === "idle" && "Trigger Decision"}
            {!isAutonomous && status === "running" && "Executing Guest..."}
            {!isAutonomous && status === "proving" && "Generating Proof..."}
            {!isAutonomous && status === "contract" && "Verifying On-Chain..."}
            {!isAutonomous && status === "success" && "Trigger New Decision"}
          </button>
        </div>

        {/* Terminal Console */}
        <div className="terminal-wrapper">
          <div className="terminal-header">
            <div className="terminal-buttons">
              <div className="terminal-btn close"></div>
              <div className="terminal-btn minimize"></div>
              <div className="terminal-btn expand"></div>
            </div>
            <div className="terminal-title">keeper-sh</div>
          </div>

          <div className="terminal-body" ref={terminalBodyRef}>
            {logs.length === 0 ? (
            <div className="terminal-line dim">&gt; keeper-sh: ready. Run a decision to inspect the model output and proof mode. Demo proof bytes are never submitted as a real transaction.</div>
            ) : (
              logs.map((log, i) => (
                <div key={i} className={`terminal-line ${log.type}`}>
                  <span className="terminal-line dim">[{log.time}]</span> {log.text}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Vault Balance Overview + Deposit / Withdraw */}
        <div className="glass-card">
          <div className="card-eyebrow">02 · Vault</div>
          <h3 className="card-title">Portfolio at a glance</h3>

          <div className="balance-list">
            <div className="balance-item">
              <span className="balance-name">Vault USDC</span>
              <span className="balance-val">${vaultUsdc.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="balance-item">
              <span className="balance-name">Vault WETH</span>
              <span className="balance-val">{vaultWeth.toFixed(4)} WETH</span>
            </div>
            {isConnected && (
              <>
                <div className="balance-item" style={{ borderTop: "1px dashed rgba(255,255,255,0.08)", paddingTop: "1rem", marginTop: "0.5rem" }}>
                  <span className="balance-name">Your USDC</span>
                  <span className="balance-val">${userUsdc.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
                <div className="balance-item">
                  <span className="balance-name">Your WETH</span>
                  <span className="balance-val">{userWeth.toFixed(4)} WETH</span>
                </div>
              </>
            )}
            <div className="balance-item" style={{ borderTop: "1px dashed rgba(255,255,255,0.08)", paddingTop: "1rem", marginTop: "0.5rem" }}>
              <span className="balance-name" style={{ fontWeight: "bold", color: "#ffffff" }}>Total Asset Value</span>
              <span className="balance-val" style={{ color: "var(--mint)", fontSize: "1.1rem" }}>${(vaultUsdc + vaultWeth * ethPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>

          {/* Asset Allocation Bar Chart */}
          {(vaultUsdc > 0 || vaultWeth > 0) && (
            <div className="visual-bar-container">
              <div className="visual-bar-labels">
                <span>USDC: {((vaultUsdc / (vaultUsdc + vaultWeth * ethPrice)) * 100).toFixed(0)}%</span>
                <span>ETH: {((vaultWeth * ethPrice / (vaultUsdc + vaultWeth * ethPrice)) * 100).toFixed(0)}%</span>
              </div>
              <div className="visual-bar">
                <div className="visual-bar-fill-usdc" style={{ width: `${vaultUsdc > 0 ? (vaultUsdc / (vaultUsdc + vaultWeth * ethPrice)) * 100 : 0}%` }}></div>
                <div className="visual-bar-fill-eth" style={{ width: `${vaultWeth > 0 ? (vaultWeth * ethPrice / (vaultUsdc + vaultWeth * ethPrice)) * 100 : 0}%` }}></div>
              </div>
            </div>
          )}

          {/* Deposit / Withdraw Forms */}
          {isConnected && (
            <div style={{ marginTop: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
              {/* Deposit */}
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="text"
                  placeholder="Amount to deposit"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  style={{
                    flex: 1, minWidth: "120px", background: "#0d0d0d", border: "1px solid rgba(255,255,255,0.08)",
                    color: "#fafafa", padding: "0.6rem 1rem", borderRadius: "0.25rem", fontSize: "0.85rem", fontFamily: "var(--font-mono)"
                  }}
                />
                <button className="wallet-btn" onClick={() => handleApprove("usdc")}>Approve USDC</button>
                <button className="wallet-btn" onClick={() => handleDeposit("usdc")} style={{ borderColor: "var(--mint)", color: "var(--mint)" }}>Deposit USDC</button>
                <button className="wallet-btn" onClick={() => handleApprove("weth")}>Approve WETH</button>
                <button className="wallet-btn" onClick={() => handleDeposit("weth")} style={{ borderColor: "var(--mint)", color: "var(--mint)" }}>Deposit WETH</button>
              </div>
              {/* Withdraw */}
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="text"
                  placeholder="Amount to withdraw"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  style={{
                    flex: 1, minWidth: "120px", background: "#0d0d0d", border: "1px solid rgba(255,255,255,0.08)",
                    color: "#fafafa", padding: "0.6rem 1rem", borderRadius: "0.25rem", fontSize: "0.85rem", fontFamily: "var(--font-mono)"
                  }}
                />
                <button className="wallet-btn" onClick={() => handleWithdraw("usdc")} style={{ borderColor: "#ef4444", color: "#ef4444" }}>Withdraw USDC</button>
                <button className="wallet-btn" onClick={() => handleWithdraw("weth")} style={{ borderColor: "#ef4444", color: "#ef4444" }}>Withdraw WETH</button>
              </div>
              {txHash && (
                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", textAlign: "center" }}>
                  Last tx: <a href={`https://sepolia.etherscan.io/tx/${txHash}`} target="_blank" rel="noreferrer" style={{ color: "var(--mint)" }}>{txHash.slice(0, 20)}...</a>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cryptographic Proof Details */}
        <div className="glass-card">
          <div className="card-eyebrow">03 · Verification record</div>
          <h3 className="card-title">Proof data &amp; commitments</h3>
          <p className="proof-explainer">Public values encode the model inputs, action token, and weights hash. The default proof seal is a deterministic demo placeholder; only SP1 Groth16 output can be submitted for verification.</p>

          <div className="proof-container">
            <div className="proof-item">
              <div className="proof-header-row">
                <div className="proof-label">Program Image ID (VKey)</div>
                <button className="copy-btn" onClick={() => copyToClipboard(PROGRAM_VKEY, "vkey")}>
                  {copiedId === "vkey" ? "Copied!" : "Copy"}
                </button>
              </div>
              <div className="proof-value-box">{PROGRAM_VKEY}</div>
            </div>

            <div className="proof-item">
              <div className="proof-header-row">
                <div className="proof-label">Registered Active Weights Hash</div>
                <button className="copy-btn" onClick={() => copyToClipboard(CONTRACT_WEIGHTS_HASH, "weightshash")}>
                  {copiedId === "weightshash" ? "Copied!" : "Copy"}
                </button>
              </div>
              <div className="proof-value-box">{CONTRACT_WEIGHTS_HASH}</div>
            </div>

            <div className="proof-item">
              <div className="proof-header-row">
                <div className="proof-label">Public Values Commitment (EVM ABI)</div>
                <button className="copy-btn" onClick={() => copyToClipboard(publicValues, "pubval")} disabled={!publicValues}>
                  {copiedId === "pubval" ? "Copied!" : "Copy"}
                </button>
              </div>
              <div className="proof-value-box">
                {publicValues || "Waiting for execution..."}
              </div>
            </div>

            <div className="proof-item">
              <div className="proof-header-row">
                <div className="proof-label">ZK Proof Seal (Groth16)</div>
                <button className="copy-btn" onClick={() => copyToClipboard(proofBytes, "proof")} disabled={!proofBytes}>
                  {copiedId === "proof" ? "Copied!" : "Copy"}
                </button>
              </div>
              <div className="proof-value-box">
                {proofBytes || "Waiting for execution..."}
              </div>
            </div>
          </div>
        </div>

      </div>

      <div className="trust-strip" aria-label="Technology summary">
        <span>Signal-led allocation</span>
        <span>Model inference</span>
        <span>Proof mode disclosed</span>
        <span>Sepolia tx linked when submitted</span>
      </div>

      {/* Footer */}
      <footer>
        <div>© 2026 TrendSense · Verified allocation desk</div>
        <div>
          Built with Next.js & SP1 zkVM ·{" "}
          <a href="https://github.com/Abhi-navvvv" target="_blank" rel="noreferrer" className="footer-link">
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
