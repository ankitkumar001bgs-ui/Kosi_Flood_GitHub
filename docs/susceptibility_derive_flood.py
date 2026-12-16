from pathlib import Path
from osgeo import gdal,ogr,osr
import numpy as np,json,math,hashlib,re,csv,zipfile
from PIL import Image
gdal.UseExceptions()
w=Path('research/susceptibility');base=Path('Kosi_Flood_Phase1/data/gis')
s=json.loads((w/'screening.json').read_text())
features=json.load((base/'khagaria_villages.geojson').open())['features']
district=ogr.CreateGeometryFromJson(json.dumps(json.load((base/'khagaria_district.geojson').open())['features'][0]['geometry']))
west,east,south,north=district.GetEnvelope()
sr=osr.SpatialReference();sr.ImportFromEPSG(4326);sr.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
def mask(g,projection,gt,shape):
 h,w=shape;ds=gdal.GetDriverByName('MEM').Create('',w,h,1,gdal.GDT_Byte);ds.SetGeoTransform(gt);ds.SetProjection(projection)
 v=ogr.GetDriverByName('Memory').CreateDataSource('');layer=v.CreateLayer('mask',sr,ogr.wkbUnknown)
 f=ogr.Feature(layer.GetLayerDefn());f.SetGeometry(g);layer.CreateFeature(f)
 gdal.RasterizeLayer(ds,[1],layer,burn_values=[1])
 return ds.ReadAsArray().astype(bool)
def count(m,available,land,flood,perm):
 n=int(m.sum());u=int((m&available).sum());l=int((m&land).sum());f=int((m&flood).sum());p=int((m&perm).sum())
 assert f<=l<=u<=n and l+p==u
 return {'sample_pixels':n,'usable_pixels':u,'nonpermanent_pixels':l,'detected_pixels':f,'permanent_pixels':p,'detected_pct':round(100*f/l,2) if l else None,'usable_pct':round(100*u/n,2) if n else None}
events=[]
for tif in sorted(w.glob('DFO*.tif')):
 ev,start,end=re.match(r'DFO_(\d+)_From_(\d{8})_to_(\d{8})',tif.stem).groups()
 ds=gdal.Open(str(tif));gt=ds.GetGeoTransform();assert gt[2]==gt[4]==0
 assert [ds.GetRasterBand(i).GetDescription() for i in (1,2,3,4,5)]==['flooded','duration','clear_views','clear_perc','jrc_perm_water']
 x0=max(0,math.floor((west-gt[0])/gt[1]));x1=min(ds.RasterXSize,math.ceil((east-gt[0])/gt[1]))
 y0=max(0,math.floor((north-gt[3])/gt[5]));y1=min(ds.RasterYSize,math.ceil((south-gt[3])/gt[5]))
 x,y=x1-x0,y1-y0;crop=(gt[0]+x0*gt[1],gt[1],0,gt[3]+y0*gt[5],0,gt[5])
 a=ds.ReadAsArray(x0,y0,x,y)
 flooded,_,views,_,perm=a
 valid=np.isin(flooded,[0,1])&np.isfinite(views)&(views>0)&np.isin(perm,[0,1])
 pwater=valid&(perm==1);nonperm=valid&(perm==0);detected=nonperm&(flooded==1)
 dm=mask(district,ds.GetProjection(),crop,(y,x))
 dc=count(dm,valid,nonperm,detected,pwater)
 assert dc['usable_pixels']>0
 print('Event',ev,'district',dc)
 rgba=np.zeros((y,x,4),dtype=np.uint8)
 rgba[dm&~valid]=[180,188,196,190]
 rgba[dm&nonperm&~detected]=[225,239,237,210]
 rgba[dm&pwater]=[66,79,101,235]
 rgba[dm&detected]=[20,118,192,250]
 name=f'flood_event_{ev}.png';Image.fromarray(rgba,'RGBA').save(w/name,optimize=True)
 recs=[]
 for i,f in enumerate(features):
  g=ogr.CreateGeometryFromJson(json.dumps(f['geometry']));m=mask(g,ds.GetProjection(),crop,(y,x))
  recs.append({'id':i,**count(m,valid,nonperm,detected,pwater)})
 assert len(recs)==303
 date=lambda d:f'{d[:4]}-{d[4:6]}-{d[6:]}'
 events.append({'id':ev,'start':date(start),'end':date(end),'source_url':'https://storage.googleapis.com/gfd_v1_4/'+tif.stem+'.zip','source_sha256':hashlib.sha256((w/(tif.stem+'.zip')).read_bytes()).hexdigest(),'bounds':[crop[0],crop[3]+y*crop[5],crop[0]+x*crop[1],crop[3]],'pixel_size_deg':gt[1],'image':name,'district':dc,'villages':recs})
 assert sum(r['detected_pixels']>0 for r in recs)>0
 print('Village records with detections',sum(r['detected_pixels']>0 for r in recs),'without usable samples',sum(r['usable_pixels']==0 for r in recs))
assert len(events)==3
for r in s['villages']:
 id=r['id']
 obs=[e['villages'][id] for e in events]
 r['events_usable']=sum(o['nonpermanent_pixels']>0 for o in obs)
 r['events_with_detection']=sum(o['detected_pixels']>0 for o in obs)
 r['observed_nonpermanent_pixel_events']=sum(o['nonpermanent_pixels'] for o in obs)
 r['detected_pixel_events']=sum(o['detected_pixels'] for o in obs)
 r['detected_pct_across_selected_event_cells']=round(100*r['detected_pixel_events']/r['observed_nonpermanent_pixel_events'],2) if r['observed_nonpermanent_pixel_events'] else None
s['flood_events']=events
s['historical_evidence']='Global Flood Database v1 (MODIS, nominal 250m), three selected event windows in 2008, 2011 and 2014. Pixel-center intersections; usable requires valid binary flooded and permanent-water masks and positive clear-view count. Nonpermanent water detection excludes permanent-water pixels. Selected event cell fraction is descriptive of those three events only, not annual flood frequency or predicted hazard; a zero detection is not proof of safety. Event data may represent flooding and rainfall-related water, and cannot isolate Kosi causation.'
s['flood_source']='Global Flood Database v1 (Cloud to Street/Floodbase and Dartmouth Flood Observatory). Tellman et al. (2021), Nature, doi:10.1038/s41586-021-03695-w. CC BY-NC 4.0. Aggregated and clipped for noncommercial academic research.'
s['flood_documentation']='https://developers.google.com/earth-engine/datasets/catalog/GLOBAL_FLOOD_DB_MODIS_EVENTS_V1'
(w/'screening_with_flood.json').write_text(json.dumps(s,ensure_ascii=False,separators=(',',':')))
with (w/'village_terrain_indicators.csv').open('w',newline='',encoding='utf-8') as f:
 writer=csv.DictWriter(f,fieldnames=list(s['villages'][0]));writer.writeheader();writer.writerows(s['villages'])
with (w/'village_historical_flood_cells.csv').open('w',newline='',encoding='utf-8') as f:
 cols=['event_id','start_date','end_date','village','block']+list(events[0]['villages'][0])
 writer=csv.DictWriter(f,fieldnames=cols);writer.writeheader()
 for e in events:
  for r in e['villages']:
   v=s['villages'][r['id']]
   writer.writerow({'event_id':e['id'],'start_date':e['start'],'end_date':e['end'],'village':v['village'],'block':v['block'],**r})
print('Records with detected water in any of 3 selected events:',sum(r['events_with_detection']>0 for r in s['villages']))
