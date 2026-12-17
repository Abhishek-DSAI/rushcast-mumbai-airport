'use strict';
const $=id=>document.getElementById(id), $$=selector=>Array.from(document.querySelectorAll(selector));
const {parse,create,defaults,shift,hhmm}=Rush;
const num=n=>Math.round(n).toLocaleString('en-US');
const cap=(v,a,b)=>Math.min(b,Math.max(a,v));
const MINS=1440, dateFmt=(d,opts={weekday:'short',day:'numeric',month:'short',year:'numeric'})=>new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB',{...opts,timeZone:'UTC'});
const shortDate=d=>dateFmt(d,{weekday:'short',day:'numeric',month:'short'});
const ist=()=>new Date(Date.now()+330*60000).toISOString();
const today=()=>ist().slice(0,10);
const windowText=h=>hhmm(h*60)+'–'+hhmm((h+1)*60);
const wait=v=>v<.001?'0 min':v<1?'<1 min':v>=90?`${Math.floor(Math.round(v)/60)}h ${Math.round(v)%60}m`:`${num(v)} min`;
const sign=x=>`${x>0?'+':''}${x}%`;
const paths={
 plane:'M3 13l7-2 6-7c2-2 4-2 5-1s1 3-1 5l-7 6-2 7-2 1-1-7-5-2-2 2-1-1 2-4 1 3Z',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 upload:'M12 15V3m-5 5 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',
 calendar:'M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3zM3 10h18M7 3v4M17 3v4',
 users:'M13 8a3.6 3.6 0 1 1-7.2 0A3.6 3.6 0 1 1 13 8ZM2 20v-1a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v1M16 4.8a3.5 3.5 0 0 1 0 6.5m2.5 3.2a5 5 0 0 1 3.5 4.7v.8',
 rise:'M3 18l6-7 4 4 8-9M14 6h7v7',
 timer:'M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0M10 2h4M12 6V2m6 6 2-2m-8 4v4l3 1',
 leaf:'M5 18C-1 4 14 6 20 3c0 14-5 19-15 15ZM3 21l12-11',
 reset:'M4 4v6h6M4.4 9a8 8 0 1 1 .2 7',
 play:'M7 4.8Q7 3 8.5 4L20 11q1.5 1 0 2L8.5 20Q7 21 7 19.2Z',
 pause:'M6 4h4v16H6zM14 4h4v16h-4z',
 back:'M5 5v14M19 5 9 12l10 7Z',
 idea:'M9 17q0-1-2-3A7 7 0 1 1 17 14q-2 2-2 3H9ZM10 21h4',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5M12 8v.1',
 tune:'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m5 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0'
};
function icon(k,s=17){
 const fill=['play','pause','plane'].includes(k);
 return `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="${fill?.8:1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
}
$$('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon,e.matches('.badge,.brandIcon')?22:e.matches('#play,#rewind')?20:16));
const source=parse(inputs.schedule);
let model=create(inputs.months,source), options={...defaults},view='simulator', mode='flow';
const validDay=d=>d<model.min?model.min:d>model.max?model.max:d;
let date=validDay(shift(today(),1)),outStart=date,simulation,minute=0,playing=false,hoverMinute=null;
const kinds={snapshot:'Dated schedule',weekday:'Weekday average',imported:'Imported schedule'};
const $date=$('day');
$date.min=model.min;$date.max=model.max;
let following=false;
function setRange(el){el.style.setProperty('--pct',(el.value-el.min)/(el.max-el.min)*100+'%')}
function setTime(m){
 minute=cap(m,0,1439);
 $('scrub').value=Math.floor(minute);
 setRange($('scrub'));
 $('clockSim').textContent=hhmm(Math.floor(minute));
 $('timeCopy').textContent=hhmm(Math.floor(minute))+' IST';
 markPoint(hoverMinute??minute);
 const a=at(minute);
 $('activeRate').textContent=num(a.rate)+'/h';
 $('activeQueue').textContent=num(a.q);
 $('activeWait').textContent=wait(a.delay);
 const ratio=a.rate/simulation.capacity;
 $('nowNarrative').textContent=ratio>1?`Entry demand exceeds capacity by ${num(a.rate-simulation.capacity)} people per hour at this time. The queue is growing.`:
   a.q>.5?`Gates can clear ${num(simulation.capacity-a.rate)} more people per hour than are joining. The queue is shrinking.`:
   `Open gates can handle ${num(simulation.capacity)} people per hour. The current entry rate uses ${num(100*ratio)}% of that capacity.`;
 paintFlow(a);
}
function at(m){
 const slot=simulation.slots[Math.min(95,Math.floor(m/15))];
 const q=Math.max(0,slot.initial+(slot.entries-simulation.capacity/4)*(m%15)/15);
 return {rate:4*slot.entries,q,delay:q/simulation.capacity*60};
}
function dateControls(){
 $date.value=date;
 $('dateText').textContent=dateFmt(date);
 $('prevDay').disabled=date<=model.min;$('nextDay').disabled=date>=model.max;
 for(const [key,d] of [['today',today()],['tomorrow',shift(today(),1)]]){
   $(key).setAttribute('aria-pressed',date===d);$(key).disabled=d!==validDay(d);
 }
}
function follow(active){
 following=active;
 $('follow').setAttribute('aria-pressed',active);
 $('statusTime').textContent=active?'IST now':'Simulated';
}
function followNow(){
 const d=today();
 if(validDay(d)!==d){follow(false);return}
 changeDate(d);follow(true);clock();
}
function clock(){
 const istNow=ist();
 $('now').textContent=istNow.slice(11,19);
 if($('now').dataset.date!==istNow.slice(0,10)){
   $('now').dataset.date=istNow.slice(0,10);dateControls();
   $('follow').disabled=validDay(today())!==today();
 }
 if(following&&view==='simulator'){
   if(date!==today()){followNow();return}
   const current=+istNow.slice(11,13)*60 + +istNow.slice(14,16);
   if(current!==minute)setTime(current);
 }
}
clock();setInterval(clock,1000);
const presets={base:{...defaults},busy:{...defaults,demand:8},short:{...defaults,gates:23}};
function paintControls(){
 for(const id of Object.keys(defaults)){
   $(id).value=options[id];setRange($(id));
   $(id+'Val').textContent=id==='demand'?sign(options[id]):id==='share'?options[id]+'%':options[id];
 }
 $$('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',Object.keys(defaults).every(k=>options[k]===presets[b.dataset.preset][k])));
}
function metrics(){
 const r=simulation;
 $('dailyPax').textContent=num(r.total);
 $('paxDetail').textContent=`${num(r.departures)} departing`;
 $('peakTime').textContent=windowText(r.peakHour);
 $('peakDetail').textContent=num(r.hours[r.peakHour])+' entering';
 $('maxWait').textContent=wait(r.maxWait);
 $('waitDetail').textContent=r.maxWait>.001?`At ${hhmm(r.peakWait*15)} IST`:'No queue projected';
 $('quiet').textContent=windowText(r.quietHour);
 $('quietDetail').textContent='Between 06:00 and 22:00';
 const delta=r.gatesNeeded-options.gates;
 $('adviceText').parentElement.classList.toggle('warning',delta>0);
 const headline=delta>0?`Add ${delta} gate${delta>1?'s':''} to meet the target`:'Within the 10-minute target';
 const detail=r.overload?'Demand exceeds all-day capacity. The backlog can grow across days.':
    `At ${options.rate} passengers per gate per hour, ${r.gatesNeeded} gates ${delta>0?'would keep':'are enough to keep'} waits under 10 minutes.`;
 $('adviceText').innerHTML=`<b>${headline}</b>${detail}`;
 const mix=new Set([-1,0,1].map(n=>model.day(shift(date,n))?.kind||'boundary'));
 $('basis').textContent=`${kinds[r.kind]} based on ${r.flightCount} departures. ${mix.size>1?'Adjacent days use different inputs. ':''}Passenger counts and waits are simulated. No live sensor feed.`;
 $('laneCaption').textContent=`${options.gates} gates open`;
}
function changeDate(d){
 if(!d || d!==validDay(d)){dateControls();return}
 date=d;setPlaying(false);hoverMinute=null;refresh(true);
}
function refresh(jump=false){
 simulation=model.run(date,options);dateControls();paintControls();metrics();
 if(jump)minute=simulation.peak*15;
 drawChart();setTime(minute);renderWeek();
 if(view==='outlook')renderOutlook();
}
$('prevDay').onclick=()=>changeDate(shift(date,-1));
$('nextDay').onclick=()=>changeDate(shift(date,1));
$('today').onclick=followNow;
$('follow').onclick=()=>{if(following)follow(false);else followNow()};
$('tomorrow').onclick=()=>changeDate(shift(today(),1));
$date.onchange=()=>changeDate($date.value);
$date.onclick=()=>{try{$date.showPicker()}catch{}};
for(const k of Object.keys(defaults))$(k).oninput=()=>{options[k]=+$(k).value;refresh()};
$$('[data-preset]').forEach(el=>el.onclick=()=>{options={...presets[el.dataset.preset]};refresh()});
$('reset').onclick=()=>{options={...defaults};setPlaying(false);refresh(true)};
$('scrub').oninput=()=>{setPlaying(false);hoverMinute=null;setTime(+$('scrub').value)};
$('goPeak').onclick=()=>{setPlaying(false);setTime(simulation.peakWait*15)};
$('rewind').onclick=()=>{setPlaying(false);setTime(0)};
let prevFrame=0;
function setPlaying(on){
 follow(false);
 playing=on;prevFrame=performance.now();
 $('play').innerHTML=icon(on?'pause':'play',20);
 $('play').title=on?'Pause simulation':'Play day';
 $('play').setAttribute('aria-label',$('play').title);
}
$('play').onclick=()=>{if(minute>=1439&&!playing)setTime(0);setPlaying(!playing)};
let lastDraw=0;
function tick(t){
 if(playing&&view==='simulator'&&t-lastDraw>35){
   const next=minute+Math.min(.3,(t-prevFrame)/1000)*(+$('speed').value);
   prevFrame=t;lastDraw=t;
   setTime(next);
   if(next>=1439)setPlaying(false);
 }
 requestAnimationFrame(tick);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlaying(false)});
let geo;
function drawChart(){
 const wrap=$('graph'),w=wrap.clientWidth,h=wrap.clientHeight;
 if(!w||!h)return;
 const flow=mode==='flow',limit=flow?simulation.capacity:10;
 const vals=simulation.slots.map(s=>flow?4*s.entries:s.initial*60/simulation.capacity);
 vals.push(flow?vals.at(-1):simulation.slots.at(-1).wait);
 const height=Math.max(limit,...vals);
 const unit=flow?height<=5000?1000:height<=10000?2000:3000:height<=20?5:height<=50?10:height<=150?30:height<=300?60:height<=600?120:height<=1200?300:600;
 const top=Math.max(flow?4000:15,Math.ceil(height*1.03/unit)*unit),mini=w<500;
 const L=mini?39:51,R=w-(mini?17:22),T=31,B=h-30;
 const x=m=>L+(R-L)*m/MINS, y=v=>B-(B-T)*v/top;
 geo={x,y,L,R,T,B,w,h,vals,flow};
 const line=(x1,y1,x2,y2,color,dash='')=>`<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${color}" stroke-dasharray="${dash}" stroke-width="${dash?1.6:1}"/>`;
 const text=(x,y,val,anchor='middle')=>`<text x="${x}" y="${y}" fill="#64748a" font-size="${mini?10.5:12}" text-anchor="${anchor}">${val}</text>`;
 let svg=`<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#437aff" stop-opacity=".31"/><stop offset="100%" stop-color="#437aff" stop-opacity=".025"/></linearGradient></defs>`;
 for(let v=0;v<=top;v+=unit)svg+=line(L,y(v),R,y(v),'#e5eaf2')+text(L-9,y(v)+4,mini&&v>=1000?(v/1000)+'k':num(v),'end');
 for(let i=0;i<=24;i+=mini?6:3)svg+=text(x(i*60),B+21,hhmm(i*60));
 // Straight connections between 15-minute readings keep extrema visible.
 const path=vals.map((v,i)=>`${i?'L':'M'}${x(i*15).toFixed(2)} ${y(v).toFixed(2)}`).join(' ');
 svg+=`<path d="${path} L${R} ${B} H${L}Z" fill="url(#shade)"/>`;
 svg+=line(L,y(limit),R,y(limit),'#f17239','6 5');
 svg+=`<path d="${path}" stroke="#245bdb" stroke-width="2.75" stroke-linejoin="round" fill="none"/>`;
 $('curve').setAttribute('viewBox',`0 0 ${w} ${h}`);
 $('curve').innerHTML=svg;
 $('measure').textContent=flow?'Entries per hour':'Wait in minutes';
 $('threshold').textContent=flow?`Capacity ${num(limit)}/h`:'10-minute target';
 $('curve').setAttribute('aria-label',flow?'Estimated gate demand expressed as an hourly rate, sampled every 15 minutes.':'Estimated queue wait in minutes, sampled every 15 minutes.');
 markPoint(hoverMinute??minute);
}
function markPoint(m){
 if(!geo||view!=='simulator')return;
 const {x,y,B,w,vals,flow}=geo;
 const i=Math.min(95,Math.floor(m/15)),v=vals[i]+(vals[i+1]-vals[i])*(m%15)/15;
 const point=$('point'),tag=$('labelPoint');
 const py=y(v),px=x(m);
 point.style.left=px+'px';point.style.top=py+'px';point.style.height=(B-py)+'px';
 const sample=at(m);
 tag.innerHTML=`${hhmm(Math.floor(m))} <b>${flow?num(sample.rate)+'/h':wait(sample.delay)}</b>`;
 tag.style.left=cap(px-tag.offsetWidth/2,0,w-tag.offsetWidth)+'px';
 tag.style.top=Math.max(0,py-42)+'px';
}
function chartTime(event){
 const b=$('graph').getBoundingClientRect();
 return cap(Math.round((event.clientX-b.left-geo.L)/(geo.R-geo.L)*96)*15,0,1439);
}
$('graph').onpointermove=e=>{if(e.pointerType==='mouse'){hoverMinute=chartTime(e);markPoint(hoverMinute)}};
$('graph').onpointerleave=()=>{hoverMinute=null;markPoint(minute)};
$('graph').onclick=e=>{setPlaying(false);hoverMinute=null;setTime(chartTime(e))};
$$('[data-mode]').forEach(b=>b.onclick=()=>{
 mode=b.dataset.mode;
 $$('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',x===b));drawChart();
});
function paintFlow(a){
 const canvas=$('flowCanvas'),ctx=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return;
 const dpr=Math.min(2,window.devicePixelRatio||1);
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
 }
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const lanes=5,gate=w*.72,step=h/lanes;
 function dot(x,y,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill()}
 const pressure=Math.min(1,a.rate/simulation.capacity);
 const backlog=Math.min(1,Math.sqrt(a.q/(simulation.capacity/3)));
 const n=Math.floor(backlog*w*.43/10);
 for(let l=0;l<lanes;l++){
   const y=step*(l+.5);
   ctx.fillStyle='#e5ebf4';ctx.fillRect(0,y,w,1);
   ctx.fillStyle='#1b3d62';ctx.fillRect(gate-2,y-9,5,18);
   ctx.fillStyle='#13a984';ctx.fillRect(gate+6,y-5,2.5,10);
   const off=minute/9+l*.27;
   const stride=cap(34-pressure*18,14,35);
   for(let x=off*stride%stride;x<gate-14-10*n;x+=stride)dot(x,y,3.15,'#5384e8');
   for(let j=0;j<n;j++)dot(gate-12-10*j,y,3.45,'#f57037');
   for(let x=gate+16+(off*stride%stride);x<w-2;x+=stride)dot(x,y,3.2,'#18a080');
 }
}

function forecastRange(start,n){
 const rows=[];
 for(let j=0;j<n;j++){
   const d=shift(start,j);if(d>model.max)break;
   rows.push(model.run(d,options));
 }
 return rows;
}
function renderWeek(){
 const week=forecastRange(date,7);
 $('weekStrip').innerHTML=week.map(r=>`<button data-day="${r.date}" aria-pressed="${r.date===date}">
 <span>${shortDate(r.date)}</span><strong>${num(r.total)}</strong><small class="${r.maxWait>10?'warn':'ok'}">${wait(r.maxWait)} peak</small></button>`).join('');
 $('weekStrip').previousElementSibling.querySelector('h2').textContent=week.length===7?'Seven-day forecast':'Through December 2027';
}
function outlookRows(){
 const rows=forecastRange(outStart,30);
 const key=$('sort').value;
 if(key==='volume')rows.sort((a,b)=>b.total-a.total);
 if(key==='delay')rows.sort((a,b)=>b.maxWait-a.maxWait);
 if(key==='calm')rows.sort((a,b)=>a.maxWait-b.maxWait);
 return rows;
}
function renderOutlook(){
 const rows=outlookRows();
 const peak=rows.reduce((a,b)=>b.total>a.total?b:a),low=rows.reduce((a,b)=>b.total<a.total?b:a);
 const waitIssues=rows.filter(r=>r.maxWait>10).length;
 $('config').textContent=`${sign(options.demand)} change in demand, ${options.gates} gates, ${options.rate} passengers per gate per hour. ${options.share}% of departing passengers use entry gates.`;
 $('outlookPeriod').textContent=dateFmt(outStart,{day:'numeric',month:'short',year:'numeric'})+' – '+dateFmt(shift(outStart,rows.length-1),{day:'numeric',month:'short',year:'numeric'});
 $('earlier').disabled=outStart===model.min;
 $('later').disabled=shift(outStart,30)>model.max;
 $('outToday').disabled=validDay(today())!==today();
 $('takeaways').innerHTML=`<div><span>Most passengers</span><b>${shortDate(peak.date)} &nbsp; ${num(peak.total)}</b></div><div><span>Fewest passengers</span><b>${shortDate(low.date)} &nbsp; ${num(low.total)}</b></div><div><span>Peak wait above 10 minutes</span><b>${waitIssues} of ${rows.length} days</b></div>`;
 $('dayTable').innerHTML=rows.map(r=>`<tr data-day="${r.date}"><td><button>${shortDate(r.date)}</button></td><td>${num(r.total)}</td>
 <td>${windowText(r.peakHour)}</td><td class="${r.maxWait>10?'warn':'ok'}">${wait(r.maxWait)}</td>
 <td>${r.gatesNeeded}</td><td>${kinds[r.kind]}</td><td>${icon('right',15)}</td></tr>`).join('');
}
function openView(next,changeHash=true){
 if(!['simulator','outlook','method'].includes(next))next='simulator';
 setPlaying(false);view=next;
 for(const id of ['simulator','outlook','method'])$(id).hidden=id!==view;
 $$('nav button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.page===next));
 if(view==='outlook'){outStart=date;renderOutlook()}
 if(view==='simulator'){refresh()}
 $('export').title=view==='outlook'?'Export the current outlook':'Export the selected day in 15-minute intervals';
 if(changeHash&&location.hash!=='#/'+next)location.hash='/'+next;
 window.scrollTo({top:0,behavior:'instant'});
}
$('sort').onchange=renderOutlook;
$('earlier').onclick=()=>{outStart=validDay(shift(outStart,-30));renderOutlook()};
$('later').onclick=()=>{outStart=validDay(shift(outStart,30));renderOutlook()};
$('outToday').onclick=()=>{outStart=validDay(today());renderOutlook()};
$('adjust').onclick=()=>{openView('simulator');$('demand').focus()};
document.addEventListener('click',e=>{
 const trigger=e.target.closest('[data-page]'), cell=e.target.closest('[data-day]');
 if(trigger)openView(trigger.dataset.page);
 if(cell){
   date=cell.dataset.day;minute=0;
   if(view!=='simulator')openView('simulator');
   changeDate(date);window.scrollTo({top:0,behavior:'instant'});
 }
});
const currentPage=()=>location.hash.replace(/^#\/?/,'');
window.addEventListener('hashchange',()=>{if(currentPage()!==view)openView(currentPage(),false)});
function save(name,csv){
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
 link.download=name;document.body.appendChild(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}
$('export').onclick=()=>{
 const daily=view!=='outlook';
 const cfg=[options.demand,options.gates,options.rate,options.share];
 const r=simulation;
 const common='date,schedule,demand_change_pct,gates,people_per_gate_hour,entry_share_pct,airport_passengers,departing_passengers';
 const header=daily?`${common},interval_start_ist,domestic_entries,international_entries,served,end_queue,end_wait_minutes,capacity_per_hour`:
    `${common},entry_peak_ist,quiet_daytime_hour_ist,max_wait_minutes,gates_for_10min_target`;
 const n=x=>x.toFixed(3);
 const rows=daily?r.slots.map(s=>[date,r.kind,...cfg,r.total,r.departures,hhmm(s.i*15),n(s.domestic),n(s.international),n(s.served),n(s.queue),n(s.wait),r.capacity]):
   outlookRows().map(v=>[v.date,v.kind,...cfg,v.total,v.departures,hhmm(v.peakHour*60),hhmm(v.quietHour*60),n(v.maxWait),v.gatesNeeded]);
 save(`BOM_${daily?date:outStart+'_outlook'}_simulation.csv`,[header,...rows.map(r=>r.join(','))].join('\r\n'));
};
$('template').onclick=()=>save('BOM_departures_template.csv',inputs.schedule);
$('browse').onclick=()=>$('upload').click();
function message(text,err=false){
 $('uploadResult').textContent=text;
 $('uploadResult').className=err?'warn':'ok';
}
$('upload').onchange=async e=>{
 const file=e.target.files?.[0];
 if(!file)return;
 try{
   if(file.size>3000000)throw Error('Use a file smaller than 3 MB.');
   const imported=parse(await file.text());
   const custom=create(inputs.months,source,imported);
   const days=Object.keys(imported).sort();
   model=custom;date=days[0];refresh(true);
   message(`Imported ${days.length} day${days.length>1?'s':''}. The simulator now opens on ${dateFmt(date)}.`);
   $('clear').hidden=false;
 }catch(err){message(err.message+' The previous schedule is still active.',true)}
 finally{e.target.value=''}
};
$('clear').onclick=()=>{model=create(inputs.months,source);refresh(true);message('Original schedules restored.');$('clear').hidden=true};
function resize(){
 if(view==='simulator'&&simulation){drawChart();setTime(minute)}
}
window.addEventListener('resize',resize);
if(window.ResizeObserver){const observer=new ResizeObserver(resize);observer.observe($('graph'))}
refresh(true);
openView(currentPage()||'simulator',false);
requestAnimationFrame(tick);
