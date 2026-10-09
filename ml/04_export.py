#!/usr/bin/env python3
"""
04_export.py
------------
Model & Scaling Parameter Serialization for SP1 zkVM Guest and EVM Verification.

Exports:
1. weights.bin: IEEE 754 float32 little-endian binary tensor buffer:
   - W1: [15, 24] (360 floats)
   - b1: [24]     (24 floats)
   - W2: [24, 3]  (72 floats)
   - b2: [3]      (3 floats)
   Total = 459 floats = 1,836 bytes.
2. config.json: Model architecture metadata, feature list, and Keccak-256 weights hash.
3. scaling_params.json: Normalization parameters (mean, std) and fixed-point scale factor (1e6).
4. test_case.json: Real market test vector sampled from out-of-sample data, with expected prediction.

Syncs exported artifacts to:
- ml/weights/
- model/weights/
- program/
- apps/web/public/weights/
"""

import os
import json
import shutil
import argparse
import joblib
import numpy as np
import pandas as pd
from Crypto.Hash import keccak

ML_DIR = os.path.dirname(__file__)
DATA_DIR = os.path.join(ML_DIR, "data")
MODELS_DIR = os.path.join(ML_DIR, "models")
WEIGHTS_EXPORT_DIR = os.path.join(ML_DIR, "weights")
os.makedirs(WEIGHTS_EXPORT_DIR, exist_ok=True)

CLASS_TOKENS = [14, 15, 16]
CLASS_MAP = {14: "BUY_ETH", 15: "BUY_USDC", 16: "HOLD"}

def compute_keccak256(data_bytes: bytes) -> str:
    k = keccak.new(digest_bits=256)
    k.update(data_bytes)
    return "0x" + k.hexdigest()

def python_mlp_forward(x: np.ndarray, W1: np.ndarray, b1: np.ndarray, W2: np.ndarray, b2: np.ndarray):
    """Exact emulation of the SP1 zkVM guest forward pass."""
    # Linear 1
    z1 = np.dot(x, W1) + b1
    # ReLU
    a1 = np.maximum(z1, 0.0)
    # Linear 2
    z2 = np.dot(a1, W2) + b2
    # Softmax
    shift_z2 = z2 - np.max(z2, axis=-1, keepdims=True)
    exp_z2 = np.exp(shift_z2)
    probs = exp_z2 / np.sum(exp_z2, axis=-1, keepdims=True)
    pred_class = np.argmax(probs, axis=-1)
    return z1, a1, z2, probs, pred_class

def export_model(model_name: str = "2_layer_mlp_verifiable"):
    print("=" * 70)
    print("Phase 4: Lightweight Model Export & ZK Integration Pipeline")
    print("=" * 70)

    # 1. Load trained model
    model_path = os.path.join(MODELS_DIR, f"{model_name}.joblib")
    if not os.path.exists(model_path):
        raise FileNotFoundError(f"Model not found at {model_path}. Run ml/03_train_eval.py first.")

    model = joblib.load(model_path)
    print(f"[*] Loaded trained model from {model_path}")

    # Extract MLP weights
    W1 = model.coefs_[0].astype(np.float32)  # [15, 24]
    b1 = model.intercepts_[0].astype(np.float32)  # [24]
    W2 = model.coefs_[1].astype(np.float32)  # [24, 3]
    b2 = model.intercepts_[1].astype(np.float32)  # [3]

    print(f"[*] Extracted weights:")
    print(f"    W1 shape: {W1.shape} ({W1.size} floats)")
    print(f"    b1 shape: {b1.shape} ({b1.size} floats)")
    print(f"    W2 shape: {W2.shape} ({W2.size} floats)")
    print(f"    b2 shape: {b2.shape} ({b2.size} floats)")
    total_floats = W1.size + b1.size + W2.size + b2.size
    print(f"    Total parameters: {total_floats} floats ({total_floats * 4} bytes)")

    # 2. Pack weights into binary format (little-endian float32)
    weights_bin = bytearray()
    for tensor in [W1, b1, W2, b2]:
        weights_bin.extend(tensor.tobytes())

    weights_hash = compute_keccak256(bytes(weights_bin))
    print(f"[✓] Model Keccak-256 Weights Hash: {weights_hash}")

    # 3. Load feature metadata and scaling parameters
    meta_path = os.path.join(DATA_DIR, "feature_metadata.json")
    with open(meta_path, "r") as f:
        meta = json.load(f)

    scaling_params = {
        "features": meta["features"],
        "input_dim": len(meta["features"]),
        "means": meta["means"],
        "stds": meta["stds"],
        "fixed_point_multiplier": meta["fixed_point_scale"]
    }

    config = {
        "features": meta["features"],
        "input_dim": len(meta["features"]),
        "hidden_dim": 24,
        "num_classes": 3,
        "class_tokens": CLASS_TOKENS,
        "weights_hash": weights_hash,
        "total_parameters": total_floats,
        "model_type": "2-Layer MLP (Verifiable)"
    }

    # 4. Generate realistic real-world test case from test_features.csv
    test_csv = os.path.join(DATA_DIR, "test_features.csv")
    df_test = pd.read_csv(test_csv)
    
    # Pick a sample with clear signal (e.g. index 50)
    sample_row = df_test.iloc[min(50, len(df_test)-1)]
    raw_features = np.array([sample_row[feat] for feat in meta["features"]], dtype=np.float32)
    means = np.array(meta["means"], dtype=np.float32)
    stds = np.array(meta["stds"], dtype=np.float32)

    # Standardize
    norm_features = (raw_features - means) / stds
    # Scale to integer fixed-point for EVM/ZKVM
    scaled_features_i32 = [int(round(float(v) * 1_000_000)) for v in norm_features]

    # Run Python emulation of ZKVM guest forward pass
    _, _, _, probs, pred_class = python_mlp_forward(norm_features.reshape(1, -1), W1, b1, W2, b2)
    pred_class_val = int(pred_class[0])
    pred_token_val = CLASS_TOKENS[pred_class_val]
    pred_word_val = CLASS_MAP[pred_token_val]

    test_case = {
        "timestamp": str(sample_row.get("datetime", "N/A")),
        "raw_features": raw_features.tolist(),
        "features": norm_features.tolist(),
        "scaled_features": scaled_features_i32,
        "probs": probs[0].tolist(),
        "pred_class": pred_class_val,
        "pred_token": pred_token_val,
        "pred_word": pred_word_val
    }

    print(f"\n[*] Sample Real Market Test Vector:")
    print(f"    Date: {test_case['timestamp']}")
    print(f"    Prediction: {pred_word_val} (Token: {pred_token_val}, Class: {pred_class_val})")
    print(f"    Probabilities: BUY={probs[0][0]:.4f}, SELL={probs[0][1]:.4f}, HOLD={probs[0][2]:.4f}")

    # 5. Write artifacts to ml/weights/
    weights_file = os.path.join(WEIGHTS_EXPORT_DIR, "weights.bin")
    with open(weights_file, "wb") as f:
        f.write(weights_bin)

    config_file = os.path.join(WEIGHTS_EXPORT_DIR, "config.json")
    with open(config_file, "w") as f:
        json.dump(config, f, indent=2)

    scaling_file = os.path.join(WEIGHTS_EXPORT_DIR, "scaling_params.json")
    with open(scaling_file, "w") as f:
        json.dump(scaling_params, f, indent=2)

    test_case_file = os.path.join(WEIGHTS_EXPORT_DIR, "test_case.json")
    with open(test_case_file, "w") as f:
        json.dump(test_case, f, indent=2)

    print(f"\n[✓] Exported artifacts to {WEIGHTS_EXPORT_DIR}:")
    print(f"    - weights.bin ({len(weights_bin)} bytes)")
    print(f"    - config.json")
    print(f"    - scaling_params.json")
    print(f"    - test_case.json")

    # 6. Synchronize to model/, program/, and apps/web/
    sync_targets = [
        os.path.join(ML_DIR, "..", "model", "weights"),
        os.path.join(ML_DIR, "..", "program"),
        os.path.join(ML_DIR, "..", "apps", "web", "public", "weights")
    ]

    for target in sync_targets:
        os.makedirs(target, exist_ok=True)
        shutil.copy2(weights_file, os.path.join(target, "weights.bin"))
        shutil.copy2(config_file, os.path.join(target, "config.json"))
        shutil.copy2(test_case_file, os.path.join(target, "test_case.json"))
        if os.path.exists(scaling_file):
            shutil.copy2(scaling_file, os.path.join(target, "scaling_params.json"))
        print(f"[✓] Synced weights & metadata to {target}")

    # Also sync weights.bin to program/src/weights.bin
    program_src_bin = os.path.join(ML_DIR, "..", "program", "src", "weights.bin")
    if os.path.exists(os.path.dirname(program_src_bin)):
        shutil.copy2(weights_file, program_src_bin)
        print(f"[✓] Synced weights.bin to {program_src_bin}")

if __name__ == "__main__":
    export_model()
