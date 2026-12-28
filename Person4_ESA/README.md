# ESA real-data check: your steps

Goal: show how our approach does on 2,167 real conjunction events, not only on our own simulation.

1. Download "Collision Avoidance Challenge - Dataset.zip" (221 MB) from https://zenodo.org/records/4463683 and unzip it.
   You need only the `kelvins_competition_data` folder. Ignore `raw_data`.
2. `pip install pandas numpy scikit-learn xgboost shap matplotlib`
3. `python esa_model.py --data "path/to/kelvins_competition_data"` (under a minute)
4. Compare `esa_results/results.md` with `expected_results/results.md`. Small differences are normal.
5. Send the team: `results.md`, `comparison.png`, `shap.png` and one slide.

Do NOT keep changing settings until the test numbers look better. That is tuning on the test set, and a judge can call it out.
If you try an idea, judge it on `train_cv` in `results.json` and look at the test result once.

Columns: `risk` = log10 of collision probability, `time_to_tca` = days to closest approach,
`t_` = our satellite (target), `c_` = the debris (chaser), `event_id` = one encounter with many messages.

Credit on the slide: ESA Collision Avoidance Challenge, doi.org/10.5281/zenodo.4463683, CC BY 4.0.
