(function(){
try{
const data=JSON.parse(document.getElementById('gis-payload').textContent), $=id=>document.getElementById(id);
const terrain=JSON.parse($('terrain-payload').textContent),terrainImg=$('terrain-raster'),screening=JSON.parse($('screening-payload').textContent),slopeImg=$('slope-raster');
const district=data.district.features[0], villages=data.villages.features, rivers=data.rivers.features, stations=data.stations.features;
const india=JSON.parse($('india-basemap-payload').textContent).features;
const canvas=$('map'),ctx=canvas.getContext('2d'),colors=['#a4c8e1','#81a7c6','#d9b26f','#dd9360','#b65f53'];
let center=[86.57,25.49],scale=1,width=1,height=1,selectedV=null,selectedS=0,drag=null,block='',view='district';
const props=f=>f.properties, polygons=g=>g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
const paths=g=>g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:g.type==='GeometryCollection'?g.geometries.flatMap(paths):[];
function extent(features){let minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity;
 const acc=c=>{if(typeof c[0]==='number'){minx=Math.min(minx,c[0]);miny=Math.min(miny,c[1]);maxx=Math.max(maxx,c[0]);maxy=Math.max(maxy,c[1])}else c.forEach(acc)};
 const walk=g=>{if(g.type==='GeometryCollection')g.geometries.forEach(walk);else if(g.coordinates)acc(g.coordinates)};features.forEach(f=>walk(f.geometry));return[minx,miny,maxx,maxy]}
function size(){const r=canvas.getBoundingClientRect();width=r.width;height=r.height;const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.scale(dpr,dpr)}
// Web Mercator keeps live map tiles, local geometry and raster overlays aligned.
const DEG=Math.PI/180,MAX_LAT=85.05112878,MIN_SCALE=256*4/360,MAX_SCALE=256*2**19/360;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function merc(lat){return Math.asinh(Math.tan(clamp(lat,-MAX_LAT,MAX_LAT)*DEG))/DEG}
function unmerc(y){return Math.atan(Math.sinh(clamp(y,-180,180)*DEG))/DEG}
function point(c){return[width/2+(c[0]-center[0])*scale,height/2-(merc(c[1])-merc(center[1]))*scale]}
function screenToGeo(x,y){return[center[0]+(x-width/2)/scale,unmerc(merc(center[1])-(y-height/2)/scale)]}
function normalizeCenter(){center[0]=clamp(center[0],-180,180);center[1]=clamp(center[1],-MAX_LAT,MAX_LAT)}
function fit(bounds,pad=50){const[w,s,e,n]=bounds;center=[(w+e)/2,unmerc((merc(s)+merc(n))/2)];scale=clamp(Math.min(Math.max(100,width-pad*2)/Math.max(e-w,.014),Math.max(100,height-pad*2)/Math.max(merc(n)-merc(s),.014)),MIN_SCALE,MAX_SCALE);draw()}
function districtView(){view='district';fit(extent([district]))}
function regionView(){view='region';fit(extent([district,...stations,...rivers]),42)}
function indiaView(){view='india';fit(indiaBounds,35)}
const indiaBounds=india.reduce((a,f)=>{const b=f.geometry.bbox;return[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]},[Infinity,Infinity,-Infinity,-Infinity]);
const bbox=features=>features.map(f=>extent([f]));
const villageBounds=bbox(villages),riverBounds=bbox(rivers),districtBounds=extent([district]);
function viewport(){const tl=screenToGeo(-8,-8),br=screenToGeo(width+8,height+8);return[tl[0],br[1],br[0],tl[1]]}
function intersects(a,b){return a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1]}
const tiles=new Map();let mapVisible=typeof IntersectionObserver==='undefined',repaintQueued=false,tileTimer=null;
const tilePattern='https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const tileKey=(z,x,y)=>z+'/'+x+'/'+y;
const tileZoom=()=>clamp(Math.round(Math.log2(scale*360/256)),2,19);
function visibleTiles(){
 const z=tileZoom(),n=2**z,step=360/n;
 const l=center[0]-width/2/scale,r=center[0]+width/2/scale,t=merc(center[1])+height/2/scale,b=merc(center[1])-height/2/scale;
 const result=[];
 for(let y=Math.max(0,Math.floor((180-t)/step));y<=Math.min(n-1,Math.floor((180-b)/step));y++){
  for(let x=Math.max(0,Math.floor((l+180)/step));x<=Math.min(n-1,Math.floor((r+180)/step));x++){
   const left=width/2+(-180+x*step-center[0])*scale,top=height/2-(180-y*step-merc(center[1]))*scale;
   result.push({z,x,y,left,top,size:step*scale});
  }
 }
 return result;
}
function queueDraw(){if(repaintQueued)return;repaintQueued=true;requestAnimationFrame(()=>{repaintQueued=false;draw()})}
function onlineEnabled(){return $('basemap-layer').checked&&typeof Image!=='undefined'&&window.location?.protocol!=='file:'}
function fetchVisible(){
 tileTimer=null;if(!mapVisible||!onlineEnabled())return;
 const now=Date.now(),visible=visibleTiles(),keys=new Set(visible.map(t=>tileKey(t.z,t.x,t.y)));
 // Only request tiles currently in the map viewport; browser HTTP cache handles reuse.
 for(const t of visible){
  const key=tileKey(t.z,t.x,t.y),old=tiles.get(key);
  if(old&&(old.state!=='error'||now-old.time<120000))continue;
  const img=new Image(),entry={img,state:'loading',time:now};tiles.set(key,entry);
  img.referrerPolicy='strict-origin-when-cross-origin';
  img.onload=()=>{entry.state='ready';entry.time=Date.now();queueDraw()};
  img.onerror=()=>{entry.state='error';entry.time=Date.now();queueDraw()};
  img.src=tilePattern.replace('{z}',t.z).replace('{x}',t.x).replace('{y}',t.y);
 }
 if(tiles.size>220)for(const[k,v] of tiles){if(tiles.size<=220)break;if(!keys.has(k)&&v.state!=='loading')tiles.delete(k)}
}
function drawBase(bounds){
 // Local NWDP district outline is a genuine India-wide fallback, not a street map.
 for(const f of india)if(intersects(f.geometry.bbox,bounds))poly(f,'#e9eee5','#a9b7af',.65);
 ctx.font='500 10px system-ui';ctx.fillStyle='#56706a';ctx.textAlign='center';
 if(scale>=65&&scale<1500)for(const f of india){
  const b=f.geometry.bbox;if(!intersects(b,bounds))continue;
  const[x,y]=point([(b[0]+b[2])/2,(b[1]+b[3])/2]);
  if(x>20&&x<width-20&&y>12&&y<height-30&&(b[2]-b[0])*scale>55)ctx.fillText(f.properties.district,x,y);
 }
 ctx.textAlign='left';
 if(!onlineEnabled()){$('mapstatus').textContent='India district map · Street detail is off or unavailable in local file mode.';return}
 let ready=0,errors=0;const visible=visibleTiles();
 for(const t of visible){
  const key=tileKey(t.z,t.x,t.y),entry=tiles.get(key);
  if(entry&&entry.state==='ready'){ctx.drawImage(entry.img,t.left,t.top,t.size+.35,t.size+.35);ready++;continue}
  if(entry&&entry.state==='error')errors++;
  // Reuse any already-loaded parent tile while zooming. Never prefetch parents.
  for(let dz=1;dz<=5&&t.z-dz>=2;dz++){
   const m=2**dz,base=tiles.get(tileKey(t.z-dz,Math.floor(t.x/m),Math.floor(t.y/m)));
   if(base&&base.state==='ready'){const px=base.img.naturalWidth/m;ctx.drawImage(base.img,(t.x%m)*px,(t.y%m)*px,px,px,t.left,t.top,t.size+.35,t.size+.35);break}
  }
 }
 $('mapstatus').textContent=!mapVisible?'India district map · Street tiles load when the map is visible.':ready===visible.length&&ready>0?'OpenStreetMap ready · Pan or zoom to explore India. Research layers are local to Khagaria.':errors?'Some street tiles are unavailable · Offline India district outlines and any cached tiles remain visible.':'Loading street detail · India district outlines remain visible.';
 if(mapVisible&&visible.some(t=>{let e=tiles.get(tileKey(t.z,t.x,t.y));return !e||(e.state==='error'&&Date.now()-e.time>=120000)})){clearTimeout(tileTimer);tileTimer=setTimeout(fetchVisible,90)}
}
function paintRaster(active,ev){
 // Source images are linear in geographic latitude; reproject strips into Mercator.
 const[w,s,e,n]=active.bounds;const[x,y]=point([w,n]),[r,b]=point([e,s]);
 if(r<0||x>width||b<0||y>height)return;
 const img=active.img,ih=img.naturalHeight||img.height||1,iw=img.naturalWidth;
 ctx.imageSmoothingEnabled=!ev;
 const steps=Math.min(64,ih);
 for(let i=0;i<steps;i++){
  const a=Math.round(i*ih/steps),z=Math.round((i+1)*ih/steps);
  const ya=point([w,n-(n-s)*a/ih])[1],yz=point([w,n-(n-s)*z/ih])[1];
  if(yz<0||ya>height)continue;
  ctx.drawImage(img,0,a,iw,z-a,x,ya,r-x,yz-ya+.15);
 }
 ctx.imageSmoothingEnabled=true;
}
function trace(coords,close){coords.forEach((c,i)=>{const [x,y]=point(c);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});if(close)ctx.closePath()}
function poly(feature,fill,stroke,lw){ctx.beginPath();for(const polygon of polygons(feature.geometry)){for(const ring of polygon)trace(ring,true)}if(fill){ctx.fillStyle=fill;ctx.fill('evenodd')}ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke()}
function line(feature,color,lw){ctx.beginPath();for(const p of paths(feature.geometry))trace(p,false);ctx.strokeStyle=color;ctx.lineWidth=lw;ctx.stroke()}
function visibleVillages(){return villages.map((f,i)=>({f,i})).filter(({f})=>!block||String(props(f).block||'').trim()===block)}
function draw(){
 size();ctx.clearRect(0,0,width,height);ctx.fillStyle='#edf4f6';ctx.fillRect(0,0,width,height);
 const bounds=viewport();drawBase(bounds);if(intersects(districtBounds,bounds))poly(district,'#e0ece830','#587d80',1.6);
 const elevationOn=$('terrain-layer').checked,slopeOn=$('slope-layer').checked;
 const ev=screening.flood_events.find(e=>e.id===$('flood-layer-event').value);
 const active=ev?{img:$('flood-raster-'+ev.id),bounds:ev.bounds}:slopeOn?{img:slopeImg,bounds:screening.bounds}:elevationOn?{img:terrainImg,bounds:terrain.bounds}:null;
 const rasterReady=active&&active.img.complete&&active.img.naturalWidth>0;
 $('terrain-map-legend').hidden=!elevationOn;$('slope-map-legend').hidden=!slopeOn;$('flood-map-legend').hidden=!ev;
 if(ev)$('flood-map-title').textContent=ev.start+' – '+ev.end+' · Historical MODIS water detection';
 if(rasterReady&&intersects(active.bounds,bounds)){paintRaster(active,ev);poly(district,null,'#4c6f78',1.6)}
 const highlights=$('screen-highlight-layer').checked?new Set(JSON.parse($('screening-highlight').textContent||'[]')):null;
 if($('villages').checked){for(const {f,i} of visibleVillages()){if(!intersects(villageBounds[i],bounds))continue;
  const hi=highlights&&highlights.has(i),overlay=hi?'#7547b93b':null;
  poly(f,hi?overlay:rasterReady?(i===selectedV?'#ffffff22':null):(i===selectedV?'#8dc9bf65':'#e1ece830'),hi?'#7547b9':rasterReady?(i===selectedV?'#ffffff':'#2d536a99'):(i===selectedV?'#27666b':'#8dabab'),i===selectedV||hi?2.2:.7);
 }}
 if($('rivers').checked){const main=[];rivers.forEach((f,i)=>{if(!intersects(riverBounds[i],bounds))return;if(String(props(f).rivname||'').toLowerCase()==='kosi river')main.push(f);else if(scale>=200)line(f,'#739db4',1.1)});for(const f of main)line(f,'#087eaa',scale<180?1.6:3)}
 if($('villages').checked&&$('vlabels').checked&&scale>=950){
  ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  const boxes=[];
  const items=visibleVillages().sort((a,b)=>(a.i===selectedV?-1:b.i===selectedV?1:0));
  for(const {f} of items){
    const name=String(props(f).village||'').trim();if(!name)continue;
    const [w,s,e,n]=extent([f]),[x,y]=point([(w+e)/2,(s+n)/2]);
    const tw=ctx.measureText(name).width+10,b={l:x-tw/2,r:x+tw/2,t:y-8,b:y+8};
    if(b.l<3||b.r>width-3||b.t<3||b.b>height-32||boxes.some(q=>b.l<q.r&&b.r>q.l&&b.t<q.b&&b.b>q.t))continue;
    boxes.push(b);ctx.fillStyle='#fffffff0';ctx.fillRect(b.l,b.t,tw,16);ctx.fillStyle='#254853';ctx.fillText(name,x,y);
  }
  ctx.textAlign='left';ctx.textBaseline='alphabetic';
 }
 if($('stations').checked&&scale>=125){stations.forEach((f,i)=>{const[x,y]=point(f.geometry.coordinates);ctx.beginPath();ctx.arc(x,y,i===selectedS?7:4.7,0,Math.PI*2);ctx.fillStyle=props(f).name==='Baltara'?'#bd6c2f':'#173f58';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.4;ctx.stroke()});
 if(selectedS!==null){const f=stations[selectedS],[x,y]=point(f.geometry.coordinates);if(x>=0&&x<=width&&y>=0&&y<=height){const t=props(f).name;ctx.font='600 13px system-ui';const tw=ctx.measureText(t).width;let lx=Math.max(3,Math.min(x+11,width-tw-15)),ly=Math.max(3,Math.min(y-24,height-26));ctx.fillStyle='#fff';ctx.fillRect(lx,ly,tw+10,22);ctx.fillStyle='#173f58';ctx.fillText(t,lx+5,ly+15)}}}
 // A clear study-area marker remains legible at country and regional zooms.
 if(scale<125){const [x,y]=point([86.47,25.49]);if(x>15&&x<width-15&&y>15&&y<height-50){ctx.beginPath();ctx.arc(x,y,5.5,0,Math.PI*2);ctx.fillStyle='#0d6e83';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();ctx.font='600 12px system-ui';const t='Khagaria study area',tw=ctx.measureText(t).width,l=clamp(x+8,3,width-tw-10);ctx.fillStyle='#fffffff2';ctx.fillRect(l,y-12,tw+7,21);ctx.fillStyle='#204d5c';ctx.fillText(t,l+3,y+3)}}
 const kmPerPx=111.195*Math.cos(center[1]*DEG)/scale,nice=[.001,.002,.005,.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100,200,500,1000,2000,5000].filter(k=>k/kmPerPx<115).pop()||.001;
 const len=nice/kmPerPx,x=width-18-len,y=height-47;ctx.strokeStyle='#385c70';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y-4);ctx.lineTo(x,y);ctx.lineTo(x+len,y);ctx.lineTo(x+len,y-4);ctx.stroke();ctx.fillStyle='#385c70';ctx.font='11px system-ui';ctx.textAlign='center';ctx.fillText(nice<1?Math.round(nice*1000)+' m':nice+' km',x+len/2,y-8);ctx.textAlign='left';
 $('mapinfo').textContent='Zoom '+tileZoom()+' · '+Math.abs(center[1]).toFixed(3)+'° '+(center[1]<0?'S':'N')+', '+Math.abs(center[0]).toFixed(3)+'° '+(center[0]<0?'W':'E');
}
function option(value,text){const e=document.createElement('option');e.value=value;e.textContent=text;return e}
function detail(title,lines,source){const e=$('detail');e.replaceChildren();const b=document.createElement('b');b.textContent=title;e.append(b);for(const text of lines){const p=document.createElement('p');p.textContent=text;e.append(p)}if(source){const a=document.createElement('a');a.href=source;a.target='_blank';a.rel='noopener';a.textContent='Source metadata ↗';e.append(a)}}
function selectVillage(i,focus=true){if(i===null||!villages[i])return;selectedV=i;selectedS=null;$('sselect').value='';$('vselect').value=String(i);const f=villages[i],p=props(f);detail(p.village||'Unnamed record',['Block: '+(String(p.block||'').trim()||'Unspecified')+' · District: '+p.district,'Village code: '+(p.vlcode||'Unavailable'),...(terrain.villages[i]&&terrain.villages[i].median!==null?['DSM median elevation: '+terrain.villages[i].median.toFixed(2)+' m','10th–90th percentile: '+terrain.villages[i].p10.toFixed(2)+'–'+terrain.villages[i].p90.toFixed(2)+' m']:['Elevation sample unavailable']),...(screening.villages[i]?[('Median DSM slope: '+screening.villages[i].median_slope_deg+'°'),('Min distance to mapped Kosi centreline: '+screening.villages[i].min_kosi_distance_km+' km'),('Detected water in '+screening.villages[i].events_with_detection+' of '+screening.villages[i].events_usable+' selected usable events')]:[]),'No village hazard label assigned.'], 'https://nwdp.nwic.gov.in/dataset/village-boundary');if(focus){view='focus';const b=extent([f]);const mx=(b[0]+b[2])/2,my=(b[1]+b[3])/2;fit([mx-.065,my-.065,mx+.065,my+.065],40)}else draw()}
function selectStation(i,focus=true){if(i===null||!stations[i])return;selectedS=i;selectedV=null;$('sselect').value=String(i);$('vselect').value='';const f=stations[i],p=props(f),[lon,lat]=f.geometry.coordinates;detail(p.name,[p.type,p.district+' · '+p.river,lat.toFixed(4)+'° N, '+lon.toFixed(4)+'° E',...(p.site_code?['CWC site code: '+p.site_code]:[]),...(p.name==='Baltara'?['Historical CWC warning: 32.85 m · danger: 33.85 m']:[])],p.source);if(focus){view='focus';fit([lon-.13,lat-.13,lon+.13,lat+.13],45)}else draw()}
function search(){const q=$('vsearch').value.trim().toLowerCase();const matching=visibleVillages().filter(({f})=>String(props(f).village||'').toLowerCase().includes(q));$('vselect').replaceChildren(option('',matching.length+' matching records'),...matching.map(({f,i})=>option(String(i),(props(f).village||'Unnamed')+' — '+(String(props(f).block||'').trim()||'Unspecified'))));if(selectedV!==null&&matching.some(x=>x.i===selectedV))$('vselect').value=String(selectedV)}
function inRing(p,r){let inside=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const[xi,yi]=r[i],[xj,yj]=r[j];if(((yi>p[1])!==(yj>p[1]))&&(p[0]<(xj-xi)*(p[1]-yi)/(yj-yi)+xi))inside=!inside}return inside}
function inFeature(p,f){return polygons(f.geometry).some(polygon=>inRing(p,polygon[0])&&!polygon.slice(1).some(r=>inRing(p,r)))}
function zoom(factor,x=width/2,y=height/2){view='focus';const before=screenToGeo(x,y);scale=clamp(scale*factor,MIN_SCALE,MAX_SCALE);center[0]=before[0]-(x-width/2)/scale;center[1]=unmerc(merc(before[1])+(y-height/2)/scale);normalizeCenter();draw()}
canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,center:[...center],moved:false};canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;if(drag.moved){view='focus';center=[drag.center[0]-dx/scale,unmerc(merc(drag.center[1])+dy/scale)];normalizeCenter();draw()}});
canvas.addEventListener('pointercancel',()=>{drag=null});
canvas.addEventListener('pointerup',e=>{if(!drag)return;const moved=drag.moved;drag=null;if(moved)return;const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if($('stations').checked&&scale>=125){let best=-1,dist=12;stations.forEach((f,i)=>{const p=point(f.geometry.coordinates),d=Math.hypot(p[0]-x,p[1]-y);if(d<dist){dist=d;best=i}});if(best>=0){selectStation(best,false);return}}if($('villages').checked){const match=visibleVillages().find(({f})=>inFeature(screenToGeo(x,y),f));if(match)selectVillage(match.i,false)}});
canvas.addEventListener('wheel',e=>{e.preventDefault();const r=canvas.getBoundingClientRect();zoom(e.deltaY<0?1.25:.8,e.clientX-r.left,e.clientY-r.top)},{passive:false});
function showAll(){block='';$('block').value='';$('vsearch').value='';search()}
$('district-btn').onclick=()=>{showAll();districtView()};$('region-btn').onclick=()=>{showAll();regionView()};$('india-btn').onclick=()=>{showAll();indiaView()};$('zoom-in').onclick=()=>zoom(1.4);$('zoom-out').onclick=()=>zoom(1/1.4);
['villages','rivers','stations','vlabels','screen-highlight-layer','basemap-layer'].forEach(id=>$(id).onchange=draw);
$('terrain-layer').onchange=()=>{if($('terrain-layer').checked){$('slope-layer').checked=false;$('flood-layer-event').value=''}draw()};
$('slope-layer').onchange=()=>{if($('slope-layer').checked){$('terrain-layer').checked=false;$('flood-layer-event').value=''}draw()};
$('flood-layer-event').onchange=()=>{if($('flood-layer-event').value!==''){$('terrain-layer').checked=false;$('slope-layer').checked=false}draw()};
for(const img of [terrainImg,slopeImg,...screening.flood_events.map(e=>$('flood-raster-'+e.id))])img.addEventListener('load',()=>draw());

const blocks=[...new Set(villages.map(f=>String(props(f).block||'').trim()).filter(Boolean))].sort();
$('block').replaceChildren(option('','All blocks'),...blocks.map(b=>option(b,b)));
$('block').onchange=e=>{block=e.target.value;selectedV=null;$('vsearch').value='';search();const matching=visibleVillages();if(block&&matching.length){view='focus';fit(extent(matching.map(x=>x.f)),45)}else districtView()};$('vsearch').oninput=search;
$('vselect').onchange=e=>{if(e.target.value!=='')selectVillage(Number(e.target.value))};
$('sselect').replaceChildren(option('','Select station'),...stations.map((f,i)=>option(String(i),props(f).name+' — '+props(f).district)));
$('sselect').onchange=e=>{if(e.target.value!=='')selectStation(Number(e.target.value))};
$('vcount').textContent=villages.length;$('scount').textContent=stations.length;$('rcount').textContent=rivers.length;
const total=data.hazard.reduce((s,r)=>s+r.area_ha,0);
$('hazard').replaceChildren();
data.hazard.forEach((r,i)=>{const row=document.createElement('div');row.className='barrow';const l=document.createElement('span');l.textContent=r.hazard_class+' ('+r.frequency_times+' times)';const n=document.createElement('b');n.textContent=r.area_ha.toLocaleString('en-IN')+' ha';const track=document.createElement('div');track.className='track';const bar=document.createElement('div');bar.className='bar';bar.style.width=(100*r.area_ha/total)+'%';bar.style.background=colors[i];track.append(bar);row.append(l,n,track);$('hazard').append(row)});
let expanded=false;
function expandMap(next){
 expanded=next;
 $('gis-grid').classList.toggle('expanded',expanded);
 document.body.classList.toggle('map-expanded',expanded);
 $('expand-map').textContent=expanded?'Close expanded map':'Expand map';
 $('expand-map').setAttribute('aria-expanded',String(expanded));
 requestAnimationFrame(()=>{size();if(view==='district')districtView();else if(view==='region')regionView();else if(view==='india')indiaView();else draw()});
 if(!expanded)$('expand-map').focus({preventScroll:true});
}
$('expand-map').onclick=()=>expandMap(!expanded);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded)expandMap(false)});
search();canvas.hidden=false;size();selectStation(0,false);districtView();window.addEventListener('resize',()=>{size();if(view==='district')districtView();else if(view==='region')regionView();else if(view==='india')indiaView();else draw()});
$('fallback').hidden=true;
if(typeof IntersectionObserver!=='undefined'){const observer=new IntersectionObserver(entries=>{mapVisible=entries.some(e=>e.isIntersecting);if(mapVisible)draw();else if(tileTimer){clearTimeout(tileTimer);tileTimer=null}},{threshold:.03});observer.observe(canvas)}
}catch(error){
 console.error('GIS map initialization failed:',error);
 document.getElementById('map').hidden=true;
 document.getElementById('fallback').hidden=false;
 document.getElementById('mapstatus').textContent='Static map shown. Interactive map could not start; see the browser console (F12).';
}
})();
