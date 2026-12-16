from pathlib import Path
from osgeo import gdal,ogr,osr
import numpy as np, json, math, hashlib, csv
from PIL import Image
from matplotlib import colormaps
gdal.UseExceptions()
base=Path('Kosi_Flood_Phase1/data/gis')
work=Path('research/terrain')
tile=gdal.Open(str(work/'copernicus_tile.tif'))
gt=tile.GetGeoTransform(); assert gt[2]==gt[4]==0
ds=ogr.Open(str(base/'khagaria_district.geojson')); district=ds.GetLayer().GetNextFeature().GetGeometryRef().Clone() if False else None
feat=ds.GetLayer().GetNextFeature(); district=feat.GetGeometryRef().Clone()
west,east,south,north=district.GetEnvelope()
x0=max(0,math.floor((west-gt[0])/gt[1])); x1=min(tile.RasterXSize,math.ceil((east-gt[0])/gt[1]))
y0=max(0,math.floor((north-gt[3])/gt[5]));y1=min(tile.RasterYSize,math.ceil((south-gt[3])/gt[5]))
nx=x1-x0;ny=y1-y0
crop_gt=(gt[0]+x0*gt[1],gt[1],0,gt[3]+y0*gt[5],0,gt[5])
arr=tile.GetRasterBand(1).ReadAsArray(x0,y0,nx,ny)
assert arr.shape==(ny,nx)
nodata=tile.GetRasterBand(1).GetNoDataValue()
valid=np.isfinite(arr)
if nodata is not None:valid &= arr!=nodata
sr=osr.SpatialReference();sr.ImportFromEPSG(4326);sr.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
def mask(geometry,x=0,y=0,w=nx,h=ny):
 mem=gdal.GetDriverByName('MEM').Create('',w,h,1,gdal.GDT_Byte)
 mem.SetGeoTransform((crop_gt[0]+x*crop_gt[1],crop_gt[1],0,crop_gt[3]+y*crop_gt[5],0,crop_gt[5]));mem.SetProjection(tile.GetProjection())
 v=ogr.GetDriverByName('Memory').CreateDataSource('');layer=v.CreateLayer('mask',sr,ogr.wkbUnknown)
 f=ogr.Feature(layer.GetLayerDefn());f.SetGeometry(geometry);layer.CreateFeature(f)
 gdal.RasterizeLayer(mem,[1],layer,burn_values=[1])
 return mem.GetRasterBand(1).ReadAsArray().astype(bool)
dm=mask(district)
def summary(data,mask):
 x=data[mask & np.isfinite(data)]
 if nodata is not None:x=x[x!=nodata]
 n=int(x.size)
 if not n:return {'pixels':0,'coverage':0.0,'p10':None,'median':None,'p90':None,'min':None,'max':None}
 q=np.percentile(x,[10,50,90])
 return {'pixels':n,'coverage':round(n/int(mask.sum())*100,2),'p10':round(float(q[0]),2),'median':round(float(q[1]),2),'p90':round(float(q[2]),2),'min':round(float(x.min()),2),'max':round(float(x.max()),2)}
dstats=summary(arr,dm)
q2,q98=np.percentile(arr[dm&valid],[2,98])
low=math.floor(q2/5)*5;high=math.ceil(q98/5)*5
if low==high:high=low+5
norm=np.clip((np.nan_to_num(arr,nan=low)-low)/(high-low),0,1)
rgba=(colormaps['viridis'](norm)*255).astype('uint8')
rgba[...,3]=np.where(dm&valid,255,0).astype('uint8')
Image.fromarray(rgba,'RGBA').save(work/'khagaria_terrain.png',optimize=True)
# GeoJSON order is preserved to align with existing village selection index.
features=json.load((base/'khagaria_villages.geojson').open())['features']
rows=[]
for i,f in enumerate(features):
 g=ogr.CreateGeometryFromJson(json.dumps(f['geometry']))
 w,e,s,n=g.GetEnvelope()
 xx0=max(0,math.floor((w-crop_gt[0])/crop_gt[1]));xx1=min(nx,math.ceil((e-crop_gt[0])/crop_gt[1]))
 yy0=max(0,math.floor((n-crop_gt[3])/crop_gt[5]));yy1=min(ny,math.ceil((s-crop_gt[3])/crop_gt[5]))
 p=f['properties']
 if xx1<=xx0 or yy1<=yy0:stat={'pixels':0,'coverage':0,'p10':None,'median':None,'p90':None,'min':None,'max':None}
 else:
  m=mask(g,xx0,yy0,xx1-xx0,yy1-yy0)
  stat=summary(arr[yy0:yy1,xx0:xx1],m)
 rows.append({'id':i,'village':p.get('village') or 'Unnamed record','block':str(p.get('block') or '').strip() or 'Unspecified','village_code':p.get('vlcode'),**stat})
assert len(rows)==303
event_specs=[('2024-06-27','Sentinel-1A SAR',103,'27062024_1800hrs','ndem'),('2024-07-14','Sentinel-1A SAR',9298,'14072024_1800hrs','ndem'),('2024-08-10','Sentinel-1A SAR',12854,'10082024_0600hrs','ndrf'),('2024-10-03','RISAT-1A MRS SAR',26037,'03102024_1800hrs','ndem'),('2024-10-09','Resourcesat-2A AWiFS',14664,'09102024_1000hrs','ndem'),('2024-10-13','Sentinel-1A SAR',2368,'13102024_1800hrs','ndem')]
events=[{'date':d,'sensor':sn,'ha':ha,'report':f'https://{host}.nrsc.gov.in/documents/Disaster_Document/2024/BR/brflood50dsc{slug}/brflood50dsc{slug}_report.pdf#page=2'} for d,sn,ha,slug,host in event_specs]
license='produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.'
payload={'source':'Copernicus GLO-30 Public, 2021 release (DSM surface height, nominal 30 m)','doi':'https://doi.org/10.5270/ESA-c5d3d65','license_notice':license,'tile':'Copernicus_DSM_COG_10_N25_00_E086_00_DEM.tif','tile_url':'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N25_00_E086_00_DEM/Copernicus_DSM_COG_10_N25_00_E086_00_DEM.tif','tile_sha256':hashlib.sha256((work/'copernicus_tile.tif').read_bytes()).hexdigest(),'bounds':[crop_gt[0],crop_gt[3]+ny*crop_gt[5],crop_gt[0]+nx*crop_gt[1],crop_gt[3]],'display_range':[low,high],'pixel_size_deg':gt[1],'district':dstats,'villages':rows,'events':events,'method':'Native raster pixels whose centers fall inside each simplified administrative polygon; p10, median, p90, minimum, maximum; valid-cell coverage relative to sampled polygon cells. This is surface elevation, not bare-earth level or flood depth. Display ramp clips outside its legend endpoints. NRSC satellite amounts are district-wide snapshots with partial coverage, not village-level inundation.'}
(work/'terrain.json').write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':')))
with (work/'village_elevation.csv').open('w',newline='',encoding='utf-8') as f:
 writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
print('District:',dstats,'range:',low,high,'PNG:',nx,ny)
print('Village stats:',len(rows), 'valid:',sum(r['pixels']>0 for r in rows), 'min count:',min(r['pixels'] for r in rows))
print('Satellite snapshots:',len(events))
