# Phase 6 — Khagaria GIS study map

This offline academic GIS map covers administrative geometry, river lines and monitoring locations. It is not a live flood forecast, a flood depth map or a village risk classification.

## Files and provenance
- District and 303 village **feature records**: Survey of India boundaries distributed by the NWDP. The village records include 301 with a named block and two with unspecified block; counts are records, not an independently verified census of settlements.
- Regional network: 219 clipped CWC river-line features (one named "Kosi River"). Other river lines retain original official names. The map does not represent present water width or inundation.
- Eight monitoring locations: four from CWC HO Metadata Book 2025 (Baltara, Basua, Hayaghat, Birpur), four from NWDP daily discharge (Dhamaraghat, Dumri, Ghoghepur, Kursela). The Birpur CWC gauge has not been verified identical to the NWDP Birpur Barrage discharge site. Close Baltara/Dumri locations are kept separate.
- Historical hazard statistics: NRSC Flood Hazard Atlas of Bihar, Khagaria printed page 77 / PDF page 109, 1998–2019. The 107,177 ha sum refers to the total mapped historical hazard area, not the whole district and not a Kosi-only flood estimate. No spatial hazard polygons were extracted or assigned. Links in the map allow viewing the official original map.
- Geography source download URLs and hashes are recorded in boundary_sources.json. Administrative geometry was filtered to Khagaria and simplified at 15 m in original projected EPSG:7755 before transformation to EPSG:4326. River geometry was clipped to the region and simplified at 25 m before transformation to WGS84. These are display/research geometries, not cadastral or navigation-grade data.

## Run
Extract the ZIP contents directly inside the inner Kosi_Flood_Phase1 project folder. Run `py gis_mapping.py` from PowerShell. This creates outputs/gis/Khagaria_GIS_Map.html and attempts to open it in the default browser. No external library or internet is needed for the map itself; official external source links need internet. To view the separate already-generated HTML, simply download and open it.

For GIS analysis, import the GeoJSON layers into QGIS as WGS84 EPSG:4326. Use the original source dataset and suitable metric projected CRS for precise spatial analysis. Do not infer flood risk from distance to rivers alone.

## Next steps
Acquire georeferenced dated inundation rasters and validated village intersection statistics. Use elevation, embankments and observed water extent rather than transferring a Baltara station score to every village. Any real operational alert requires authoritative monitoring and independent validation.
