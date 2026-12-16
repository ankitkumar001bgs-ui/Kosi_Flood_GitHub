"""Read-only data adapters for the academic project. Never infer flood safety from a gauge."""
import io, re, json, math
from datetime import datetime, date, time, timedelta, timezone
from urllib.request import Request, urlopen
from urllib.parse import urlencode, urlparse
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
BULLETIN = "https://www.fmiscwrdbihar.gov.in/bulletin/Flood%20Bulletin.pdf"
OFFICIAL_FFS = "https://ffs.india-water.gov.in/#/"
FMIS = "https://www.fmiscwrdbihar.gov.in/KosiFews/Home"
WEATHER_DOC = "https://open-meteo.com/en/docs"
POINTS = [
    ("Khagaria",25.5,86.48),
    ("Chatara-region sample, Nepal",26.87,87.16),
    ("Upper Kosi sample",27.65,86.7),
    ("Western Kosi sample",27.6,85.9),
]
STATIONS = [("Baltara","Khagaria","Kosi"),("Basua","Supaul","Kosi"),
            ("Hayaghat","Darbhanga","Bagmati")]
TREND = {"R":"Rising","F":"Falling","S":"Steady","C":"Constant"}
def now_ist(): return datetime.now(IST)
def get_bytes(url, max_size):
    """Only hard-coded trusted provider URLs are called; bounded response and timeout."""
    req = Request(url, headers={"User-Agent":"KosiFloodWatchAcademic/1.0"})
    with urlopen(req, timeout=15) as response:
        origin = urlparse(response.geturl()).hostname
        if origin not in ("www.fmiscwrdbihar.gov.in","fmiscwrdbihar.gov.in","api.open-meteo.com"):
            raise ValueError("Unexpected source redirect")
        data = response.read(max_size+1)
        if len(data) > max_size: raise ValueError("Source file exceeds size limit")
        return data

def parse_bulletin(text, retrieved_at):
    """Accept only clearly identified dated observed rows. Fail closed on format changes."""
    clean = re.sub(r"\s+"," ",text).strip()
    if not re.search(r"DAILY FLOOD INFORMATION BULLETIN",clean,re.I) or not re.search(r"Water Level\s*\(m\)\s*Observed",clean,re.I):
        raise ValueError("Unexpected bulletin format or units")
    date_candidates = set(re.findall(r"\b\d{1,2}-[A-Za-z]{3}-\d{2,4}\b",clean[:700]))
    if len(date_candidates) != 1: raise ValueError("Publication date not uniquely identified")
    d = next(iter(date_candidates))
    stamp = datetime.strptime(d,"%d-%b-%Y" if len(d.split("-")[-1])==4 else "%d-%b-%y").date()
    if stamp > retrieved_at.astimezone(IST).date(): raise ValueError("Report date is in the future")
    # Only assign 06:00 observation time if explicitly stated for CWC in report.
    has_time = bool(re.search(r"CWC WL\s*(?:[-–—:=]\s*)?6[:.]00\s*AM",clean,re.I))
    when = datetime.combine(stamp,time(6),tzinfo=IST) if has_time else None
    rows=[]
    number=r"([0-9]{1,3}\.[0-9]{1,3})"
    for station,district,river in STATIONS:
        # Match one physical row and both station+district; high flood level column may have /year.
        pat=rf"^\s*(?:KOSI\s+|BAGMATI\s+)?{district}\s+{station}\s+{number}(?:\s*/\s*\d{{2,4}})?\s+{number}\s+{number}\s+([RFSC])\b"
        matches=[re.search(pat,line,re.I) for line in text.splitlines()]
        matches=[m for m in matches if m]
        if not matches: continue
        if len(matches)!=1: raise ValueError(f"Duplicate ambiguous rows for {station}")
        high,threshold,level=map(float,matches[0].groups()[:3])
        if not (0<=level<=100 and 0<threshold<=100 and threshold<=high<=150):
            raise ValueError(f"Invalid gauge values for {station}")
        rows.append({"station":station,"district":district,"river":river,"water_level_m":level,
                     "danger_level_m":threshold,"reported_trend":TREND[matches[0].group(4).upper()],
                     "observation_ist":when.isoformat() if when else None})
    if not any(x["station"]=="Baltara" for x in rows):
        raise ValueError("Baltara observation missing or bulletin format changed")
    return {"source":BULLETIN,"report_date":stamp.isoformat(),"retrieved_ist":retrieved_at.astimezone(IST).isoformat(),"rows":rows}

def fetch_bulletin():
    from pypdf import PdfReader
    data=get_bytes(BULLETIN,12_000_000)
    if not data.startswith(b"%PDF"):raise ValueError("Expected a PDF bulletin")
    pdf=PdfReader(io.BytesIO(data))
    text=pdf.pages[0].extract_text(extraction_mode="layout") or ""
    return parse_bulletin(text,now_ist())

def freshness(payload, current=None):
    """Read timestamp at render time, including cached or offline snapshots."""
    current=current or now_ist()
    if not payload:return "Unavailable"
    row=next((r for r in payload["rows"] if r["station"]=="Baltara"),None)
    if not row or not row["observation_ist"]:return "Observation time unverified"
    age=(current-datetime.fromisoformat(row["observation_ist"])).total_seconds()/3600
    if age<0:return "Invalid future timestamp"
    return "Recent published observation" if age<=24 else "STALE · historical observation"

def weather_url():
    q={"latitude":",".join(str(p[1]) for p in POINTS),"longitude":",".join(str(p[2]) for p in POINTS),
       "daily":"precipitation_sum","precipitation_unit":"mm","timezone":"Asia/Kolkata","forecast_days":3}
    return "https://api.open-meteo.com/v1/forecast?"+urlencode(q)

def parse_weather(raw,retrieved_at):
    if not isinstance(raw,list) or len(raw)!=len(POINTS):raise ValueError("Missing weather locations")
    expected=[(retrieved_at.astimezone(IST).date()+timedelta(days=i)).isoformat() for i in range(3)]
    rows=[]
    for (name,lat,lon),item in zip(POINTS,raw):
        if item.get("daily_units",{}).get("precipitation_sum")!="mm":raise ValueError("Unexpected rainfall unit")
        if item.get("timezone")!="Asia/Kolkata":raise ValueError("Unexpected time zone")
        if abs(float(item["latitude"])-lat)>.5 or abs(float(item["longitude"])-lon)>.5:
            raise ValueError("Weather point response does not match request")
        d=item["daily"];values=d["precipitation_sum"]
        if d["time"]!=expected or len(values)!=3:raise ValueError("Stale or incomplete forecast dates")
        for day,v in zip(expected,values):
            if v is not None and (not isinstance(v,(int,float)) or not math.isfinite(v) or v<0):
                raise ValueError("Invalid rainfall estimate")
            rows.append({"site":name,"date":day,"rainfall_mm":v})
    return {"source":"Open-Meteo","retrieved_ist":retrieved_at.astimezone(IST).isoformat(),"rows":rows}

def fetch_weather():
    return parse_weather(json.loads(get_bytes(weather_url(),2_000_000)),now_ist())
