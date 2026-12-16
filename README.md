# Kosi Flood Watch — Khagaria

A single-page academic research dashboard. Includes the historical model evaluation, original fitted model inference for hypothetical sensitivity experiments, 303 village boundary records, eight monitoring locations, data charts and CSV downloads. It is **not a real-time or official warning system**.

## Project structure

- `index.html`: page headings, menus, forms and layout.
- `css/style.css`: styling.
- `js/prediction.js`: historical evaluation.
- `js/gis.js`: interactive map and zoom.
- `js/model-laboratory.js`: offline model inference and sensitivity experiment.
- `js/data-analysis.js`: chart tabs and dataset browser.
- `data/research-data.js`: archived dataset, fitted model parameters, and map geometry.
- `assets/`: charts and static fallback map.
- `docs/`: data provenance and research methodology.

## Publish using VS Code and GitHub Pages

1. Extract the ZIP and open this project folder in VS Code (the folder containing `index.html`).
2. Install Git if needed. In VS Code Terminal, run `git --version`.
3. Sign into your own GitHub account. Open the VS Code command palette (Ctrl+Shift+P on Windows), run **Publish to GitHub**, and choose repository name `kosi-flood-watch`.
4. For free GitHub Pages hosting, choose a **public** repository only if you agree your source code and included research data will be public. Review data-provider reuse terms before publication. Do not include passwords, API keys or personal data.
5. On GitHub, open your repository > Settings > Pages. Set Source to **Deploy from a branch**, select the branch shown in the repo (normally `main`) and **/(root)**, then Save. Use the website URL shown after deployment.
6. To update the website, edit the files in VS Code, commit changes, then use Sync Changes / Push.

A normal browser can also open `index.html` directly for local testing; Live Server is optional. GitHub Pages serves static files; it does not run Python. The existing trained models run in JavaScript on the browser, rather than a backend.

Official documentation:
- https://code.visualstudio.com/docs/sourcecontrol/repos-remotes
- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## Data attribution and limitations

NASA POWER estimates, National Water Data Portal records and administrative geometry, CWC reports and river network, and NRSC historical hazard area statistics. Original source information is preserved in `docs/` and in the page. Derived research data is not an independent village-level ground truth. Check original provider reuse terms before publishing. No live measurements are requested, and hypothetical scenarios are not validated forecasts or flood safety advice.
