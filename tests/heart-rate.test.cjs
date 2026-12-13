const {test} = require('node:test');
const assert = require('node:assert/strict');
const {workout, readings, atEffort, peakAtEfforts, series} = require('../scripts/heart-rate.js');
const t = Date.parse('2026-12-10T23:59:30Z');
const set = (at, fields={}) => ({effortAt:at,ok:true,e:3,w:'10',r:'8',...fields});
const reading = (seconds,bpm) => ({at:t+seconds*1000,bpm});

test('match the effort tap, not the peak earlier in the set or a late completion',()=>{
  const samples=readings([reading(12,133),reading(-8,156),reading(0,130),reading(0,135)]);
  const w=workout([{name:'Curl',sets:[set(t,{completedAt:t+12000})]}],[],45);
  assert.equal(w.to,t);
  assert.equal(w.from,t-45000);
  assert.deepEqual(atEffort(samples,t),{...reading(0,135),delta:0});
  assert.deepEqual(series(w,null,samples).points.map(p=>p.bpm),[156,135]);
});

test('keep only nearby real samples and use the higher BPM for equal distances',()=>{
  const samples=readings([reading(-15,121),reading(15,128),reading(0,0),reading(-2,NaN)]);
  assert.equal(atEffort(samples,t).bpm,128);
  assert.equal(atEffort(samples,t+30001),null);
  assert.equal(atEffort(samples,undefined),null);
  assert.equal(atEffort([],t),null);
});

test('session covers rests but the selected exercise includes its own sets only',()=>{
  const w=workout([{name:'Curl',sets:[set(t)]},{name:'Press',sets:[set(t+60000)]},
    {name:'Curl',sets:[set(t+120000),set(t+180000,{ok:false})]}],[],45);
  const samples=readings([reading(120,140),reading(-20,145),reading(60,165),reading(10,134),reading(0,150)]);
  assert.equal(w.groups.length,2);
  assert.equal(w.to,t+120000);
  assert.equal(series(w,null,samples).points.length,5);
  const points=series(w,w.groups[0],samples).points;
  assert.deepEqual(points.map(p=>p.bpm),[145,150,140]);
  assert.deepEqual(points.map(p=>p.move),[true,false,true]);
  assert.deepEqual(points.map(p=>p.elapsed),[25000,45000,165000]);
});

test('legacy superset shares one tap but individual exercises keep separate rep times',()=>{
  const w=workout(['Pull','Push'].map((name,i)=>({name,supersetId:'one',
    sets:[set(t,{completedAt:t-50000+i*45000,supersetRound:1}),set(t+120000,{completedAt:t+70000+i*45000,supersetRound:2})]})),[],45);
  const [superset,pull,push]=w.groups;
  assert.equal(superset.sets.length,2);
  assert.equal(superset.sets[0].effortAt,t);
  assert.equal(superset.sets[0].from,t-95000);
  assert.equal(pull.sets[0].to,t-50000);
  assert.equal(push.sets[0].to,t-5000);
  assert.equal(push.sets[0].effortAt,0);
});

test('cardio length, timed plank, untimed and completion-only sets',()=>{
  const w=workout([{name:'Plank',sets:[set(null,{r:75,completedAt:t+100000})]},
    {name:'Old',sets:[set(null)]}], [{name:'Bike',min:'20',effortAt:t}],45);
  assert.equal(w.from,t-1200000);
  assert.equal(w.groups[1].sets[0].from,t+25000);
  assert.equal(w.groups[1].sets[0].effortAt,0);
  assert.equal(series(w,w.groups[2],[]),null);
  assert.equal(series(workout([],[],45),null,[]),null);
});

test('align by elapsed time and leave gaps in sparse traces',()=>{
  const samples=readings([reading(-120,100),reading(0,112),reading(3600,127)]);
  const a=workout([],[{name:'Run',min:2,loggedAt:t}],45);
  const b=workout([],[{name:'Bike',min:2,loggedAt:t+3600000}],45);
  const points=series(a,null,samples).points;
  assert.equal(points[1].move,true);
  assert.equal(points[1].elapsed,series(b,null,samples).points[0].elapsed);
});

test('each superset exercise retains its rating and tap, even when rated out of order',()=>{
  const w=workout(['Curl','Raise','Press'].map((name,i)=>({name,supersetId:'a',
    sets:[set(t+[5000,0,2400][i],{completedAt:t-30000+i*5000,e:i+2,supersetRound:1})]})),[],45);
  const [round,...rows]=w.groups;
  assert.deepEqual(rows.map(g=>g.sets[0].effortAt),[t+5000,t,t+2400]);
  assert.deepEqual(rows.map(g=>g.sets[0].rating),[2,3,4]);
  assert.equal(round.sets[0].to,t+5000);
  assert.equal(w.to,t+5000);
  const samples=readings([reading(-20,180),reading(0,120),reading(2,160),reading(5,130)]);
  const peak=peakAtEfforts(samples,round.sets[0].effortTimes);
  assert.deepEqual(peak,{...reading(2,160),delta:400,effortAt:t+2400});
  assert.equal(peakAtEfforts(samples,[t+50000,undefined]),null);
});
