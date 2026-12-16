(function(){
'use strict';
const $=id=>document.getElementById(id),pct=x=>(x*100).toFixed(2)+'%',pp=x=>(x*100).toFixed(2),node=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e};
try{
const data=JSON.parse($('village-model-payload').textContent),models=Object.keys(data.models),blocks=Object.keys(data.tests.strict.blocks);
const addOption=(el,value,label)=>{const o=node('option',label);o.value=value;el.append(o)};
models.forEach(m=>addOption($('vm-model'),m,data.models[m]));$('vm-model').value=data.winner;
blocks.forEach(b=>addOption($('vm-block'),b,b));$('vm-protocol').value='strict';
const makeRow=values=>{const tr=node('tr');values.forEach(v=>tr.append(node('td',v)));return tr};
let visible=[],activeModel=data.winner;
function chart(){
 const c=$('vm-scatter'),w=Math.max(260,c.getBoundingClientRect().width),h=340,dpr=Math.min(2,window.devicePixelRatio||1);
 c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);const ctx=c.getContext('2d');if(!ctx)return;
 ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
 const x0=55,x1=w-22,y0=24,y1=h-52,xx=v=>x0+(x1-x0)*v,yy=v=>y1-(y1-y0)*v;
 ctx.font='11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
 for(let i=0;i<=4;i++){const v=i/4;ctx.strokeStyle='#dce5e9';ctx.beginPath();ctx.moveTo(xx(v),y0);ctx.lineTo(xx(v),y1);ctx.moveTo(x0,yy(v));ctx.lineTo(x1,yy(v));ctx.stroke();ctx.fillStyle='#546779';ctx.fillText((v*100)+'%',xx(v),y1+14);ctx.textAlign='right';ctx.fillText((v*100)+'%',x0-6,yy(v));ctx.textAlign='center'}
 ctx.strokeStyle='#7f98a9';ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(x0,y1);ctx.lineTo(x1,y0);ctx.stroke();ctx.setLineDash([]);
 ctx.fillStyle='rgba(16,111,132,0.42)';for(const r of visible){ctx.beginPath();ctx.arc(xx(r.actual),yy(r.predictions[activeModel]),3,0,Math.PI*2);ctx.fill()}
 ctx.fillStyle='#304657';ctx.fillText('Observed cell share', (x0+x1)/2,h-12);ctx.save();ctx.translate(12,(y0+y1)/2);ctx.rotate(-Math.PI/2);ctx.fillText('Model estimate',0,0);ctx.restore();
 if(!visible.length){ctx.fillText('No matching village records',(x0+x1)/2,(y0+y1)/2)}
}
function render(){
 const protocol=$('vm-protocol').value,trial=data.tests[protocol],m=$('vm-model').value;
 activeModel=m;
 $('vm-comparison').replaceChildren(...models.map(key=>{const r=makeRow([data.models[key]+(key===data.winner?' (selected)':''),pp(data.validation[key].mae),pp(trial.metrics[key].mae),pp(trial.metrics[key].rmse)]);if(key===m)r.classList.add('vm-selected');return r}));
 $('vm-protocol-note').textContent=protocol==='strict'?'Each target block and the entire 2014 event are excluded from its training data. Other nearby blocks may still share spatial patterns.':'2014 is held out, but the same villages occur in training. This is a temporal-only diagnostic, not geographic generalization.';
 $('vm-block-errors').replaceChildren(...blocks.map(b=>{let metric=trial.blocks[b][m],r=node('div'),t=node('div'),f=node('div');r.classList.add('vm-bar-row');t.classList.add('vm-bar-track');f.classList.add('vm-bar-fill');f.style.width=(metric.mae*100)+'%';t.append(f);r.append(node('span',b),t,node('b',pp(metric.mae)+' pp'));return r}));
 $('vm-min20').textContent='Supplemental subset with ≥20 usable cells: '+trial.min20[m].n+' records · MAE '+pp(trial.min20[m].mae)+' pp. Bars show error on a 0–100 pp scale.';
 const block=$('vm-block').value,query=$('vm-search').value.trim().toLowerCase();
 visible=trial.rows.filter(r=>(!block||r.block===block)&&(!query||r.village.toLowerCase().includes(query)));
 $('vm-rows').replaceChildren(...visible.map(r=>makeRow([r.village,r.block,r.detected+' / '+r.usable,pct(r.actual),pct(r.predictions[m]),pp(Math.abs(r.actual-r.predictions[m]))])));
 let n=visible.length,mae=n?visible.reduce((a,r)=>a+Math.abs(r.predictions[m]-r.actual),0)/n:null;
 $('vm-summary').textContent=n+' matching records'+(n?' · subset MAE '+pp(mae)+' pp':'')+' · '+data.models[m];
 chart();
}
for(const id of ['vm-protocol','vm-model','vm-block'])$(id).addEventListener('change',render);
$('vm-search').addEventListener('input',render);
$('vm-reset').addEventListener('click',()=>{$('vm-block').value='';$('vm-search').value='';render()});
window.addEventListener('resize',chart);render();
}catch(e){$('vm-summary').textContent='Validation data could not load. Check that all update files are present; the CSV is available above.';console.error('Village validation',e)}
})();
