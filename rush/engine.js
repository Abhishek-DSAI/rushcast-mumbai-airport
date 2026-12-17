/* Mumbai departure simulation. Local calendar days use India Standard Time.
   UTC operations below only advance date labels, so the host zone is immaterial. */
'use strict';
const Rush=(()=>{
 const defaults={demand:0, gates:26, rate:140, share:90};
 const sum=a=>a.reduce((s,b)=>s+b,0);
 const dayOfWeek=d=>new Date(d+'T00:00:00Z').getUTCDay();
 const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
 const header='date,time,domestic,international';
 const hhmm=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 function parse(csv){
   if(typeof csv!=='string'||csv.length>3000000) throw Error('Use a CSV file smaller than 3 MB.');
   const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
   if(lines.shift()?.trim()!==header||!lines.length)throw Error('Use the columns '+header+' and include at least one complete day.');
   const data={};
   lines.forEach((row,n)=>{
     const cells=row.split(',').map(c=>c.trim());
     const [date,time,dom,intl]=cells;
     const fail=msg=>{throw Error(`Line ${n+2}. ${msg}`)};
     if(cells.length!==4||!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)||shift(date,0)!==date)fail('Use a valid YYYY-MM-DD date.');
     if(!/^([01]\d|2[0-3]):(00|15|30|45)$/.test(time))fail('Use a 15-minute time, for example 06:15.');
     if(![dom,intl].every(v=>/^\d{1,3}$/.test(v)&&Number(v)<=100))fail('Enter whole counts between 0 and 100 flights per segment per interval.');
     const i=+time.slice(0,2)*4+ +time.slice(3)/15;
     if(!data[date])data[date]=Array(96).fill(null);
     if(data[date][i]) fail('Duplicate time for '+date+'.');
     data[date][i]=[+dom,+intl];
   });
   for(const [d,slots] of Object.entries(data)){
     if(slots.includes(null))throw Error('Include all 96 time slots for '+d+', including zeros.');
     if(slots.every(([a,b])=>a+b===0))throw Error('No flights on '+d+'. Check the file.');
   }
   return data;
 }
 // Largest remainder rounds segment allocations without violating monthly totals.
 function allocate(total, weights){
   const den=sum(weights);
   if(!(den>0)) throw Error('Monthly weights must include flights in both segments.');
   const raw=weights.map(v=>v/den*total);
   const out=raw.map(Math.floor);
   const byRem=raw.map((v,i)=>[v-out[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
   const remainder=total-sum(out);
   for(let j=0;j<remainder;j++)out[byRem[j][1]]++;
   return out;
 }
 function create(monthly,schedule,overrides={}){
   const min=monthly[0].month+'-01',end=monthly.at(-1).month;
   const max=shift(new Date(Date.UTC(+end.slice(0,4),+end.slice(5),1)).toISOString().slice(0,10),-1);
   const dates=Object.keys(schedule);
   const weekly=Array.from({length:7},(_,w)=>{
     const days=dates.filter(d=>dayOfWeek(d)===w);
     if(!days.length)throw Error('Missing reference weekday');
     return Array.from({length:96},(_,i)=>[0,1].map(s=>sum(days.map(d=>schedule[d][i][s]))/days.length));
   });
   const index=new Map();
   const profile=d=>overrides[d]||schedule[d]||weekly[dayOfWeek(d)];
   for(const d of Object.keys(overrides)) if(d<min||d>max)throw Error(`Use dates from ${min} through ${max}.`);
   for(const month of monthly){
     const keys=[];
     for(let date=month.month+'-01';date.startsWith(month.month);date=shift(date,1))keys.push(date);
     const [dom,intl]=[0,1].map(s=>allocate(s?month.international:month.domestic,keys.map(d=>sum(profile(d).map(x=>x[s])))));
     keys.forEach((date,i)=>{
       index.set(date,{date,domestic:dom[i],international:intl[i],total:dom[i]+intl[i],
         kind:overrides[date]?'imported':schedule[date]?'snapshot':'weekday'});
     });
   }
   const day=d=>index.get(d);
   // Only for adjacent days beyond the monthly horizon. Hold the edge month's
   // volume constant at its average day, preserving the neighbouring weekday shape.
   function boundary(d){
     if(day(d))return day(d);
     const edge=d<min?monthly[0]:monthly.at(-1);
     const n=new Date(Date.UTC(+edge.month.slice(0,4),+edge.month.slice(5),0)).getUTCDate();
     return {domestic:edge.domestic/n,international:edge.international/n};
   }
   // Shift departing passengers to a terminal-entry time. A 45-minute spread
   // around 2h domestic and 4h international is illustrative. Limit support to
   // 15–345 minutes before takeoff. Tomorrow's early flights contribute today.
   const shares=[19.88/39.52,8.04/15.60];
   const kernels=[8,16].map(center=>{
     const weights=Array.from({length:23},(_,i)=>Math.exp(-.5*((i+1-center)/3)**2));
     return weights.map(w=>w/sum(weights));
   });
   const planCache=new Map();
   function plan(d){
     if(planCache.has(d))return planCache.get(d);
     const entries=Array(96).fill(0), segments=[Array(96).fill(0),Array(96).fill(0)];
     let departures=0;
     for(let offset=0;offset<=1;offset++){
       const date=shift(d,offset);
       const times=profile(date),vol=boundary(date);
       for(const s of [0,1]){
         const flights=sum(times.map(row=>row[s]));
         if(flights===0) continue;
         const count=shares[s]*(s?vol.international:vol.domestic);
         if(!offset) departures+=count;
         times.forEach((row,j)=>{
           if(row[s]===0||j+offset*96>=119)return;
           const people=count*row[s]/flights;
           kernels[s].forEach((w,k)=>{
             const slot=j+offset*96-1-k;
             if(slot>=0&&slot<96){segments[s][slot]+=people*w;entries[slot]+=people*w}
           });
         });
       }
     }
     const p={entries,departures,segments};
     planCache.set(d,p);return p;
   }
   function run(d,options={}){
     const record=day(d);
     if(!record) throw Error(`Choose a date between ${min} and ${max}.`);
     const {demand,gates,rate,share}={...defaults,...options};
     if(![demand,gates,rate,share].every(Number.isFinite)||demand<=-100||!Number.isInteger(gates)||gates<1||rate<=0||share<0||share>100)throw Error('Invalid scenario settings');
     const p=plan(d),yesterday=plan(shift(d,-1));
     const mult=1+demand/100, entryMult=mult*share/100;
     const entries=p.entries.map(v=>v*entryMult),before=yesterday.entries.map(v=>v*entryMult);
     const capacity=gates*rate;
     const carryIn=cap=>before.reduce((q,v)=>Math.max(0,q+v-cap/4),0);
     const carry=carryIn(capacity);
     let q=carry;
     const slots=entries.map((v,i)=>{
       const initial=q;
       const served=Math.min(q+v,capacity/4);
       q=Math.max(0,initial+v-served);
       return {i,entries:v,served,initial,queue:q,wait:60*q/capacity,
         domestic:p.segments[0][i]*entryMult,international:p.segments[1][i]*entryMult};
     });
     const maxIndex=a=>a.indexOf(Math.max(...a));
     const peak=maxIndex(entries);
     const waits=slots.map(s=>s.wait);
     const maxWait=Math.max(...waits,carry*60/capacity);
     const peakWait=carry*60/capacity>=maxWait?0:maxIndex(waits)+1;
     const hours=Array.from({length:24},(_,i)=>sum(entries.slice(i*4,i*4+4)));
     // Minimum whole gates throughout both the warm-up and the forecast day
     // to keep every end-of-slot wait and the opening wait within 10 minutes.
     const meets=g=>{
       const cap=g*rate;
       let backlog=carryIn(cap);
       if(backlog>cap/6)return false;
       for(const v of entries){
         backlog=Math.max(0,backlog+v-cap/4);
         if(backlog>cap/6)return false;
       }
       return true;
     };
     let lo=1,hi=1;
     while(!meets(hi))hi*=2;
     while(lo<hi){const mid=Math.floor((lo+hi)/2);if(meets(mid))hi=mid;else lo=mid+1}
     const domestic=Math.round(record.domestic*mult),international=Math.round(record.international*mult);
     return {...record,total:domestic+international,domestic,international,departures:Math.round(p.departures*mult),
       flightCount:Math.round(sum(profile(d).map(s=>sum(s)))),capacity,maxWait,slots,peak,peakWait,carry,hours,
       peakHour:maxIndex(hours),quietHour:6+maxIndex(hours.slice(6,22).map(v=>-v)),
       gatesNeeded:lo,entries:sum(entries),closing:q,served:sum(slots.map(s=>s.served)),
       overload:sum(entries)>capacity*24};
   }
   return {min,max,day,run};
 }
 return {create,parse,shift,hhmm,header,defaults};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Rush;
