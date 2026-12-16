(function(){
"use strict";
const $=id=>document.getElementById(id);
try{
 const rows=JSON.parse($('daily-payload').textContent);
 const csv=JSON.parse($('daily-csv').textContent);
 const report=v=>v==='1'?'Danger reported':v==='0'?'No interval documented':'Unlabelled';
 function renderRows(){
  const y=$('data-year').value,m=$('data-month').value;
  const filtered=rows.filter(r=>r[0].startsWith(y+'-')&&(m==='all'||r[0].slice(5,7)===m));
  $('data-rows').replaceChildren(...filtered.map(r=>{
    const tr=document.createElement('tr');
    for(const v of [...r.slice(0,5),report(r[5])]){
     const td=document.createElement('td');td.textContent=v??'—';tr.append(td)
    }
    return tr
  }));
  $('data-status').textContent='Showing '+filtered.length+' daily records · '+y+(m==='all'?'':'-'+m);
 }
 $('data-year').addEventListener('change',renderRows);
 $('data-month').addEventListener('change',renderRows);
 document.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('[data-chart]').forEach(q=>{
    const active=q===b;q.setAttribute('aria-pressed',String(active));$('chart-'+q.dataset.chart).hidden=!active;
  })
 }));
 $('download-data').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='khagaria_kosi_daily_2010_2025.csv';a.click();URL.revokeObjectURL(url)
 });
 renderRows();
}catch(e){console.error('Data browser:',e);$('data-status').textContent='Interactive data browser could not start. Static sample is shown.';}
})();
