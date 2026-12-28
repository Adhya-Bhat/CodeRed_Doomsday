# ESA Data Integration Guide

See full technical report: `outputs/report/esa_hybrid_evaluation.md`.

## Quick Commands
- **Synthetic only (default, unchanged):** `python run_pipeline.py`
- **ESA audit, calibration & domain-gap suite (packaged `Person4_ESA/`):** `python run_pipeline.py --data-mode esa`
- **Hybrid (runs synthetic pipeline + ESA suite):** `python run_pipeline.py --data-mode hybrid`
- **When raw Zenodo `kelvins_competition_data` (`doi:10.5281/zenodo.4463683`) is downloaded locally:**
  `python run_pipeline.py --data-mode esa --esa-data "path/to/kelvins_competition_data"`
  (`sda.esa_adapter.ingest_raw_kelvins_summary` auto-extracts `c_h_per`, `c_h_apo`, `c_j2k_inc`, `t_h_per`, `c_sigma_*`, `miss_distance`, `relative_speed`, and `c_cd_area_over_mass` percentiles.)

## Credit
ESA Collision Avoidance Challenge, `doi.org/10.5281/zenodo.4463683`, CC BY 4.0.
