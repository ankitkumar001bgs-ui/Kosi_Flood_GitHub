# Live source integration and daily stage model development

This noncommercial academic tool reads the latest available Bihar WRD PDF publication on demand and fetches three days of point rainfall forecast from Open-Meteo. The PDF's dated observation is not live telemetry. A report older than 24 hours is explicitly stale; failed fetches retain only a labelled previous/archive value. No safety rating is assigned. API requests are cached for 15 minutes.

The 31 October 2026 bulletin was successfully downloaded and parsed on 16 December 2026. The extracted Baltara, Basua and Hayaghat rows retain the publication date and reported observation time. This snapshot is bundled only for traceable offline demonstration. The four-point three-day rainfall endpoint was also successfully fetched and validated on 16 December. Forecast values are fetched on demand, not stored as if they remain current.

The available CWC archive has ten separated observations/annual peaks. It is insufficient for continuous stage regression. The importer requires official actual daily 06:00 IST Baltara stage observations in metres on a consistent datum. Four or more seasonal years are required (first two or more training, penultimate validation, last independent test), 180/60/60 exact complete cases per horizon. Only June–October dates are modelled. No filling gaps or joining on future values. The persistence baseline and ridge models (alpha 1, 10, 100) compete using validation MAE; the selected model is refit on earlier years and evaluated on the last year. Model is a historical regression experiment, not a live forecast. Upload source URLs are declared by uploader and not independently verified. Forecast weather, upstream gauge, discharge, embankment and hydraulic factors need separate consistent training data and validation before use in operational forecasting. The uploaded data stays in the app session; do not upload private records.

Sources:
- https://www.fmiscwrdbihar.gov.in/bulletin/Flood%20Bulletin.pdf (latest available WRD daily bulletin)
- https://www.fmiscwrdbihar.gov.in/KosiFews/Home
- https://ffs.india-water.gov.in/#/
- https://open-meteo.com/en/docs (noncommercial academic use)
- CWC sources in data/baltara_verified_stage.csv

Deployment: copy this update into the existing GitHub project, push, wait for the same Streamlit app to update dependencies. The new native Research dashboard / Live inputs tabs share the original URL. No API key or separate app is necessary. Streamlit is required for the live input panel; the original GitHub Pages static dashboard still works.
