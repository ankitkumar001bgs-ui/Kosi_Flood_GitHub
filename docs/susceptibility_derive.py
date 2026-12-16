from pathlib import Path
import json,csv,math,hashlib
from osgeo import gdal,ogr,osr
import numpy as np
from PIL import Image
from matplotlib import colormaps
gdal.UseExceptions()
work=Path('research/susceptibility');base=Path('Kosi_Flood_Phase1/data/gis');terrain_dir=Path('research/terrain')
dem=gdal.Open(str(terrain_dir/'copernicus_tile.tif'))
terrain=json.load((terrain_dir/'terrain.json').open())
def srs(epsg):
 r=osr.SpatialReference();r.ImportFromEPSG(epsg);r.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER);return r
wgs=srs(4326);utm=srs(32645);ct=osr.CoordinateTransformation(wgs,utm)
def projected(g):
 geom=ogr.CreateGeometryFromJson(json.dumps(g))
 geom.AssignSpatialReference(wgs);assert geom.Transform(ct)==0;return geom
district_json=json.load((base/'khagaria_district.geojson').open())['features'][0]['geometry']
district=projected(district_json)
west,east,south,north=district.GetEnvelope()
# Edge buffer ensures GDAL slope has neighboring cells around the district.
bounds=[math.floor((west-500)/30)*30,math.floor((south-500)/30)*30,math.ceil((east+500)/30)*30,math.ceil((north+500)/30)*30]
warped=gdal.Warp(str(work/'dem_utm30m.tif'),dem,dstSRS='EPSG:32645',outputBounds=bounds,xRes=30,yRes=30,resampleAlg='bilinear',dstNodata=-9999,creationOptions=['COMPRESS=DEFLATE'])
sl=gdal.DEMProcessing(str(work/'slope_utm30m.tif'),warped,'slope',format='GTiff',alg='Horn',computeEdges=False,creationOptions=['COMPRESS=DEFLATE'])
arr=sl.ReadAsArray();gt=sl.GetGeoTransform();ny,nx=arr.shape
nodata=sl.GetRasterBand(1).GetNoDataValue()
def raster_mask(g,srs,projection,gt,shape):
 h,w=shape;ds=gdal.GetDriverByName('MEM').Create('',w,h,1,gdal.GDT_Byte);ds.SetGeoTransform(gt);ds.SetProjection(projection)
 v=ogr.GetDriverByName('Memory').CreateDataSource('');layer=v.CreateLayer('mask',srs,ogr.wkbUnknown)
 f=ogr.Feature(layer.GetLayerDefn());f.SetGeometry(g);layer.CreateFeature(f)
 gdal.RasterizeLayer(ds,[1],layer,burn_values=[1])
 return ds.ReadAsArray().astype(bool)
dm=raster_mask(district,utm,sl.GetProjection(),gt,arr.shape)
def slope_stats(g):
 w,e,s,n=g.GetEnvelope()
 xx0=max(0,math.floor((w-gt[0])/gt[1]));xx1=min(nx,math.ceil((e-gt[0])/gt[1]));yy0=max(0,math.floor((n-gt[3])/gt[5]));yy1=min(ny,math.ceil((s-gt[3])/gt[5]))
 if xx1<=xx0 or yy1<=yy0:return None,None,0
 sub=arr[yy0:yy1,xx0:xx1]
 tr=(gt[0]+xx0*gt[1],gt[1],0,gt[3]+yy0*gt[5],0,gt[5])
 m=raster_mask(g,utm,sl.GetProjection(),tr,sub.shape)
 a=sub[m&(sub!=nodata)&np.isfinite(sub)]
 if not a.size:return None,None,0
 a=np.percentile(a,[50,90]).tolist()+[int(a.size)]
 return round(a[0],3),round(a[1],3),a[2]
rivers=json.load((base/'kosi_region_rivers.geojson').open())['features']
lines=[projected(f['geometry']) for f in rivers if str(f['properties'].get('rivname','')).strip().lower()=='kosi river']
assert len(lines)==1
kosi=lines[0]
assert kosi.IsValid()
rows=[]
for i,f in enumerate(json.load((base/'khagaria_villages.geojson').open())['features']):
 g=projected(f['geometry'])
 # Repair topology only if necessary; record flag, no geometry replacement in the web map.
 repaired=False
 if not g.IsValid():g=g.MakeValid();repaired=True
 median,p90,n=slope_stats(g)
 pt=g.PointOnSurface();edge=g.Distance(kosi);inside=pt.Distance(kosi)
 assert edge>=0 and inside>=0
 t=terrain['villages'][i]
 rows.append({'id':i,'village':t['village'],'block':t['block'],'village_code':t['village_code'],'median_elevation_m':t['median'],'median_slope_deg':median,'p90_slope_deg':p90,'slope_pixels':n,'min_kosi_distance_km':round(edge/1000,4),'interior_point_kosi_distance_km':round(inside/1000,4),'geometry_repaired':repaired})
assert len(rows)==303
assert all(r['median_slope_deg']!=None for r in rows)
# Raster display reprojected to exact previous terrain PNG WGS84 bounds; no inference interpolation.
width,height=Image.open(terrain_dir/'terrain_map.png').size
display=gdal.Warp('',sl,format='MEM',dstSRS='EPSG:4326',outputBounds=terrain['bounds'],width=width,height=height,resampleAlg='near',dstNodata=-9999)
a=display.ReadAsArray();g=ogr.CreateGeometryFromJson(json.dumps(district_json));g.AssignSpatialReference(wgs)
mask=raster_mask(g,wgs,display.GetProjection(),display.GetGeoTransform(),a.shape)
valid=(a!=-9999)&np.isfinite(a)&mask
pixels=arr[(arr!=nodata)&np.isfinite(arr)&dm]
q10,q50,q90=np.percentile(pixels,[10,50,90])
upper=max(1,math.ceil(np.percentile(pixels,98)))
rgba=(colormaps['cividis'](np.clip(np.nan_to_num(a,nan=0)/upper,0,1))*255).astype('uint8')
rgba[...,3]=np.where(valid,255,0).astype('uint8')
Image.fromarray(rgba,'RGBA').quantize(colors=96,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE).save(work/'slope_map.png',optimize=True)
d={'bounds':terrain['bounds'],'slope_display_max_deg':upper,'district_slope':{'median':round(float(q50),3),'p10':round(float(q10),3),'p90':round(float(q90),3),'pixels':int(pixels.size)},'villages':rows,'distance_source':'NWDP / CWC simplified Kosi River centreline feature, UID_River 30314; straight-line polygon-to-line distance in EPSG:32645, not distance to the river bank, flow path or inundation. Zero denotes intersection with mapped centreline. Interior point is a geometric point on the polygon, not settlement centre.','slope_source':'Copernicus GLO-30 DSM, UTM 45N (EPSG:32645), resampled bilinear at 30 m; GDAL Horn 3 × 3 slope in degrees; pixel centers inside village polygons. Surface roughness includes structures and vegetation, not surveyed bare-earth slope.','historical_evidence':'District-wide NRSC satellite report observations are available. Verified village-level event polygons and coverage masks have not been obtained. No inferred hazard labels or validated village flood probability.','license_notice':terrain['license_notice']}
(work/'screening.json').write_text(json.dumps(d,separators=(',',':'),ensure_ascii=False))
with (work/'village_terrain_indicators.csv').open('w',newline='',encoding='utf-8') as f:
 writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
print('District slope:',d['district_slope'],'display maximum:',upper)
print('Villages',len(rows),'intersects centreline',sum(r['min_kosi_distance_km']==0 for r in rows),'range distance',min(r['min_kosi_distance_km'] for r in rows),max(r['min_kosi_distance_km'] for r in rows),'geometry repairs',sum(r['geometry_repaired'] for r in rows))
