# Real-data check: ESA conjunction messages, 2015-2019

Test set: 2167 real events, 150 ended high risk. Predictions use only messages 2+ days before closest approach.

| System | Alerts | High-risk caught | Missed | False alerts | Precision | F2 |
|---|---:|---:|---:|---:|---:|---:|
| Latest risk >= 1e-6 (standard rule) | 178 | 115/150 | 35 | 63 | 65% | 0.739 |
| Latest risk, tuned cut-off | 184 | 118/150 | 32 | 66 | 64% | 0.753 |
| Model, own cut-off | 117 | 87/150 | 63 | 30 | 74% | 0.607 |
| Model, same alert count as the rule | 178 | 114/150 | 36 | 64 | 64% | 0.733 |

F2 gain of the model over the standard rule at the same alert count: 95% range -0.051 to +0.040 (a range that includes 0 means no proven gain).
Ranking quality (average precision): model 0.685, latest risk alone 0.665.
Average predicted probability 1.9% against an actual rate of 6.9%.

Data: ESA Collision Avoidance Challenge, doi.org/10.5281/zenodo.4463683, CC BY 4.0.
