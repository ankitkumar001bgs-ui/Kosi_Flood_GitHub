"""Retrospective daily gauge-level regression. No live forecasts or safety classifications."""
import csv, io, math, statistics
from datetime import datetime, timedelta
from urllib.parse import urlparse
from live_inputs import IST, now_ist

HEADER=["observed_at_ist","station","water_level_m","source_url"]
LAGS=(0,1,2,3)
HORIZONS=(1,2,3)
ALPHAS=(1.0,10.0,100.0)
OFFICIAL=("cwc.gov.in","nwdp.nwic.gov.in","fmiscwrdbihar.gov.in","india-water.gov.in")
def mean(v):return statistics.fmean(v)
def parse_daily_csv(content):
    """CSV must contain observed (not predicted) levels on same gauge datum at 06:00 IST."""
    if len(content)>5_000_000:raise ValueError("CSV is limited to 5 MB")
    reader=csv.DictReader(io.StringIO(content.decode("utf-8-sig")))
    if not reader.fieldnames or not set(HEADER).issubset(reader.fieldnames):
        raise ValueError("Required CSV columns: "+", ".join(HEADER))
    values={}
    for line,r in enumerate(reader,2):
        try:
            stamp=datetime.fromisoformat(r["observed_at_ist"].strip())
            if stamp.tzinfo is None:stamp=stamp.replace(tzinfo=IST)
            stamp=stamp.astimezone(IST)
            if (stamp.hour,stamp.minute,stamp.second,stamp.microsecond)!=(6,0,0,0):raise ValueError("Expected 06:00 IST observation")
            if stamp>now_ist():raise ValueError("Future observation")
            if r["station"].strip().casefold()!="baltara":raise ValueError("Only Baltara gauge accepted")
            stage=float(r["water_level_m"])
            if not math.isfinite(stage) or not 0<stage<100:raise ValueError("Invalid stage in metres")
            url=urlparse(r["source_url"].strip())
            if url.scheme!="https" or not url.hostname or not any(url.hostname==h or url.hostname.endswith("."+h) for h in OFFICIAL):
                raise ValueError("Use an official HTTPS source URL")
            if stamp.date() in values and values[stamp.date()]!=stage:raise ValueError("Conflicting duplicate date")
            values[stamp.date()]=stage
        except (ValueError,TypeError,AttributeError) as e:raise ValueError(f"Row {line}: {e}") from e
    return values

def pairs(values,days):
    rows=[]
    for day in sorted(values):
        lagdates=[day-timedelta(days=k) for k in LAGS]
        target=day+timedelta(days=days)
        if any(d not in values for d in lagdates) or target not in values:continue
        # Entire lag/target interval stays in one season-year, avoiding cross-split leakage.
        if not all(d.year==day.year for d in lagdates+[target]):continue
        if day.month not in (6,7,8,9,10) or target.month not in (6,7,8,9,10):continue
        v=[values[d] for d in lagdates]
        rows.append({"date":day,"target_date":target,"x":[v[0],v[0]-v[1],v[1]-v[2],v[2]-v[3]],"current":v[0],"actual":values[target]})
    return rows

def solve(a,b):
    n=len(b);m=[list(r)+[v] for r,v in zip(a,b)]
    for i in range(n):
        k=max(range(i,n),key=lambda j:abs(m[j][i]))
        m[i],m[k]=m[k],m[i];p=m[i][i]
        if abs(p)<1e-12:raise ValueError("Singular fit")
        m[i]=[x/p for x in m[i]]
        for j in range(n):
            if j==i:continue
            q=m[j][i];m[j]=[x-q*y for x,y in zip(m[j],m[i])]
    return [r[-1] for r in m]
def fit(train,alpha):
    n=len(train);x=[r["x"] for r in train]
    mu=[mean(v) for v in zip(*x)];sd=[statistics.pstdev(v) or 1.0 for v in zip(*x)]
    transform=lambda a:[(v-m)/s for v,m,s in zip(a,mu,sd)]
    z=[transform(a) for a in x];y=[r["actual"]-r["current"] for r in train];ybar=mean(y)
    k=len(mu)
    a=[[sum(v[i]*v[j] for v in z)+(alpha if i==j else 0.0) for j in range(k)] for i in range(k)]
    b=[sum(v[i]*(t-ybar) for v,t in zip(z,y)) for i in range(k)]
    coef=solve(a,b)
    return lambda r:r["current"]+ybar+sum(w*v for w,v in zip(coef,transform(r["x"])))

def metrics(rows,predict):
    errors=[predict(r)-r["actual"] for r in rows]
    return {"n":len(rows),"mae_m":mean([abs(e) for e in errors]),"rmse_m":math.sqrt(mean([e*e for e in errors])),
            "bias_m":mean(errors),"within_15cm_pct":100*mean([abs(e)<=.15 for e in errors])}
def run_validation(values):
    years=sorted({d.year for d in values})
    if len(years)<4:raise ValueError("Need at least four years of daily observations: two training, one validation, one independent test.")
    train_years=years[:-2];val_year=years[-2];test_year=years[-1];results=[]
    for days in HORIZONS:
        allrows=pairs(values,days)
        tr=[r for r in allrows if r["date"].year in train_years]
        va=[r for r in allrows if r["date"].year==val_year]
        te=[r for r in allrows if r["date"].year==test_year]
        if len(tr)<180 or any(sum(r["date"].year==y for r in tr)<60 for y in train_years) or len(va)<60 or len(te)<60:
            raise ValueError(f"{24*days}h: insufficient complete consecutive observations. Train {len(tr)}/180, validation {len(va)}/60, test {len(te)}/60.")
        persistence=lambda r:r["current"]
        candidates=[("Persistence",None,persistence)]+[("Ridge",a,fit(tr,a)) for a in ALPHAS]
        scored=[(metrics(va,p)["mae_m"],name,a) for name,a,p in candidates]
        _,winner,alpha=min(scored,key=lambda x:x[0])
        # Evaluate untouched test year only after selection, then compare to persistence.
        selected=persistence if winner=="Persistence" else fit(tr+va,alpha)
        pm=metrics(te,selected);base=metrics(te,persistence)
        results.append({"horizon_h":days*24,"training_years":train_years,"validation_year":val_year,"test_year":test_year,
                        "train_n":len(tr),"validation_n":len(va),"test_n":len(te),"selected_model":winner,
                        "alpha":alpha,"validation_mae_m":min(x[0] for x in scored),"test":pm,"baseline":base,
                        "rows":[{"issue_date":r["date"].isoformat(),"target_date":r["target_date"].isoformat(),"observed_m":r["actual"],
                                 "research_estimate_m":selected(r),"persistence_m":r["current"]} for r in te]})
    return results
