(function(){
try{
const data=JSON.parse(document.getElementById('gis-payload').textContent), $=id=>document.getElementById(id);
const terrain=JSON.parse($('terrain-payload').textContent),terrainImg=$('terrain-raster'),screening=JSON.parse($('screening-payload').textContent),slopeImg=$('slope-raster');
const district=data.district.features[0], villages=data.villages.features, rivers=data.rivers.features, stations=data.stations.features;
const canvas=$('map'),ctx=canvas.getContext('2d'),cos=Math.cos(26*Math.PI/180),colors=['#a4c8e1','#81a7c6','#d9b26f','#dd9360','#b65f53'];
let center=[86.57,25.49],scale=1,width=1,height=1,selectedV=null,selectedS=0,drag=null,block='',view='district';
const props=f=>f.properties, polygons=g=>g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
const paths=g=>g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:g.type==='GeometryCollection'?g.geometries.flatMap(paths):[];
function extent(features){let minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity;
 const acc=c=>{if(typeof c[0]==='number'){minx=Math.min(minx,c[0]);miny=Math.min(miny,c[1]);maxx=Math.max(maxx,c[0]);maxy=Math.max(maxy,c[1])}else c.forEach(acc)};
 const walk=g=>{if(g.type==='GeometryCollection')g.geometries.forEach(walk);else if(g.coordinates)acc(g.coordinates)};features.forEach(f=>walk(f.geometry));return[minx,miny,maxx,maxy]}
function size(){const r=canvas.getBoundingClientRect();width=r.width;height=r.height;const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.scale(dpr,dpr)}
function point(c){return[width/2+(c[0]-center[0])*cos*scale,height/2-(c[1]-center[1])*scale]}
function screenToGeo(x,y){return[center[0]+(x-width/2)/(cos*scale),center[1]-(y-height/2)/scale]}
function fit(bounds,pad=50){const [w,s,e,n]=bounds;center=[(w+e)/2,(s+n)/2];scale=Math.min((width-pad*2)/(Math.max(e-w,.014)*cos),(height-pad*2)/Math.max(n-s,.014));if(!Number.isFinite(scale)||scale<=0)scale=500;draw()}
function districtView(){view='district';fit(extent([district]))}
function regionView(){view='region';fit(extent([district,...stations,...rivers]),42)}
function trace(coords,close){coords.forEach((c,i)=>{const [x,y]=point(c);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});if(close)ctx.closePath()}
function poly(feature,fill,stroke,lw){ctx.beginPath();for(const polygon of polygons(feature.geometry)){for(const ring of polygon)trace(ring,true)}if(fill){ctx.fillStyle=fill;ctx.fill('evenodd')}ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke()}
function line(feature,color,lw){ctx.beginPath();for(const p of paths(feature.geometry))trace(p,false);ctx.strokeStyle=color;ctx.lineWidth=lw;ctx.stroke()}
function visibleVillages(){return villages.map((f,i)=>({f,i})).filter(({f})=>!block||String(props(f).block||'').trim()===block)}
function draw(){
 size();ctx.clearRect(0,0,width,height);ctx.fillStyle='#edf4f6';ctx.fillRect(0,0,width,height);
 poly(district,'#e0ece8','#587d80',1.6);
 const elevationOn=$('terrain-layer').checked,slopeOn=$('slope-layer').checked;
 const ev=screening.flood_events.find(e=>e.id===$('flood-layer-event').value);
 const active=ev?{img:$('flood-raster-'+ev.id),bounds:ev.bounds}:slopeOn?{img:slopeImg,bounds:screening.bounds}:elevationOn?{img:terrainImg,bounds:terrain.bounds}:null;
 const rasterReady=active&&active.img.complete&&active.img.naturalWidth>0;
 $('terrain-map-legend').hidden=!elevationOn;$('slope-map-legend').hidden=!slopeOn;$('flood-map-legend').hidden=!ev;
 if(ev)$('flood-map-title').textContent=ev.start+' – '+ev.end+' · Historical MODIS water detection';
 if(rasterReady){const [w,s,e,n]=active.bounds,[x,y]=point([w,n]),[right,bottom]=point([e,s]);ctx.imageSmoothingEnabled=!ev;ctx.drawImage(active.img,x,y,right-x,bottom-y);ctx.imageSmoothingEnabled=true;poly(district,null,'#4c6f78',1.6)}
 const highlights=$('screen-highlight-layer').checked?new Set(JSON.parse($('screening-highlight').textContent||'[]')):null;
 if($('villages').checked){for(const {f,i} of visibleVillages()){
  const hi=highlights&&highlights.has(i),overlay=hi?'#7547b93b':null;
  poly(f,hi?overlay:rasterReady?(i===selectedV?'#ffffff22':null):(i===selectedV?'#b5d3cb':'#e1ece8'),hi?'#7547b9':rasterReady?(i===selectedV?'#ffffff':'#2d536a99'):(i===selectedV?'#27666b':'#8dabab'),i===selectedV||hi?2.2:.7);
 }}
 if($('rivers').checked){const main=rivers.filter(f=>String(props(f).rivname||'').toLowerCase()==='kosi river');for(const f of rivers)if(!main.includes(f))line(f,'#8eb8ca',1.15);for(const f of main)line(f,'#087eaa',3)}
 if($('villages').checked&&$('vlabels').checked&&scale>=1050){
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
 if($('stations').checked){stations.forEach((f,i)=>{const[x,y]=point(f.geometry.coordinates);ctx.beginPath();ctx.arc(x,y,i===selectedS?7:4.7,0,Math.PI*2);ctx.fillStyle=props(f).name==='Baltara'?'#bd6c2f':'#173f58';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.4;ctx.stroke()});
 if(selectedS!==null){const f=stations[selectedS],[x,y]=point(f.geometry.coordinates);if(x>=0&&x<=width&&y>=0&&y<=height){const t=props(f).name;ctx.font='600 13px system-ui';const tw=ctx.measureText(t).width;let lx=Math.max(3,Math.min(x+11,width-tw-15)),ly=Math.max(3,Math.min(y-24,height-26));ctx.fillStyle='#fff';ctx.fillRect(lx,ly,tw+10,22);ctx.fillStyle='#173f58';ctx.fillText(t,lx+5,ly+15)}}}
 const kmPerPx=111.195/scale,nice=[.5,1,2,5,10,20,50,100].filter(k=>k/kmPerPx<115).pop()||.5;
 const len=nice/kmPerPx,x=width-18-len,y=height-22;ctx.strokeStyle='#385c70';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y-4);ctx.lineTo(x,y);ctx.lineTo(x+len,y);ctx.lineTo(x+len,y-4);ctx.stroke();ctx.fillStyle='#385c70';ctx.font='11px system-ui';ctx.textAlign='center';ctx.fillText(nice+' km',x+len/2,y-8);ctx.textAlign='left';
 $('mapinfo').textContent='WGS84 · '+center[1].toFixed(3)+'° N, '+center[0].toFixed(3)+'° E';
}
function option(value,text){const e=document.createElement('option');e.value=value;e.textContent=text;return e}
function detail(title,lines,source){const e=$('detail');e.replaceChildren();const b=document.createElement('b');b.textContent=title;e.append(b);for(const text of lines){const p=document.createElement('p');p.textContent=text;e.append(p)}if(source){const a=document.createElement('a');a.href=source;a.target='_blank';a.rel='noopener';a.textContent='Source metadata ↗';e.append(a)}}
function selectVillage(i,focus=true){if(i===null||!villages[i])return;selectedV=i;selectedS=null;$('sselect').value='';$('vselect').value=String(i);const f=villages[i],p=props(f);detail(p.village||'Unnamed record',['Block: '+(String(p.block||'').trim()||'Unspecified')+' · District: '+p.district,'Village code: '+(p.vlcode||'Unavailable'),...(terrain.villages[i]&&terrain.villages[i].median!==null?['DSM median elevation: '+terrain.villages[i].median.toFixed(2)+' m','10th–90th percentile: '+terrain.villages[i].p10.toFixed(2)+'–'+terrain.villages[i].p90.toFixed(2)+' m']:['Elevation sample unavailable']),...(screening.villages[i]?[('Median DSM slope: '+screening.villages[i].median_slope_deg+'°'),('Min distance to mapped Kosi centreline: '+screening.villages[i].min_kosi_distance_km+' km'),('Detected water in '+screening.villages[i].events_with_detection+' of '+screening.villages[i].events_usable+' selected usable events')]:[]),'No village hazard label assigned.'], 'https://nwdp.nwic.gov.in/dataset/village-boundary');if(focus){view='focus';const b=extent([f]);const mx=(b[0]+b[2])/2,my=(b[1]+b[3])/2;fit([mx-.065,my-.065,mx+.065,my+.065],40)}else draw()}
function selectStation(i,focus=true){if(i===null||!stations[i])return;selectedS=i;selectedV=null;$('sselect').value=String(i);$('vselect').value='';const f=stations[i],p=props(f),[lon,lat]=f.geometry.coordinates;detail(p.name,[p.type,p.district+' · '+p.river,lat.toFixed(4)+'° N, '+lon.toFixed(4)+'° E',...(p.site_code?['CWC site code: '+p.site_code]:[]),...(p.name==='Baltara'?['Historical CWC warning: 32.85 m · danger: 33.85 m']:[])],p.source);if(focus){view='focus';fit([lon-.13,lat-.13,lon+.13,lat+.13],45)}else draw()}
function search(){const q=$('vsearch').value.trim().toLowerCase();const matching=visibleVillages().filter(({f})=>String(props(f).village||'').toLowerCase().includes(q));$('vselect').replaceChildren(option('',matching.length+' matching records'),...matching.map(({f,i})=>option(String(i),(props(f).village||'Unnamed')+' — '+(String(props(f).block||'').trim()||'Unspecified'))));if(selectedV!==null&&matching.some(x=>x.i===selectedV))$('vselect').value=String(selectedV)}
function inRing(p,r){let inside=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const[xi,yi]=r[i],[xj,yj]=r[j];if(((yi>p[1])!==(yj>p[1]))&&(p[0]<(xj-xi)*(p[1]-yi)/(yj-yi)+xi))inside=!inside}return inside}
function inFeature(p,f){return polygons(f.geometry).some(polygon=>inRing(p,polygon[0])&&!polygon.slice(1).some(r=>inRing(p,r)))}
function zoom(factor,x=width/2,y=height/2){view='focus';const before=screenToGeo(x,y);scale=Math.max(180,Math.min(30000,scale*factor));const after=screenToGeo(x,y);center[0]+=before[0]-after[0];center[1]+=before[1]-after[1];draw()}
canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,center:[...center],moved:false};canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;if(drag.moved){view='focus';center=[drag.center[0]-dx/(cos*scale),drag.center[1]+dy/scale];draw()}});
canvas.addEventListener('pointercancel',()=>{drag=null});
canvas.addEventListener('pointerup',e=>{if(!drag)return;const moved=drag.moved;drag=null;if(moved)return;const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if($('stations').checked){let best=-1,dist=12;stations.forEach((f,i)=>{const p=point(f.geometry.coordinates),d=Math.hypot(p[0]-x,p[1]-y);if(d<dist){dist=d;best=i}});if(best>=0){selectStation(best,false);return}}if($('villages').checked){const match=visibleVillages().find(({f})=>inFeature(screenToGeo(x,y),f));if(match)selectVillage(match.i,false)}});
canvas.addEventListener('wheel',e=>{e.preventDefault();const r=canvas.getBoundingClientRect();zoom(e.deltaY<0?1.25:.8,e.clientX-r.left,e.clientY-r.top)},{passive:false});
function showAll(){block='';$('block').value='';$('vsearch').value='';search()}
$('district-btn').onclick=()=>{showAll();districtView()};$('region-btn').onclick=()=>{showAll();regionView()};$('zoom-in').onclick=()=>zoom(1.4);$('zoom-out').onclick=()=>zoom(1/1.4);
['villages','rivers','stations','vlabels','screen-highlight-layer'].forEach(id=>$(id).onchange=draw);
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
 requestAnimationFrame(()=>{size();if(view==='district')districtView();else if(view==='region')regionView();else draw()});
 if(!expanded)$('expand-map').focus({preventScroll:true});
}
$('expand-map').onclick=()=>expandMap(!expanded);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded)expandMap(false)});
search();canvas.hidden=false;size();selectStation(0,false);districtView();window.addEventListener('resize',()=>{size();if(view==='district')districtView();else if(view==='region')regionView();else draw()});
$('fallback').hidden=true;
$('mapstatus').textContent='Interactive map ready · Village names appear as you zoom in.';
}catch(error){
 console.error('GIS map initialization failed:',error);
 document.getElementById('map').hidden=true;
 document.getElementById('fallback').hidden=false;
 document.getElementById('mapstatus').textContent='Static map shown. Interactive map could not start; see the browser console (F12).';
}
})();
