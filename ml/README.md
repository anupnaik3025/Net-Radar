# NetRadar Machine Learning Module (Phase 10 Skeleton)

> **Status:** Phase 1 Skeleton — ML modeling begins in **Phase 10**, strictly after sufficient real, representative measurements are collected.

## Strict Guardrails
1. **No synthetic training or evaluation:** Models must never be trained on fabricated speed tests, fake GPS points, or invented operator scores.
2. **Honest baseline evaluation:** Start with interpretable `scikit-learn` baselines evaluated on a strict held-out split (spatial/temporal split to prevent leakage).
3. **Clear UI labelling:** Every model output must be labelled **AI prediction**, show generation timestamp (`generated_at`), display uncertainty/confidence, and reference measured evaluation metrics (`evaluation_reference`).
4. **Evidence gate:** If collected real-world sample volume is insufficient or heavily skewed, Phase 10 remains gated rather than publishing misleading predictions.

## Confirmed Libraries
See [ml/requirements.txt](./requirements.txt): `pandas`, `numpy`, `scikit-learn`, `matplotlib`.
