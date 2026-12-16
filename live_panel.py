"""Streamlit UI for source observations, weather inputs, and historical-only stage testing."""
from pathlib import Path
import csv,json,io,hashlib
from datetime import datetime
from live_inputs import (BULLETIN,OFFICIAL_FFS,FMIS,WEATHER_DOC,fetch_bulletin,fetch_weather,freshness,now_ist)
from stage_training import HEADER,parse_daily_csv,run_validation

ROOT=Path(__file__).resolve().parent
def show():
    import streamlit as st
    import pandas as pd
    st.title("Live inputs & water-level research")
    st.caption("Baltara gauge · Khagaria · 24 / 48 / 72-hour regression development")
    st.warning("Academic research, not an operational flood warning. A gauge observation does not determine village inundation or safety. Official forecasts: CWC and Bihar WRD.")
    c1,c2=st.columns(2)
    c1.link_button("Official CWC flood forecast",OFFICIAL_FFS)
    c2.link_button("Bihar Kosi flood forecast",FMIS)
    @st.cache_data(ttl=900,show_spinner=False)
    def cached_bulletin():
        return fetch_bulletin()
    @st.cache_data(ttl=900,show_spinner=False)
    def cached_weather():
        return fetch_weather()
    snapshot=json.loads((ROOT/"data/bulletin_snapshot.json").read_text())
    st.subheader("Gauge monitoring")
    st.caption("Source: Bihar WRD daily bulletin. Refresh checks the published PDF, not a continuous telemetry stream. Requests cached for 15 minutes.")
    if st.button("Refresh official gauge observations",type="primary"):
        try:
            with st.spinner("Reading published WRD bulletin…"):
                st.session_state["recent_gauge"]=cached_bulletin()
                st.session_state["gauge_error"]=None
        except Exception:
            st.session_state["gauge_error"]="Source unavailable or bulletin format changed. No new observation was accepted."
    if st.session_state.get("gauge_error"):st.error(st.session_state["gauge_error"])
    gauge=st.session_state.get("recent_gauge",snapshot)
    status=freshness(gauge)
    st.info(status+" | Bulletin date: "+gauge["report_date"]+" | Source retrieved: "+gauge["retrieved_ist"][:16].replace("T"," ")+" IST")
    if "recent_gauge" not in st.session_state:st.caption("Bundled archived snapshot; refresh to request the current publication.")
    if status!="Recent published observation":
        st.warning("This reading cannot describe present conditions. Current stage and live river forecast are unavailable.")
    st.dataframe(pd.DataFrame(gauge["rows"])[["station","district","water_level_m","danger_level_m","reported_trend","observation_ist"]],hide_index=True,use_container_width=True)
    st.link_button("Open original WRD bulletin",BULLETIN)
    st.caption("The bulletin URL is reused by WRD; its current content can change.")
    out=io.StringIO();w=csv.writer(out);w.writerow(["observed_at_ist","station","water_level_m","source_url","report_date","retrieved_ist"])
    for r in gauge["rows"]:w.writerow([r["observation_ist"],r["station"],r["water_level_m"],gauge["source"],gauge["report_date"],gauge["retrieved_ist"]])
    st.download_button("Download displayed gauge observations",out.getvalue(),"gauge_observations.csv","text/csv")
    st.subheader("Rainfall forecast inputs")
    st.caption("Open-Meteo · four fixed research sample points · daily precipitation estimates in mm, with dates in IST. Not basin-average observed rainfall or an official flood forecast.")
    if st.button("Refresh 3-day rainfall forecast"):
        try:
            with st.spinner("Requesting weather model forecasts…"):
                st.session_state["weather_input"]=cached_weather()
                st.session_state["weather_error"]=None
        except Exception:
            st.session_state["weather_error"]="Rainfall source unavailable or the response failed validation."
    if st.session_state.get("weather_error"):st.error(st.session_state["weather_error"])
    weather=st.session_state.get("weather_input")
    if weather and weather["rows"][0]["date"]!=now_ist().date().isoformat():
        st.warning("Stored rainfall forecast dates are outdated. Refresh required.")
        weather=None
    if weather:
        rain=pd.DataFrame(weather["rows"])
        st.caption("Retrieved "+weather["retrieved_ist"][:16].replace("T"," ")+" IST · today is a full calendar-day total, not a remaining-hours estimate.")
        st.dataframe(rain.pivot(index="date",columns="site",values="rainfall_mm"),use_container_width=True)
        st.bar_chart(rain,x="date",y="rainfall_mm",color="site",stack=False)
        st.download_button("Download rainfall inputs",rain.to_csv(index=False),"rainfall_forecast_inputs.csv","text/csv")
    else:st.info("Click refresh to obtain weather estimates. Missing values are never substituted with zero.")
    st.link_button("Weather source documentation",WEATHER_DOC)
    st.divider()
    st.subheader("Water-level prediction research")
    historic=pd.read_csv(ROOT/"data/baltara_verified_stage.csv")
    st.write("Existing archive: **"+str(len(historic))+" verified observations/annual peaks**. The archive has gaps, and annual peaks are not daily readings. No valid continuous series for training a metre-level forecast exists in this project yet.")
    cards=st.columns(3)
    for h,col in zip([24,48,72],cards):col.metric(f"{h}h water level","Not trained")
    st.dataframe(historic[["date","station","water_level_m","measurement_type","source_url"]],hide_index=True,use_container_width=True)
    st.download_button("Download existing verified archive",(ROOT/"data/baltara_verified_stage.csv").read_bytes(),"baltara_verified_stage.csv","text/csv")
    with st.expander("Import official daily stage data and test regression"):
        st.markdown("Use actual daily Baltara observations at 06:00 IST in metres on the same gauge datum. Minimum four monsoon years; train on earlier years, validate on penultimate year and test on final year. No interpolation or model fitting on test observations.")
        st.download_button("Download blank CSV template",",".join(HEADER)+"\n","baltara_daily_template.csv","text/csv")
        file=st.file_uploader("Upload official Baltara daily observations (CSV)",type="csv")
        file_signature=hashlib.sha256(file.getvalue()).hexdigest() if file else None
        if st.session_state.get("stage_result_signature")!=file_signature:
            st.session_state.pop("stage_result",None)
        confirm=st.checkbox("I checked these are observed readings, identical gauge datum, units and time; not forecast values or annual peaks.")
        if st.button("Run retrospective model test",disabled=not(file and confirm)):
            try:
                values=parse_daily_csv(file.getvalue())
                result=run_validation(values)
                st.session_state["stage_result"]=result
                st.session_state["stage_result_file"]=file.name
                st.session_state["stage_result_signature"]=file_signature
            except ValueError as e:
                st.session_state.pop("stage_result",None)
                st.error(str(e))
        results=st.session_state.get("stage_result")
        if results:
            st.caption("Historical results from uploaded file: "+st.session_state["stage_result_file"]+". Supplied sources are declared by uploader, not independently verified by this tool.")
            table=[]
            for r in results:
                table.append({"Hours":r["horizon_h"],"Validation-selected":r["selected_model"],"Train":r["train_n"],"Validation":r["validation_n"],"Test":r["test_n"],"Test MAE (m)":round(r["test"]["mae_m"],3),"Persistence MAE (m)":round(r["baseline"]["mae_m"],3),"Test RMSE (m)":round(r["test"]["rmse_m"],3)})
            st.dataframe(pd.DataFrame(table),hide_index=True,use_container_width=True)
            h=st.selectbox("Historical test horizon",[24,48,72])
            r=next(x for x in results if x["horizon_h"]==h)
            st.write(f"Training years: {r['training_years']} · validation: {r['validation_year']} · test: {r['test_year']}")
            if r["test"]["mae_m"]>=r["baseline"]["mae_m"]:st.warning("Selected model did not improve on persistence in the independent test.")
            else:st.info("Selected model improved historical MAE, but this does not establish operational forecast reliability.")
            df=pd.DataFrame(r["rows"]);st.line_chart(df,x="target_date",y=["observed_m","research_estimate_m","persistence_m"])
            st.download_button("Download historical test results",df.to_csv(index=False),f"stage_test_{h}h.csv","text/csv")
    st.caption("The existing archive-based danger-day classifier, GIS and historical village research are unchanged. Live weather inputs are not substituted directly into the old model: predictor distributions, source coverage, data availability and fresh gauge inputs must be validated first.")
