(function(){
"use strict";
const $=id=>document.getElementById(id);
try{
 const d=JSON.parse($('screening-payload').textContent);
 const fmt=(x,n=2)=>x===null?'—':Number(x).toLocaleString('en-IN',{maximumFractionDigits:n});
 const opt=(v,t)=>{const n=document.createElement('option');n.value=v;n.textContent=t;return n};
 $('screen-block').replaceChildren(opt('','All blocks'),...[...new Set(d.villages.map(v=>v.block))].sort().map(b=>opt(b,b)));
 let matched=[];
 const selected=()=>d.flood_events.find(e=>e.id===$('screen-event').value)||d.flood_events[0];
 function maxfilter(value,limit){return limit===''||(value!==null&&Number.isFinite(Number(limit))&&value<=Number(limit))}
 function row(v,obs){
  const tr=document.createElement('tr');
  const cells=[v.village,v.block,fmt(v.median_elevation_m),fmt(v.median_slope_deg,3),fmt(v.min_kosi_distance_km,3),obs.detected_pixels+' / '+obs.nonpermanent_pixels,obs.detected_pct===null?'Not sampled':fmt(obs.detected_pct)+'%',v.events_with_detection+' / '+v.events_usable];
  for(const cell of cells){const td=document.createElement('td');td.textContent=cell;tr.append(td)}return tr
 }
 function render(){
  const e=selected(),o=e.villages,q=$('screen-search').value.trim().toLowerCase(),b=$('screen-block').value,kind=$('screen-detection').value;
  const imagePath='assets/'+e.image;
  $('screen-event-preview').src=(window.KOSI_ASSETS&&window.KOSI_ASSETS[imagePath])||imagePath;
  $('screen-source-download').href=e.source_url;
  $('screen-event-stat').textContent=e.start+' to '+e.end+' · '+fmt(e.district.detected_pixels,0)+' of '+fmt(e.district.nonpermanent_pixels,0)+' usable non-permanent district cells detected ('+fmt(e.district.detected_pct)+'%). Selected event only.';
  matched=d.villages.filter(v=>(!b||v.block===b)&&(!q||v.village.toLowerCase().includes(q))&&maxfilter(v.median_elevation_m,$('screen-elev').value)&&maxfilter(v.median_slope_deg,$('screen-slope').value)&&maxfilter(v.min_kosi_distance_km,$('screen-distance').value)&&(kind==='any'||(kind==='detected'&&o[v.id].detected_pixels>0)||(kind==='none'&&o[v.id].nonpermanent_pixels>0&&o[v.id].detected_pixels===0)||(kind==='all3'&&v.events_with_detection===3)));
  const sort=$('screen-sort').value;
  if(sort==='distance')matched.sort((a,b)=>a.min_kosi_distance_km-b.min_kosi_distance_km);
  else if(sort==='slope')matched.sort((a,b)=>(a.median_slope_deg??Infinity)-(b.median_slope_deg??Infinity));
  else if(sort==='observed')matched.sort((a,b)=>(o[b.id].detected_pct??-1)-(o[a.id].detected_pct??-1));
  else matched.sort((a,b)=>a.village.localeCompare(b.village)||a.id-b.id);
  $('screen-rows').replaceChildren(...matched.map(v=>row(v,o[v.id])));
  $('screen-count').textContent=matched.length+' / '+d.villages.length+' village boundary records match the selected criteria.';
  $('screening-highlight').textContent=JSON.stringify(matched.map(v=>v.id));
  if($('screen-highlight-layer').checked)$('screen-highlight-layer').onchange();
 }
 for(const id of ['screen-block','screen-event','screen-detection','screen-sort'])$(id).onchange=render;
 for(const id of ['screen-search','screen-elev','screen-slope','screen-distance'])$(id).oninput=render;
 $('screen-reset').onclick=()=>{for(const id of ['screen-search','screen-elev','screen-slope','screen-distance','screen-block'])$(id).value='';$('screen-detection').value='any';$('screen-sort').value='name';render()};
 $('screen-map').onclick=()=>{$('screen-highlight-layer').checked=true;$('villages').checked=true;$('district-btn').onclick();$('screen-highlight-layer').onchange()};
 $('screen-event-map').onclick=()=>{$('flood-layer-event').value=selected().id;$('flood-layer-event').onchange();$('district-btn').onclick()};
 $('screen-export').onclick=()=>{
  const e=selected(),q=x=>'"'+String(x??'').replace(/"/g,'""')+'"';
  const cols=['village','block','median_elevation_m','median_slope_deg','min_kosi_distance_km','event_start','event_end','detected_pixels','usable_nonpermanent_pixels','observed_cell_share_pct','events_with_detections','usable_events','note'];
  const data=[cols.map(q).join(','),...matched.map(v=>[v.village,v.block,v.median_elevation_m,v.median_slope_deg,v.min_kosi_distance_km,e.start,e.end,e.villages[v.id].detected_pixels,e.villages[v.id].nonpermanent_pixels,e.villages[v.id].detected_pct,v.events_with_detection,v.events_usable,'Selected historical observations; not a risk prediction'].map(q).join(','))].join('\n');
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='Kosi_village_research_'+e.start+'.csv';a.click();URL.revokeObjectURL(url);
 };
 render();
}catch(e){console.error('Susceptibility research:',e);$('screen-count').textContent='Research explorer could not initialize.'}
})();
