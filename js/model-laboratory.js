(function(){
"use strict";
const $=id=>document.getElementById(id);
try{
 const p=JSON.parse($('scenario-payload').textContent),c=p.columns, names={portable_random_forest:'Randomized forest (80 trees)',portable_logistic:'Logistic regression'};
 const sliders=['scenario-local','scenario-upstream','scenario-flow'];
 const percent=x=>(x*100).toFixed(2)+'%';
 const format=x=>x==null?'—':Number(x).toLocaleString('en-IN',{maximumFractionDigits:3});
 let last=null;
 function evaluate(model, raw){
  const v=[];
  model.transformer.forEach((s,i)=>{
   const x=raw[i], missing=x===null;
   v.push(((missing?s.median:x)-s.mean)/s.scale);
   if(s.add_missing_indicator)v.push(missing?1:0);
  });
  const tree=(t)=>{while(!Object.prototype.hasOwnProperty.call(t,'probability'))t=v[t.feature]<=t.cut?t.left:t.right;return t.probability};
  if(model.model.kind==='randomized_forest')return model.model.trees.reduce((sum,t)=>sum+tree(t),0)/model.model.trees.length;
  if(model.model.kind==='logistic'){
   const z=model.model.weights.reduce((sum,w,i)=>sum+w*v[i],model.model.bias);
   return 1/(1+Math.exp(-Math.max(-60,Math.min(60,z))));
  }
  if(model.model.kind==='prior')return model.model.probability;
  throw new Error('Unsupported model');
 }
 function labelScore(score,cut){return score>=cut?'Above model threshold':'Below model threshold'}
 function getCurrent(){const h=$('scenario-hour').value, spec=p.horizons[h], date=$('scenario-date').value,row=spec.rows.find(r=>r.date===date);return {h,spec,row};}
 function modified(row){
  const factors=sliders.map(id=>Number($(id).value)/100);
  return row.values.map((x,i)=>{
   if(x===null)return null;
   const f=c[i];
   if(f.startsWith('khagaria_rain_'))return x*factors[0];
   if(/^(chatara_nepal|upper_kosi_sample|western_kosi_sample)_rain_/.test(f))return x*factors[1];
   if(f.includes('_q_')&&f.endsWith('_m3s'))return x*factors[2];
   return x;
  });
 }
 const outOfRange=(value,b)=>value!==null&&b[0]!==null&&(value<b[0]-1e-9||value>b[1]+1e-9);
 function markDirty(){
  for(const id of sliders)$(id+'-val').textContent=$(id).value+'%';
  if(last){$('scenario-status').textContent='Inputs changed. Select Run trained model to update the experimental result.';$('scenario-status').className='status';$('scenario-export').disabled=true;last=null;}
 }
 function run(){
  const {h,spec,row}=getCurrent();
  if(!row)throw new Error('Archived input row not found');
  const raw=row.values, changed=modified(row), cut=spec.model.threshold;
  const baseline=evaluate(spec.model,raw), score=evaluate(spec.model,changed);
  if(Math.abs(baseline-row.saved)>1e-8)throw new Error('Model replay did not match saved prediction');
  $('scenario-source').textContent='Historical issue: '+row.issue+' · latest input date: '+row.cutoff;
  $('scenario-model').textContent=names[spec.model.model_name]+' · '+h+'-hour window';
  $('scenario-base').textContent=percent(baseline);$('scenario-score').textContent=percent(score);
  $('scenario-base-class').textContent=labelScore(baseline,cut);$('scenario-score-class').textContent=labelScore(score,cut);
  $('scenario-base-bar').style.width=(baseline*100)+'%';$('scenario-score-bar').style.width=(score*100)+'%';
  $('scenario-base-cut').style.left=(cut*100)+'%';$('scenario-score-cut').style.left=(cut*100)+'%';
  $('scenario-decision').textContent='Original validation threshold: '+percent(cut)+' · score is not a calibrated probability.';
  const delta=(score-baseline)*100;
  $('scenario-delta').textContent=(delta>0?'+':'')+delta.toFixed(2)+' percentage points';
  $('scenario-label').textContent=row.label===1?'Danger reported':'No interval documented';
  $('scenario-missing').textContent=String(raw.filter(v=>v===null).length);
  let originalOutside=0,scenarioOutside=0;
  const rows=c.map((feature,i)=>{
   const b=spec.bounds[i], outside=outOfRange(changed[i],b);
   originalOutside+=outOfRange(raw[i],b)?1:0;scenarioOutside+=outside?1:0;
   const tr=document.createElement('tr');if(outside)tr.className='range-out';
   for(const v of [feature,format(raw[i]),format(changed[i]),format(b[0]),format(b[1])]){const td=document.createElement('td');td.textContent=v;tr.append(td)}
   return tr;
  });
  $('scenario-features').replaceChildren(...rows);
  $('scenario-range').textContent=originalOutside+' → '+scenarioOutside;
  $('scenario-status').textContent=scenarioOutside?'Experiment calculated. Some inputs are outside the training ranges; interpretation is especially uncertain.':'Experiment calculated. Original score matches the archived model result.';
  $('scenario-status').className='status'+(scenarioOutside?' scenario-status-warn':'');
  last={h,row,spec,raw,changed,baseline,score};$('scenario-export').disabled=false;
 }
 function resetSliders(){sliders.forEach(id=>{$(id).value='100';$(id+'-val').textContent='100%'})}
 function populateDates(date){
  const spec=p.horizons[$('scenario-hour').value];
  $('scenario-date').replaceChildren(...spec.rows.map(r=>{const e=document.createElement('option');e.value=r.date;e.textContent=r.date;return e}));
  $('scenario-date').value=spec.rows.some(r=>r.date===date)?date:spec.rows[0].date;
 }
 $('scenario-hour').addEventListener('change',()=>{const date=$('scenario-date').value;populateDates(date);resetSliders();run()});
 $('scenario-date').addEventListener('change',()=>{resetSliders();run()});
 sliders.forEach(id=>$(id).addEventListener('input',markDirty));
 $('scenario-run').addEventListener('click',run);
 $('scenario-reset').addEventListener('click',()=>{resetSliders();run()});
 $('scenario-export').addEventListener('click',()=>{
  if(!last)return;
  const {h,row,spec,raw,changed,baseline,score}=last;
  const q=x=>'"'+String(x??'').replace(/"/g,'""')+'"';
  const columns=['target_date','issue_date','latest_input_date','horizon_hours','model','original_score','experimental_score','threshold','local_rain_multiplier','upstream_rain_multiplier','discharge_multiplier','feature','archived_value','experimental_value','training_min','training_max','note'];
  const csv=[columns.map(q).join(','),...c.map((name,i)=>[row.date,row.issue,row.cutoff,h,spec.model.model_name,baseline,score,spec.model.threshold,...sliders.map(id=>Number($(id).value)/100),name,raw[i],changed[i],...spec.bounds[i],'Hypothetical sensitivity experiment; not a live forecast'].map(q).join(','))].join('\n');
  const a=document.createElement('a');const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.href=u;a.download='Kosi_experiment_'+h+'h_'+row.date+'.csv';a.click();URL.revokeObjectURL(u);
 });
 $('scenario-hour').value='24';populateDates('2024-10-01');resetSliders();run();
}catch(error){
 console.error('What-if model laboratory:',error);
 $('scenario-status').textContent='Model laboratory could not initialize. Open browser console (F12) for details.';
 $('scenario-run').disabled=true;$('scenario-export').disabled=true;
}
})();
