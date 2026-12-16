# Retrospective village model validation

This academic experiment uses 301 of 303 village boundary records (two unspecified-block records excluded). Target is the fraction of usable non-permanent 250 m MODIS cells classified as detected water in each of three selected GFD event windows (2008, 2011, 2014). It is neither individual village inundated area nor a future flood warning.

- Validation: seven leave-one-block-out folds, training on 2008 and testing the excluded block in 2011. Choose model with minimum pooled village-weighted MAE.
- Test: fit each fold using the 2008/2011 per-village mean from the six other blocks and assess the excluded block in 2014. No village overlap. Temporal-only diagnostic fits all villages, hence is not a geographical holdout.
- Models: median baseline; ridge (alpha 5); KNN (k 15); randomized regression-tree ensemble (64 bootstrap trees; depth 5; minimum 10 samples per leaf; seed 42). Standardization is fitted on training folds. Model choice is frozen before 2014 evaluation.
- Findings: KNN validation MAE 23.38 pp. Strict 2014 KNN MAE 17.86 pp, versus median baseline 17.43 pp. Therefore no demonstrated improvement over the naive baseline. KNN strict test R² = -0.528. Do not use these estimates to assign hazard or safety labels.
- Limitations: few selected events, no forecast weather or hydraulic inputs, static DSM (2021 release) and contemporary boundaries applied retrospectively; possible landscape change, spatial dependence between neighboring blocks, cloud/observation and coarse boundary sampling uncertainty. Supplemental >=20-cell subset is descriptive, not another independent test.

## Reproduce

From the GitHub project root, after installing the earlier terrain and susceptibility updates, run with Python's standard library:

    py docs/train_village.py

This reads the two existing data payload scripts and writes JSON and CSV in village_model_results/. It does not change the published dashboard data. On non-Windows systems use python3 instead of py.

## Sources

Global Flood Database v1, Tellman et al. (2021), https://doi.org/10.1038/s41586-021-03695-w (CC BY-NC 4.0, noncommercial research use); https://developers.google.com/earth-engine/datasets/catalog/GLOBAL_FLOOD_DB_MODIS_EVENTS_V1. Copernicus DEM GLO-30 2021 release, https://doi.org/10.5270/ESA-c5d3d65. Existing river and boundary sources retain their original attribution in the dashboard.
