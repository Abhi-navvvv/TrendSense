# TrendSense Quantitative ML Model Evaluation Report

- **Dataset**: BTC/USDT 1-Hour Candles (1976 Train, 494 Test)
- **Test Period**: 2026-09-18 13:00:00+00:00 to 2026-10-09 02:00:00+00:00
- **Benchmark Asset**: BTC Buy-and-Hold Return: **2.66%**

### 1. Classification Models Performance & Backtest

| Model                    | Type           |   Accuracy |   Macro F1 |   Precision |   Recall |   Strategy Return (%) |   Buy & Hold Return (%) |   Sharpe Ratio |   Max Drawdown (%) |   Win Rate (%) |
|:-------------------------|:---------------|-----------:|-----------:|------------:|---------:|----------------------:|------------------------:|---------------:|-------------------:|---------------:|
| Logistic Regression      | Classification |   0.617409 |   0.32689  |    0.439755 | 0.363308 |             -0.430293 |                 2.66117 |      -0.194129 |           -6.81342 |        50.8403 |
| Random Forest            | Classification |   0.62753  |   0.335281 |    0.729694 | 0.371092 |              3.38336  |                 2.66117 |       2.04365  |           -6.81342 |        51.8349 |
| XGBoost                  | Classification |   0.61336  |   0.338474 |    0.481552 | 0.368242 |              1.47633  |                 2.66117 |       1.0006   |           -7.76628 |        50.5495 |
| 2-Layer MLP (Verifiable) | Classification |   0.603239 |   0.310741 |    0.388092 | 0.350807 |              0.578666 |                 2.66117 |       0.516705 |           -5.45798 |        51.1111 |

### 2. Regression Models Performance

| Model                   | Type       |   RMSE (%) |   MAE (%) |         R2 |   Implied Strat Return (%) |   Sharpe Ratio |   Max Drawdown (%) |
|:------------------------|:-----------|-----------:|----------:|-----------:|---------------------------:|---------------:|-------------------:|
| Ridge Regression        | Regression |   0.367503 |  0.244635 | -0.0286745 |                  -1.90628  |      -0.969154 |           -7.36344 |
| Random Forest Regressor | Regression |   0.374687 |  0.244461 | -0.0692804 |                   2.61039  |       1.51788  |           -7.36344 |
| XGBoost Regressor       | Regression |   0.377703 |  0.246176 | -0.0865687 |                   0.294448 |       0.323044 |           -7.36344 |

### 3. Key Observations
- **Zero-Knowledge Feasibility**: Both Logistic Regression and the 2-Layer MLP provide lightweight, linear/piecewise-linear inference executable directly inside the SP1 zkVM guest with low cycle overhead.
- **Risk Management**: Strategies that hedge to USDC during anticipated downturns reduce max drawdown relative to naked Buy-and-Hold.
