# Map upgrade and Streamlit deployment

## Map
- Street map tiles: OpenStreetMap standard layer, requested only for the visible viewport with browser HTTP caching. Credit and report link are visible. Policy: https://operations.osmfoundation.org/policies/tiles/
- Offline backup: 733 district records from https://nwdp.nwic.gov.in/dataset/district-boundary, Survey of India source agency (portal metadata: Geological Survey of India; Other (Open)). Archive resource ID 8d9aa2e9-9806-4f26-a4ac-48ba21e9b96d. Simplified in EPSG:7755 at 1,000 m, reprojected to WGS84 with four decimal places. Administrative snapshot, not a current boundary survey.
- Street-level detail needs an internet connection and depends on the provider. Offline map contains district polygons, not all roads/buildings. Khagaria's village, river, historical flood, terrain and model layers retain their original coverage and research limitations.
- India, Regional and District buttons fit the corresponding extents. Online tiles use Web Mercator; selected research rasters are projected in latitude strips. Zoom levels 2–19. Attribution remains visible. The street layer can be turned off at any time.

## Streamlit Community Cloud
1. Open the existing GitHub repository with all the updated files pushed.
2. Sign in to https://share.streamlit.io/ with an account linked to GitHub and authorize access to the project.
3. Create app > Yup, I have an app. Choose repository and branch main (or the actual default branch).
4. Main file path: streamlit_app.py
5. Optional custom subdomain: kosi-flood-watch-khagaria (subject to availability).
6. Deploy and copy the real URL shown when the app starts. Future git pushes update the same app.

There is no API key or private credential in this project. The Streamlit entrypoint bundles the existing trusted website assets locally into an interactive iframe. The GitHub Pages site remains functional independently.

Optional local run from the project root, after installing Streamlit and its dependencies:
    py -m pip install -r requirements.txt
    py -m streamlit run streamlit_app.py

Use Python 3.12 or another version supported by Streamlit. GitHub Pages serves the static research dashboard. Streamlit provides a separate Python deployment of that same dashboard; it does not retrain the models, generate live flood predictions, or extend the flood research coverage beyond the source data.
