(function(){try{

const data=JSON.parse(document.getElementById("prediction-payload").textContent);
const $=id=>document.getElementById(id);
const percent=v=>v==null?"—":(100*v).toFixed(1)+"%";
const formatted=(v,units)=>v==null?"Not observed":v.toLocaleString("en-IN",{maximumFractionDigits:1})+" "+units;
const names={prior_baseline:"Prior baseline",seasonal_logistic:"Seasonal logistic",portable_logistic:"Logistic regression",portable_random_forest:"Randomized forest"};
let horizon="24", chosen="2024-10-01", graph={left:0,right:0,width:1};
function choice(){return data[horizon].dates.find(r=>r.date===chosen)||data[horizon].dates[0]}
function selectHorizon(h){
 if(!data[h])return;
 horizon=h;
 $("model-window").value=h;
 $("model-horizon").textContent=h+"-hour window · 153 held-out dates · 89 reported danger days";
 document.querySelectorAll("[data-horizon]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.horizon===h)));
 $("date-select").replaceChildren(...data[h].dates.map(r=>{const option=document.createElement("option");option.value=r.date;option.textContent=r.date;return option}));
 if(!data[h].dates.some(r=>r.date===chosen))chosen=data[h].dates[0].date;
 $("date-select").value=chosen;
 render();
}
function render(){
 const m=data[horizon], r=choice();
 $("score").textContent=percent(r.score);$("threshold").textContent="Locked threshold: "+percent(m.threshold);
 $("prediction").textContent=r.prediction?"Danger predicted":"No danger predicted";$("prediction").className="small "+(r.prediction?"yes":"no");
 $("issue").textContent="Issued for simulation: "+r.issue;
 $("actual").textContent=r.actual?"Danger reported":"No interval documented";$("actual").className="small "+(r.actual?"yes":"no");
 $("actualDate").textContent="Target date: "+r.date;
 $("model").textContent=names[m.model]||m.model;
 $("rain").textContent=formatted(r.rain,"mm");$("upstream").textContent=formatted(r.upstream_rain,"mm");
 $("discharge").textContent=formatted(r.discharge,"m³/s");$("dumri").textContent=formatted(r.dumri,"m³/s");
 $("cutoff").textContent="Latest input calendar date: "+r.cutoff+" (historical availability assumed).";
 $("accuracy").textContent=percent(m.test_accuracy);$("recall").textContent=percent(m.test_recall);$("f1").textContent=percent(m.test_f1);
 $("tp").textContent=m.test_tp;$("fn").textContent=m.test_fn;$("fp").textContent=m.test_fp;$("tn").textContent=m.test_tn;
 $("metrics").replaceChildren(...m.comparison.map(row=>{
   let tr=document.createElement("tr");if(row.selected)tr.className="selected";
   for(const value of [names[row.model]||row.model,percent(row.accuracy),percent(row.recall),percent(row.f1),percent(row.ap)]){
     const td=document.createElement("td");td.textContent=value;tr.append(td);
   }return tr;
 }));
 draw();
}
function draw(){
 const canvas=$("plot"), ctx=canvas.getContext("2d"), rect=canvas.getBoundingClientRect();
 if(rect.width<1)return;
 const w=rect.width,h=rect.height,dpr=Math.min(window.devicePixelRatio||1,2);
 canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.scale(dpr,dpr);
 const left=42,right=w-14,top=15,bottom=h-30,rows=data[horizon].dates,step=(right-left)/(rows.length-1);
 graph={left,right,width:rect.width};
 const px=i=>left+i*step,py=v=>bottom-(bottom-top)*v;
 // draw recorded danger intervals behind the score
 ctx.fillStyle="#f8e6e1";
 rows.forEach((r,i)=>{if(r.actual)ctx.fillRect(Math.max(left,px(i)-step/2),top,Math.min(right,px(i)+step/2)-Math.max(left,px(i)-step/2),bottom-top)});
 ctx.font="11px system-ui";ctx.fillStyle="#607487";ctx.textAlign="right";ctx.textBaseline="middle";
 [0,.25,.5,.75,1].forEach(v=>{const y=py(v);ctx.strokeStyle="#dce5ec";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();ctx.fillText(Math.round(v*100)+"%",left-7,y)});
 ctx.textAlign="center";ctx.textBaseline="top";
 rows.forEach((r,i)=>{if(i===0||r.date.endsWith("-01")){ctx.fillStyle="#607487";const label=new Date(r.date+"T12:00:00").toLocaleDateString("en-IN",{month:"short"});ctx.fillText(label,px(i),bottom+9)}});
 ctx.strokeStyle="#bd7b36";ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(left,py(data[horizon].threshold));ctx.lineTo(right,py(data[horizon].threshold));ctx.stroke();ctx.setLineDash([]);
 ctx.strokeStyle="#087e87";ctx.lineWidth=2;ctx.beginPath();rows.forEach((r,i)=>{if(i===0)ctx.moveTo(px(i),py(r.score));else ctx.lineTo(px(i),py(r.score))});ctx.stroke();
 const index=rows.findIndex(r=>r.date===chosen);if(index>=0){
 let x=px(index),y=py(rows[index].score);ctx.strokeStyle="#284257";ctx.lineWidth=1;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(x,y,5.5,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#087e87";ctx.lineWidth=2;ctx.stroke();}
}
document.querySelectorAll("[data-horizon]").forEach(b=>b.addEventListener("click",()=>selectHorizon(b.dataset.horizon)));
$("date-select").addEventListener("change",e=>{chosen=e.target.value;render()});
$("plot").addEventListener("click",e=>{const rows=data[horizon].dates,x=e.clientX-$("plot").getBoundingClientRect().left;
const i=Math.max(0,Math.min(rows.length-1,Math.round((x-graph.left)/(graph.right-graph.left)*(rows.length-1))));
chosen=rows[i].date;$("date-select").value=chosen;render()});
window.addEventListener("resize",draw);
$("export").addEventListener("click",()=>{
 const rows=data[horizon].dates;const keys=["issue","date","cutoff","score","prediction","actual","rain","upstream_rain","discharge","dumri"];
 const csv=[keys.join(","),...rows.map(r=>keys.map(k=>r[k]??"").join(","))].join("\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));const a=document.createElement("a");a.href=url;a.download="historical_"+horizon+"h_predictions.csv";a.click();URL.revokeObjectURL(url);
});
$("model-window").addEventListener("change",e=>selectHorizon(e.target.value));
selectHorizon(horizon);

}catch(error){console.error('Prediction explorer:',error);document.getElementById('prediction-status').textContent='Interactive prediction controls could not initialize. See browser console (F12).';document.getElementById('prediction-status').classList.add('error');}})();
