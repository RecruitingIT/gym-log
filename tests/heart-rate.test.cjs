const {test}=require('node:test');
const assert=require('node:assert/strict');
const {workout,series,readings,atEffort,peakAtEfforts}=require('../scripts/heart-rate.js');
const t=Date.parse('2026-12-10T12:00:00Z');
const set=(sec,rest=60,extra={})=>({effortAt:t+sec*1000,restAfterMs:rest*1000,ok:true,e:3,w:'10',r:'8',...extra});
test('START and previous effort plus stored rest define the set boundaries',()=>{
 const w=workout([{name:'Curl',round:1,startedAt:t,sets:[set(30),set(128,30),set(180)]}],[]);
 assert.deepEqual(w.groups[0].sets.map(s=>[s.from-t,s.to-t]),[[0,30000],[90000,128000],[158000,180000]]);
 const data=series(w,w.groups[0],readings([10,50,100,170].map(s=>({at:t+s*1000,bpm:120}))));
 assert.equal(data.points.length,4);assert.equal(data.bands.length,3);
});
test('rounds separate; historical unknown starts and invalid intervals are not fabricated',()=>{
 const w=workout([{name:'Curl',round:1,sets:[set(30),set(90,60)]},{name:'Curl',round:2,startedAt:t+100000,sets:[set(120)]}],[]);
 assert.equal(w.groups.length,2);assert.equal(w.groups[0].sets[0].from,0);assert.equal(w.groups[0].sets[1].from,0);
 assert.equal(series(w,w.groups[0],[]).bands.length,0);
 assert.equal(series(w,null,[]).exercises[0].name,'Curl - Round 2');
});
test('one superset group and no cardio bands',()=>{
 const w=workout(['Pull','Push'].map((name,i)=>({name,supersetId:'ss',startedAt:t,sets:[set(30+i*10),set(130+i*10)]})),[{name:'Bike',min:1,startedAt:t-60000,effortAt:t}]);
 assert.equal(w.groups.length,2);assert.deepEqual(w.groups[1].members,['Pull','Push']);
 assert.equal(w.groups[1].sets[1].from,t+100000);assert.equal(series(w,w.groups[0],[]).bands.length,0);
});
test('closest real reading within 15 seconds',()=>{
 const samples=readings([{at:t-15000,bpm:121},{at:t+15000,bpm:128}]);
 assert.equal(atEffort(samples,t).bpm,128);assert.equal(atEffort(samples,t+30001),null);
 assert.equal(peakAtEfforts(samples,[t]).bpm,128);
});

test('historic lat pulldown restores shaded bands and readings before the first effort',()=>{
 const old=sec=>set(sec,60,{restAfterMs:undefined});
 const w=workout([{name:'Lat Pulldown',round:1,sets:[old(60),old(150),old(240)]}],[]);
 const graph=series(w,w.groups[0],readings([20,60,90,120,150,240].map(s=>({at:t+s*1000,bpm:120}))));
 assert.equal(w.from,t+15000);
 assert.deepEqual(graph.bands,[{from:0,to:45000},{from:90000,to:135000},{from:180000,to:225000}]);
 assert.equal(graph.points.length,6);assert.equal(graph.estimated,true);
});
test('sort all exercise types by workout time rather than storage order',()=>{
 const w=workout([{name:'Lat Pulldown',round:2,startedAt:t+300000,sets:[set(330)]},
 {name:'Lat Pulldown',round:1,startedAt:t,sets:[set(30)]},
 ...['Curl','Press'].map((name,i)=>({name,supersetId:'ss',startedAt:t+180000,sets:[set(200+i*10)]}))],
 [{name:'Bike',startedAt:t+90000,effortAt:t+150000,min:1}]);
 assert.deepEqual(w.groups.map(g=>g.name),['Lat Pulldown','Bike','Superset 1','Lat Pulldown']);
 assert.deepEqual(w.groups.filter(g=>g.kind==='Weights').map(g=>g.round),[1,2]);
 assert.equal(series(w,w.groups[0],[]).estimated,false);
 assert.equal(series(w,w.groups[1],[]).bands.length,0);
});
test('historical superset restores one estimated round band',()=>{
 const w=workout(['Curl','Press'].map((name,i)=>({name,supersetId:'a',sets:[set(90+i*10,60,{restAfterMs:undefined,completedAt:t+(50+i*20)*1000})]})),[]);
 assert.equal(w.groups.length,1);assert.equal(w.groups[0].sets[0].from,t+5000);
 assert.equal(series(w,w.groups[0],[]).estimated,true);
});
