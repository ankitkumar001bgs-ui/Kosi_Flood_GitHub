"""Historical terrain-only regression, pure standard-library Python.
Target: observed non-permanent MODIS water fraction for selected event windows.
Not a live flood, hazard, or safety model. No future-event inputs are fitted.
"""
import argparse,csv,json,math,random,statistics
from pathlib import Path
from collections import defaultdict
FEATURES=['median_elevation_m','p10_elevation_m','p90_elevation_m','median_slope_deg','p90_slope_deg','min_kosi_distance_km','interior_point_kosi_distance_km']
MODELS=['median_baseline','ridge','knn','randomized_forest']
LABELS={'median_baseline':'Median baseline','ridge':'Ridge regression','knn':'K-nearest neighbours','randomized_forest':'Randomized tree ensemble'}
def mean(x):return statistics.fmean(x)
def clip(x):return max(0.0,min(1.0,x))
def load_payload(path):
 raw=path.read_text(encoding='utf-8')
 if path.suffix=='.js':
  return json.loads(json.loads(raw.split(' = ',1)[1].strip().rstrip(';')))
 return json.loads(raw)
def input_data(screening_path,terrain_path):
 s=load_payload(screening_path);t=load_payload(terrain_path)
 events=sorted(s['flood_events'],key=lambda x:x['start'])
 assert [e['start'][:4] for e in events]==['2008','2011','2014']
 records=[]
 for v in s['villages']:
  i=v['id'];el=t['villages'][i]
  assert el['id']==i and v['village']==el['village']
  if v['block']=='Unspecified':continue
  f={**v,'p10_elevation_m':el['p10'],'p90_elevation_m':el['p90']}
  raw=[float(f[k]) for k in FEATURES]
  assert all(math.isfinite(x) for x in raw)
  obs=[]
  for e in events:
   r=e['villages'][i];assert r['id']==i
   n=r['nonpermanent_pixels'];a=r['detected_pixels'];assert 0<=a<=n and n>0
   obs.append({'year':e['start'][:4],'start':e['start'],'end':e['end'],'detected':a,'usable':n,'fraction':a/n})
  records.append({'id':i,'village':v['village'],'block':v['block'],'features':raw,'events':obs})
 blocks=sorted({r['block'] for r in records});assert len(records)==301 and len(blocks)==7
 return records,blocks,events

def normalize(x):
 mu=[mean(col) for col in zip(*x)]
 sigma=[statistics.pstdev(col) or 1.0 for col in zip(*x)]
 def f(row):return [(v-m)/sd for v,m,sd in zip(row,mu,sigma)]
 return [f(row) for row in x],f
def solve(a,b):
 # Gauss-Jordan elimination with pivoting, ridge ensures nonzero pivots.
 n=len(b);m=[list(row)+[val] for row,val in zip(a,b)]
 for i in range(n):
  k=max(range(i,n),key=lambda j:abs(m[j][i]))
  assert abs(m[k][i])>1e-12
  m[i],m[k]=m[k],m[i]; p=m[i][i];m[i]=[v/p for v in m[i]]
  for j in range(n):
   if j!=i:
    q=m[j][i];m[j]=[v-q*u for v,u in zip(m[j],m[i])]
 return [row[-1] for row in m]

def fit_ridge(x,y):
 m=len(x[0]);center=mean(y);yc=[v-center for v in y]
 # Fixed alpha = 5.0, no test-set tuning.
 a=[[sum(row[i]*row[j] for row in x)+(5.0 if i==j else 0.0) for j in range(m)] for i in range(m)]
 b=[sum(row[i]*v for row,v in zip(x,yc)) for i in range(m)]
 coef=solve(a,b)
 return lambda z:clip(center+sum(w*v for w,v in zip(coef,z)))

def fit_knn(x,y,k=15):
 def pred(z):
  nearest=sorted(range(len(x)),key=lambda i:sum((a-b)**2 for a,b in zip(x[i],z)))[:min(k,len(x))]
  return mean([y[i] for i in nearest])
 return pred
def fit_tree(x,y,ids,depth,rng):
 vals=[y[i] for i in ids]; avg=mean(vals)
 if len(ids)<20 or depth>=5:return {'value':avg}
 base=sum((v-avg)**2 for v in vals);best=None
 for j in rng.sample(range(len(x[0])),max(1,int(math.sqrt(len(x[0]))))):
  order=sorted(ids,key=lambda i:x[i][j]);total=sum(y[i] for i in order);sq=sum(y[i]**2 for i in order);sy=ss=0.0;n=len(order)
  for k in range(1,n):
   v=y[order[k-1]];sy+=v;ss+=v*v
   if k<10 or n-k<10 or x[order[k-1]][j]==x[order[k]][j]:continue
   score=(ss-sy**2/k)+(sq-ss-(total-sy)**2/(n-k))
   if score<base-1e-12:
    base=score;best=(j,(x[order[k-1]][j]+x[order[k]][j])/2)
 if not best:return {'value':avg}
 j,cut=best
 return {'j':j,'cut':cut,'left':fit_tree(x,y,[i for i in ids if x[i][j]<=cut],depth+1,rng),'right':fit_tree(x,y,[i for i in ids if x[i][j]>cut],depth+1,rng)}
def fit_forest(x,y):
 rng=random.Random(42);n=len(y)
 trees=[fit_tree(x,y,[rng.randrange(n) for _ in range(n)],0,rng) for _ in range(64)]
 def tr(t,z):
  while 'value' not in t:t=t['left'] if z[t['j']]<=t['cut'] else t['right']
  return t['value']
 return lambda z:clip(mean([tr(t,z) for t in trees]))
def fit_all(train,years):
 assert years and max(years)<'2014'
 x=[r['features'] for r in train]
 # Equal weight per village and event (aggregate to one historical mean per village).
 y=[mean([o['fraction'] for o in r['events'] if o['year'] in years]) for r in train]
 xx,transform=normalize(x)
 med=statistics.median(y)
 f={'median_baseline':lambda z:med,'ridge':fit_ridge(xx,y),'knn':fit_knn(xx,y),'randomized_forest':fit_forest(xx,y)}
 return {k:(lambda row,model=v:clip(model(transform(row)))) for k,v in f.items()}

def metric(rows,model):
 n=len(rows);a=[r['actual'] for r in rows];p=[r['predictions'][model] for r in rows];err=[b-a for a,b in zip(a,p)]
 return {'n':n,'mae':mean([abs(e) for e in err]),'rmse':math.sqrt(mean([e*e for e in err])),'bias':mean(err),'r2':1-sum(e*e for e in err)/sum((v-mean(a))**2 for v in a) if len(set(a))>1 else None}

def run_split(records,blocks,train_years,target_year,holdout):
 output=[];audits=[]
 groups=blocks if holdout else ['ALL']
 for group in groups:
  train=[r for r in records if not holdout or r['block']!=group]
  test=[r for r in records if not holdout or r['block']==group]
  assert all(y<target_year for y in train_years)
  if holdout:assert not (set(r['id'] for r in train)&set(r['id'] for r in test))
  fitted=fit_all(train,train_years)
  for r in test:
   o=next(o for o in r['events'] if o['year']==target_year)
   output.append({'village':r['village'],'block':r['block'],'id':r['id'],'usable':o['usable'],'detected':o['detected'],'actual':o['fraction'],'predictions':{k:f(r['features']) for k,f in fitted.items()}})
  audits.append({'held_out_block':group,'train_years':train_years,'target_year':target_year,'train_villages':len(train),'test_villages':len(test),'village_overlap':len(set(r['id'] for r in train)&set(r['id'] for r in test))})
 assert len(output)==301 and len(set(r['id'] for r in output))==301
 return sorted(output,key=lambda r:r['id']),audits

def main():
 p=argparse.ArgumentParser()
 p.add_argument('--screening',type=Path,default=Path(__file__).resolve().parents[1]/'data/screening-data.js')
 p.add_argument('--terrain',type=Path,default=Path(__file__).resolve().parents[1]/'data/terrain-data.js')
 p.add_argument('--out',type=Path,default=Path(__file__).resolve().parents[1]/'village_model_results')
 a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 records,blocks,events=input_data(a.screening,a.terrain)
 validation,va_audit=run_split(records,blocks,['2008'],'2011',True)
 val={m:metric(validation,m) for m in MODELS}
 winner=min(MODELS,key=lambda m:val[m]['mae'])
 # Only after the winner is fixed are 2014 event labels evaluated.
 strict,strict_audit=run_split(records,blocks,['2008','2011'],'2014',True)
 temporal,temp_audit=run_split(records,blocks,['2008','2011'],'2014',False)
 def result(rows,audit):
  return {'metrics':{m:metric(rows,m) for m in MODELS},'blocks':{b:{m:metric([r for r in rows if r['block']==b],m) for m in MODELS} for b in blocks},'rows':rows,'audit':audit,'min20':{m:metric([r for r in rows if r['usable']>=20],m) for m in MODELS}}
 result_obj={'features':FEATURES,'models':LABELS,'winner':winner,'validation':val,'validation_audit':va_audit,'tests':{'strict':result(strict,strict_audit),'temporal':result(temporal,temp_audit)},'events':[{'id':e['id'],'start':e['start'],'end':e['end']} for e in events],
 'method':'Target = fraction of usable non-permanent GFD MODIS pixels detected in the historical event. Seven named blocks, 301 village records; two unspecified-block records excluded. Validation on 2011 with each block held out, trained on 2008 in other blocks; select lowest validation MAE. Test on 2014 using 2008/2011 per-village mean and excluding the held-out block for strict test. Temporal-only diagnostic allows previously seen villages. Equal weight per village; minimum 20 cells subgroup is supplemental. Fixed ridge alpha=5, kNN k=15, 64-tree randomized ensemble, depth 5, leaf at least 10 samples. Preprocessing fitted separately on training only. Models use static terrain features; no forecast weather, event timing or hydraulics.'}
 (a.out/'village_model.json').write_text(json.dumps(result_obj,separators=(',',':'),ensure_ascii=False),encoding='utf-8')
 with (a.out/'village_model_test_predictions.csv').open('w',newline='',encoding='utf-8') as fh:
  headers=['test_design','village_id','village','block','detected_cells','usable_cells','observed_share']+MODELS
  w=csv.writer(fh);w.writerow(headers)
  for term,data in [('spatiotemporal',strict),('temporal_only',temporal)]:
   for r in data:w.writerow([term,r['id'],r['village'],r['block'],r['detected'],r['usable'],r['actual']]+[r['predictions'][m] for m in MODELS])
 print('Validation winner:',winner)
 for name,metrics in [('validation',val),('strict',result_obj['tests']['strict']['metrics']),('temporal',result_obj['tests']['temporal']['metrics'])]:
  print(name, {m:round(d['mae']*100,2) for m,d in metrics.items()})
 print('Strict test count:',len(strict),'20+ cell subset:',result_obj['tests']['strict']['min20'][winner]['n'])
if __name__=='__main__':main()
