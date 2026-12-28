# Hybrid Data Architecture

CodeRed_Doomsday adopts **Strategy A (source-separated canonical architecture)** to preserve physical and statistical honesty:

1. **Untouched originals:** `Person4_ESA/` and synthetic baseline caches (`outputs/baseline_oracle_ids/`) are never overwritten.
2. **Canonical real layer (`outputs/esa_hybrid/processed_real/esa_predictions_canonical.csv`):** 2,167 real ESA held-out risk records with SHA-256 checksums and explicit `NA` markers where orbital/timestamp/truth fields are absent.
3. **Canonical synthetic layer (`outputs/esa_hybrid/processed_synthetic/synthetic_events_canonical.csv`):** 3,419 fused simulated test events across seeds `42–45`.
4. **Shared scalar risk-evolution table (`outputs/esa_hybrid/hybrid_dataset/canonical_risk_evolution_records.csv`):** Only semantically comparable scalar `log10(Pc)` fields are aligned; `source_domain` prevents accidental pooling during ML training or reporting.
5. **Blocked invalid merge:** `predictions.csv` is **never** concatenated into `sda/triage.py`'s 9-feature EKF training matrix.
6. **Transparent UI layer:** `outputs/demo/esa_summary.json` renders in the Benchmark tab under an explicit **Real-data check · ESA 2015–2019 (separate domain)** heading.
