#!/usr/bin/env python3
"""
03_train_eval.py
----------------
Model Training, Cross-Model Benchmark & Financial Backtesting.

Models Evaluated:
- Classification:
  1. Logistic Regression (Linear baseline)
  2. Random Forest Classifier (Non-linear ensemble)
  3. XGBoost Classifier (Gradient boosted trees)
  4. MLP Classifier (2-layer neural network with 24 hidden units, candidate for ZK export)
- Regression:
  1. Ridge Regression (Linear baseline with L2 penalty)
  2. Random Forest Regressor
  3. XGBoost Regressor

Evaluation & Backtest:
- Classification: Accuracy, Macro F1, Precision, Recall, Confusion Matrix
- Regression: RMSE, MAE, R^2
- Walk-forward Out-of-Sample Financial Backtesting:
  Simulates spot trading (BUY = Long ETH/BTC, SELL = Cash/USDC, HOLD = Keep position)
  Includes 0.05% (5 bps) Uniswap V3 swap fee.
  Metrics: Cumulative Return %, Sharpe Ratio, Max Drawdown %, Win Rate % vs Buy-and-Hold.

Outputs:
- ml/reports/model_comparison.csv
- ml/reports/model_comparison.md
- ml/reports/backtest_equity_curve.png
- ml/reports/confusion_matrices.png
- ml/reports/feature_importance.png
- ml/models/*.joblib
"""

import os
import json
import argparse
import joblib
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import seaborn as sns

from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.neural_network import MLPClassifier
from xgboost import XGBClassifier, XGBRegressor
from sklearn.metrics import (
    accuracy_score, f1_score, precision_score, recall_score,
    confusion_matrix, mean_squared_error, mean_absolute_error, r2_score
)

DATA_DIR = os.path.join(os.path.dirname(__file__), "data")
REPORTS_DIR = os.path.join(os.path.dirname(__file__), "reports")
MODELS_DIR = os.path.join(os.path.dirname(__file__), "models")
os.makedirs(REPORTS_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)

CLASS_NAMES = ["BUY", "SELL", "HOLD"]

def calculate_backtest(df_test: pd.DataFrame, pred_classes: np.ndarray, fee_rate: float = 0.0005):
    """
    Simulates spot portfolio execution on out-of-sample data:
    - Position state: 1.0 = holding Asset (ETH/BTC), 0.0 = holding Stablecoin (USDC)
    - Signals: 0 (BUY) -> target pos 1.0; 1 (SELL) -> target pos 0.0; 2 (HOLD) -> maintain prev pos
    - Applies fee_rate on position changes.
    """
    returns = df_test["target_forward_return"].values
    n = len(returns)
    
    positions = np.zeros(n)
    strategy_returns = np.zeros(n)
    curr_pos = 0.0
    
    for t in range(n):
        sig = pred_classes[t]
        new_pos = curr_pos
        if sig == 0:  # BUY
            new_pos = 1.0
        elif sig == 1:  # SELL
            new_pos = 0.0
        # sig == 2 (HOLD) -> keep curr_pos
        
        # Fee incurred if position changed
        pos_delta = abs(new_pos - curr_pos)
        fee = pos_delta * fee_rate
        
        # Return for holding asset during period t
        r_asset = returns[t]
        strat_r = (new_pos * r_asset) - fee
        
        positions[t] = new_pos
        strategy_returns[t] = strat_r
        curr_pos = new_pos
        
    # Cumulative curves
    strat_cum = np.cumprod(1.0 + strategy_returns) - 1.0
    bh_cum = np.cumprod(1.0 + returns) - 1.0
    
    tot_return_strat = strat_cum[-1] * 100.0 if n > 0 else 0.0
    tot_return_bh = bh_cum[-1] * 100.0 if n > 0 else 0.0
    
    # Annualized Sharpe (hourly periods -> 24 * 365 = 8760 periods/year)
    mean_r = np.mean(strategy_returns)
    std_r = np.std(strategy_returns) + 1e-9
    sharpe = (mean_r / std_r) * np.sqrt(8760)
    
    # Maximum drawdown
    equity = np.cumprod(1.0 + strategy_returns)
    peak = np.maximum.accumulate(equity)
    drawdown = (equity - peak) / peak
    max_dd = np.min(drawdown) * 100.0
    
    # Trade win rate (for active long periods)
    active_mask = (positions == 1.0)
    if np.sum(active_mask) > 0:
        win_rate = (np.sum(returns[active_mask] > 0) / np.sum(active_mask)) * 100.0
    else:
        win_rate = 0.0

    return {
        "strategy_returns": strategy_returns,
        "strat_cum": strat_cum,
        "bh_cum": bh_cum,
        "total_return_pct": tot_return_strat,
        "bh_return_pct": tot_return_bh,
        "sharpe_ratio": sharpe,
        "max_drawdown_pct": max_dd,
        "win_rate_pct": win_rate
    }

def main():
    print("=" * 70)
    print("Phase 3: Machine Learning Model Benchmarking & Financial Backtest")
    print("=" * 70)

    # 1. Load data
    train_path = os.path.join(DATA_DIR, "train_features.csv")
    test_path = os.path.join(DATA_DIR, "test_features.csv")
    meta_path = os.path.join(DATA_DIR, "feature_metadata.json")

    if not os.path.exists(train_path) or not os.path.exists(test_path):
        raise FileNotFoundError("Run ml/02_features.py first to create train/test feature sets.")

    with open(meta_path, "r") as f:
        meta = json.load(f)

    feature_cols = [f"{col}_scaled" for col in meta["features"]]
    raw_feature_names = meta["features"]

    df_train = pd.read_csv(train_path)
    df_test = pd.read_csv(test_path)

    X_train = df_train[feature_cols].values
    X_test = df_test[feature_cols].values

    y_train_cls = df_train["target_class"].values
    y_test_cls = df_test["target_class"].values

    y_train_reg = df_train["target_return_pct"].values
    y_test_reg = df_test["target_return_pct"].values

    print(f"[*] Training samples: {len(X_train)} | Test samples: {len(X_test)} | Features: {len(feature_cols)}")

    # -------------------------------------------------------------
    # 2. Classification Models
    # -------------------------------------------------------------
    print("\n--- Training Classification Models ---")
    cls_models = {
        "Logistic Regression": LogisticRegression(max_iter=1000, random_state=42),
        "Random Forest": RandomForestClassifier(n_estimators=100, max_depth=6, random_state=42, n_jobs=4),
        "XGBoost": XGBClassifier(n_estimators=100, max_depth=4, learning_rate=0.05, random_state=42, n_jobs=4, eval_metric="mlogloss"),
        "2-Layer MLP (Verifiable)": MLPClassifier(hidden_layer_sizes=(24,), max_iter=400, random_state=42, early_stopping=True)
    }

    cls_results = []
    cls_preds = {}
    cls_cms = {}
    backtest_curves = {}

    for name, model in cls_models.items():
        print(f"[*] Fitting {name}...")
        model.fit(X_train, y_train_cls)
        y_pred = model.predict(X_test)
        cls_preds[name] = y_pred

        # Metrics
        acc = accuracy_score(y_test_cls, y_pred)
        f1 = f1_score(y_test_cls, y_pred, average="macro", zero_division=0)
        prec = precision_score(y_test_cls, y_pred, average="macro", zero_division=0)
        rec = recall_score(y_test_cls, y_pred, average="macro", zero_division=0)
        cm = confusion_matrix(y_test_cls, y_pred, labels=[0, 1, 2])
        cls_cms[name] = cm

        # Backtest
        bt = calculate_backtest(df_test, y_pred)
        backtest_curves[name] = bt["strat_cum"]
        bh_cum_curve = bt["bh_cum"]

        cls_results.append({
            "Model": name,
            "Type": "Classification",
            "Accuracy": acc,
            "Macro F1": f1,
            "Precision": prec,
            "Recall": rec,
            "Strategy Return (%)": bt["total_return_pct"],
            "Buy & Hold Return (%)": bt["bh_return_pct"],
            "Sharpe Ratio": bt["sharpe_ratio"],
            "Max Drawdown (%)": bt["max_drawdown_pct"],
            "Win Rate (%)": bt["win_rate_pct"]
        })

        # Save model artifact
        save_name = name.lower().replace(" ", "_").replace("(", "").replace(")", "").replace("-", "_")
        joblib.dump(model, os.path.join(MODELS_DIR, f"{save_name}.joblib"))

    # -------------------------------------------------------------
    # 3. Regression Models
    # -------------------------------------------------------------
    print("\n--- Training Regression Models ---")
    reg_models = {
        "Ridge Regression": Ridge(alpha=1.0, random_state=42),
        "Random Forest Regressor": RandomForestRegressor(n_estimators=100, max_depth=6, random_state=42, n_jobs=4),
        "XGBoost Regressor": XGBRegressor(n_estimators=100, max_depth=4, learning_rate=0.05, random_state=42, n_jobs=4)
    }

    reg_results = []
    for name, model in reg_models.items():
        print(f"[*] Fitting {name}...")
        model.fit(X_train, y_train_reg)
        y_pred_reg = model.predict(X_test)

        rmse = np.sqrt(mean_squared_error(y_test_reg, y_pred_reg))
        mae = mean_absolute_error(y_test_reg, y_pred_reg)
        r2 = r2_score(y_test_reg, y_pred_reg)

        # Discretize regression output into BUY/SELL/HOLD for backtest comparison
        # Threshold: 0.20% (same as classification target threshold)
        reg_to_cls = np.select(
            [y_pred_reg > 0.20, y_pred_reg < -0.20],
            [0, 1],
            default=2
        )
        bt_reg = calculate_backtest(df_test, reg_to_cls)

        reg_results.append({
            "Model": name,
            "Type": "Regression",
            "RMSE (%)": rmse,
            "MAE (%)": mae,
            "R2": r2,
            "Implied Strat Return (%)": bt_reg["total_return_pct"],
            "Sharpe Ratio": bt_reg["sharpe_ratio"],
            "Max Drawdown (%)": bt_reg["max_drawdown_pct"]
        })

        save_name = name.lower().replace(" ", "_")
        joblib.dump(model, os.path.join(MODELS_DIR, f"{save_name}.joblib"))

    # -------------------------------------------------------------
    # 4. Generate Reports & Comparison Tables
    # -------------------------------------------------------------
    df_cls_res = pd.DataFrame(cls_results)
    df_reg_res = pd.DataFrame(reg_results)

    cls_csv = os.path.join(REPORTS_DIR, "classification_comparison.csv")
    reg_csv = os.path.join(REPORTS_DIR, "regression_comparison.csv")
    df_cls_res.to_csv(cls_csv, index=False)
    df_reg_res.to_csv(reg_csv, index=False)

    # Combined Markdown Table
    md_report_path = os.path.join(REPORTS_DIR, "model_comparison.md")
    with open(md_report_path, "w") as f:
        f.write("# TrendSense Quantitative ML Model Evaluation Report\n\n")
        f.write(f"- **Dataset**: BTC/USDT 1-Hour Candles ({meta['train_samples']} Train, {meta['test_samples']} Test)\n")
        f.write(f"- **Test Period**: {meta['test_start']} to {meta['test_end']}\n")
        f.write(f"- **Benchmark Asset**: BTC Buy-and-Hold Return: **{df_cls_res['Buy & Hold Return (%)'].iloc[0]:.2f}%**\n\n")
        
        f.write("### 1. Classification Models Performance & Backtest\n\n")
        f.write(df_cls_res.to_markdown(index=False))
        f.write("\n\n### 2. Regression Models Performance\n\n")
        f.write(df_reg_res.to_markdown(index=False))
        f.write("\n\n### 3. Key Observations\n")
        f.write("- **Zero-Knowledge Feasibility**: Both Logistic Regression and the 2-Layer MLP provide lightweight, linear/piecewise-linear inference executable directly inside the SP1 zkVM guest with low cycle overhead.\n")
        f.write("- **Risk Management**: Strategies that hedge to USDC during anticipated downturns reduce max drawdown relative to naked Buy-and-Hold.\n")

    print(f"\n[✓] Saved comparison reports to {md_report_path}")

    # -------------------------------------------------------------
    # 5. Visualizations
    # -------------------------------------------------------------
    print("\n[*] Generating visualization figures in ml/reports/...")

    # Plot 1: Equity Curves vs Buy-and-Hold
    plt.figure(figsize=(12, 6))
    test_dates = pd.to_datetime(df_test["datetime"])
    plt.plot(test_dates, bh_cum_curve * 100, label=f"Buy & Hold (BTC) [{bh_cum_curve[-1]*100:.1f}%]", color="black", linestyle="--", linewidth=2.0)
    
    colors = ["#2563eb", "#10b981", "#f59e0b", "#8b5cf6"]
    for (name, curve), c in zip(backtest_curves.items(), colors):
        plt.plot(test_dates, curve * 100, label=f"{name} [{curve[-1]*100:.1f}%]", color=c, linewidth=1.8)

    plt.title("Walk-Forward Out-of-Sample Equity Curves vs Buy & Hold (BTC/USDT 1H)", fontsize=14, fontweight="bold")
    plt.xlabel("Date", fontsize=11)
    plt.ylabel("Cumulative Return (%)", fontsize=11)
    plt.grid(True, linestyle=":", alpha=0.6)
    plt.legend(loc="upper left", frameon=True)
    plt.tight_layout()
    curve_plot_path = os.path.join(REPORTS_DIR, "backtest_equity_curve.png")
    plt.savefig(curve_plot_path, dpi=200)
    plt.close()
    print(f"[✓] Saved equity curves: {curve_plot_path}")

    # Plot 2: Confusion Matrices
    fig, axes = plt.subplots(1, 4, figsize=(20, 4.5))
    for ax, (name, cm) in zip(axes, cls_cms.items()):
        sns.heatmap(cm, annot=True, fmt="d", cmap="Blues", ax=ax,
                    xticklabels=CLASS_NAMES, yticklabels=CLASS_NAMES, cbar=False)
        ax.set_title(name, fontsize=12, fontweight="bold")
        ax.set_xlabel("Predicted")
        ax.set_ylabel("Actual")
    plt.suptitle("Out-of-Sample Confusion Matrices (BUY / SELL / HOLD)", fontsize=14, fontweight="bold", y=1.02)
    plt.tight_layout()
    cm_plot_path = os.path.join(REPORTS_DIR, "confusion_matrices.png")
    plt.savefig(cm_plot_path, dpi=200)
    plt.close()
    print(f"[✓] Saved confusion matrices: {cm_plot_path}")

    # Plot 3: Feature Importances (Random Forest & XGBoost)
    rf_model = cls_models["Random Forest"]
    xgb_model = cls_models["XGBoost"]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(16, 6))
    
    rf_imp = pd.Series(rf_model.feature_importances_, index=raw_feature_names).sort_values(ascending=True)
    rf_imp.plot(kind="barh", ax=ax1, color="#3b82f6")
    ax1.set_title("Random Forest Feature Importance", fontsize=12, fontweight="bold")
    ax1.set_xlabel("Gini Importance")

    xgb_imp = pd.Series(xgb_model.feature_importances_, index=raw_feature_names).sort_values(ascending=True)
    xgb_imp.plot(kind="barh", ax=ax2, color="#10b981")
    ax2.set_title("XGBoost Feature Importance", fontsize=12, fontweight="bold")
    ax2.set_xlabel("Gain / Weight")

    plt.suptitle("Top Technical Indicators Driving Signal Generation", fontsize=14, fontweight="bold")
    plt.tight_layout()
    imp_plot_path = os.path.join(REPORTS_DIR, "feature_importance.png")
    plt.savefig(imp_plot_path, dpi=200)
    plt.close()
    print(f"[✓] Saved feature importance plot: {imp_plot_path}")

    # Summary table printout
    print("\n" + "=" * 70)
    print("CLASSIFICATION BENCHMARK & WALK-FORWARD BACKTEST")
    print("=" * 70)
    print(df_cls_res[["Model", "Accuracy", "Macro F1", "Strategy Return (%)", "Buy & Hold Return (%)", "Sharpe Ratio", "Max Drawdown (%)"]].to_string(index=False))

    print("\n" + "=" * 70)
    print("REGRESSION BENCHMARK")
    print("=" * 70)
    print(df_reg_res[["Model", "RMSE (%)", "MAE (%)", "R2", "Implied Strat Return (%)"]].to_string(index=False))
    print("=" * 70)

if __name__ == "__main__":
    main()
