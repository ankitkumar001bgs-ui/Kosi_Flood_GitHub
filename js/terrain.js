(function(){
"use strict";
const $=id=>document.getElementById(id);
try{
 const d=JSON.parse($('terrain-payload').textContent);
 const fmt=x=>x===null?'—':Number(x).toLocaleString('en-IN',{maximumFractionDigits:2});
 const opt=(v,t)=>{const n=document.createElement('option');n.value=v;n.textContent=t;return n};
 $('terrain-block').replaceChildren(opt('','All blocks'),...[...new Set(d.villages.map(x=>x.block))].sort().map(x=>opt(x,x)));
 function row(vals){const tr=document.createElement('tr');vals.forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.append(td)});return tr}
 function render(){
  const q=$('terrain-search').value.trim().toLowerCase(),block=$('terrain-block').value;
  let matches=d.villages.filter(x=>(!block||x.block===block)&&(!q||x.village.toLowerCase().includes(q)));
  if($('terrain-sort').value==='low')matches.sort((a,b)=>(a.median??Infinity)-(b.median??Infinity));
  else if($('terrain-sort').value==='high')matches.sort((a,b)=>(b.median??-Infinity)-(a.median??-Infinity));
  else matches.sort((a,b)=>a.village.localeCompare(b.village)||a.id-b.id);
  $('terrain-rows').replaceChildren(...matches.map(x=>row([x.village,x.block,fmt(x.p10),fmt(x.median),fmt(x.p90),fmt(x.pixels)])));
  $('terrain-count').textContent=matches.length+' of '+d.villages.length+' boundary records';
 }
 $('terrain-block').onchange=render;$('terrain-search').oninput=render;$('terrain-sort').onchange=render;
 $('terrain-export').onclick=()=>{
  const q=x=>'"'+String(x??'').replace(/"/g,'""')+'"';
  const keys=['id','village','block','village_code','pixels','coverage','p10','median','p90','min','max'];
  const lines=[keys.join(','),...d.villages.map(x=>keys.map(k=>q(x[k])).join(','))];
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='khagaria_village_elevation_Copernicus_DSM.csv';a.click();URL.revokeObjectURL(url);
 };
 $('terrain-show-map').onclick=()=>{$('terrain-layer').checked=true;$('terrain-layer').onchange();$('district-btn').onclick();};
 render();
}catch(e){console.error('Terrain browser:',e);$('terrain-count').textContent='Terrain table unavailable. Check browser console.';}
})();
