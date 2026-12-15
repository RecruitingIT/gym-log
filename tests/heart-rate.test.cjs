const {test}=require('node:test');
const assert=require('node:assert/strict');
const {workout,series,readings,summary,cardioWindow}=require('../scripts/heart-rate.js');
const t=Date.parse('2026-12-10T12:00:00Z');
const exercise=(name,start,end,extra={})=>({name,startedAt:t+start,submittedAt:t+end,sets:[{w:'10',r:'8',effortAt:t+start+1}],...extra});
test('graphs use recorded activity boundaries and contain no set bands',()=>{
  const w=workout([exercise('Curl',0,3000)],[]);
  const samples=readings([-1,0,1000,3000,3001].map(offset=>({at:t+offset,bpm:120})));
  const graph=series(w,w.groups[0],samples);
  assert.deepEqual(graph.points.map(p=>p.elapsed),[0,1000,3000]);
  assert.equal('bands' in graph,false);
});
test('entries without the required timestamps do not get fabricated intervals',()=>{
  const w=workout([exercise('Curl',0,3000,{startedAt:null})],[{name:'Bike',min:1,loggedAt:t}]);
  assert.equal(w.from,0);
  assert.equal(series(w,w.groups[0],[]),null);
});
test('groups weights, cardio and supersets by their activity times',()=>{
  const w=workout([exercise('Curl',3000,4000),...['Pull','Push'].map(name=>exercise(name,1000,2000,{supersetId:'ss'}))],
    [{name:'Bike',min:1,effortAt:t+60000,startedAt:t,completedAt:t+70000}]);
  assert.deepEqual(w.groups.map(g=>g.name),['Bike','Superset 1','Curl']);
  assert.deepEqual(w.groups[1].members,['Pull','Push']);
  assert.equal(w.to,t+60000);
});
test('average and maximum use actual samples once and exclude gaps between rounds',()=>{
  const samples=readings([[-1,200],[0,95],[1,105],[2,150],[3,130],[3,120]].map(([offset,bpm])=>({at:t+offset,bpm})));
  assert.deepEqual(summary(samples,[{from:t,to:t+1},{from:t+3,to:t+4},{from:t+3,to:t+5}]),{average:110,max:130});
  assert.equal(summary(samples,[{from:t+10,to:t+20}]),null);
});

test('cardio uses effort time and logged minutes rather than start or submit time',()=>{
  const bike={name:'Bike',min:'20',effortAt:t+1200000,startedAt:t+10000,completedAt:t+1250000,loggedAt:t+1300000};
  assert.deepEqual(cardioWindow(bike),{from:t,to:t+1200000});
  const w=workout([], [bike]);
  const samples=readings([[-1,180],[0,95],[600000,105],[1200000,130],[1200001,200]].map(([offset,bpm])=>({at:t+offset,bpm})));
  assert.deepEqual(summary(samples,[w.groups[0].window]),{average:110,max:130});
  assert.deepEqual(series(w,w.groups[0],samples).points.map(p=>p.elapsed),[0,600000,1200000]);
});
test('historical cardio can recover from effort time and duration alone',()=>{
  assert.deepEqual(cardioWindow({min:'12.5',effortAt:t+750000}),{from:t,to:t+750000});
  for(const min of [0,-2,undefined,'bad'])assert.equal(cardioWindow({min,effortAt:t}),null);
  assert.equal(cardioWindow({min:20,loggedAt:t,completedAt:t}),null);
});
test('each cardio activity uses its own effort time and duration',()=>{
  const w=workout([], [{name:'Row',min:5,effortAt:t+300000},{name:'Bike',min:20,effortAt:t+1500000}]);
  assert.deepEqual(w.groups.map(g=>g.window),[{from:t,to:t+300000},{from:t+300000,to:t+1500000}]);
});
