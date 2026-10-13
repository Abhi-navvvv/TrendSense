# TrendSense Quantitative ML Model Evaluation Report

- **Dataset**: BTC/USDT 1-Hour Candles (1976 Train, 494 Test)
- **Test Period**: 2026-09-18 15:00:00+00:00 to 2026-10-09 04:00:00+00:00
- **Benchmark Asset**: BTC Buy-and-Hold Return: **2.31%**

### 1. Classification Models Performance & Backtest

| Model                    | Type           |   Accuracy |   Macro F1 |   Precision |   Recall |   Strategy Return (%) |   Buy & Hold Return (%) |   Sharpe Ratio |   Max Drawdown (%) |   Win Rate (%) |
|:-------------------------|:---------------|-----------:|-----------:|------------:|---------:|----------------------:|------------------------:|---------------:|-------------------:|---------------:|
| Logistic Regression      | Classification |   0.611336 |   0.313377 |    0.404725 | 0.355925 |              -1.44063 |                 2.31213 |      -0.907384 |           -6.98254 |        50.8065 |
| Random Forest            | Classification |   0.611336 |   0.291047 |    0.516667 | 0.34658  |               3.85772 |                 2.31213 |       2.72225  |           -5.16359 |        51.0791 |
| XGBoost                  | Classification |   0.595142 |   0.32891  |    0.408989 | 0.358916 |               4.97954 |                 2.31213 |       3.2729   |           -4.1132  |        53.2578 |
| 2-Layer MLP (Verifiable) | Classification |   0.58502  |   0.299309 |    0.336072 | 0.339507 |              -2.74018 |                 2.31213 |      -1.71668  |           -5.20648 |        49.5957 |

### 2. Regression Models Performance

| Model                   | Type       |   RMSE (%) |   MAE (%) |         R2 |   Implied Strat Return (%) |   Sharpe Ratio |   Max Drawdown (%) |
|:------------------------|:-----------|-----------:|----------:|-----------:|---------------------------:|---------------:|-------------------:|
| Ridge Regression        | Regression |   0.365534 |  0.243685 | -0.0316364 |                  -1.44315  |      -0.691301 |           -7.36344 |
| Random Forest Regressor | Regression |   0.368635 |  0.241856 | -0.0492101 |                   1.65751  |       1.03471  |           -7.36344 |
| XGBoost Regressor       | Regression |   0.377599 |  0.24785  | -0.10086   |                  -0.803115 |      -0.336563 |           -6.98254 |

### 3. Key Observations
- **Zero-Knowledge Feasibility**: Both Logistic Regression and the 2-Layer MLP provide lightweight, linear/piecewise-linear inference executable directly inside the SP1 zkVM guest with low cycle overhead.
- **Risk Management**: Strategies that hedge to USDC during anticipated downturns reduce max drawdown relative to naked Buy-and-Hold.
