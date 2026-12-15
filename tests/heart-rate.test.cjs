const {test}=require('node:test');
const assert=require('node:assert/strict');
const {workout,series,readings,summary}=require('../scripts/heart-rate.js');
const t=Date.parse('2026-12-10T12:00:00Z');
const exercise=(name,start,end,extra={})=>({name,startedAt:t+start,submittedAt:t+end,sets:[{w:'10',r:'8',effortAt:t+start+1}],...extra});
test('graphs use recorded activity boundaries and contain no set bands',()=>{
  const w=workout([exercise('Curl',0,3000)],[]);
  const samples=readings([-1,0,1000,3000,3001].map(offset=>({at:t+offset,bpm:120})));
  const graph=series(w,w.groups[0],samples);
  assert.deepEqual(graph.points.map(p=>p.elapsed),[0,1000,3000]);
  assert.equal('bands' in graph,false);
});
test('older entries without recorded starts do not get fabricated intervals',()=>{
  const w=workout([exercise('Curl',0,3000,{startedAt:null})],[{name:'Bike',min:1,loggedAt:t}]);
  assert.equal(w.from,0);
  assert.equal(series(w,w.groups[0],[]),null);
});
test('groups weights, cardio and supersets by their activity times',()=>{
  const w=workout([exercise('Curl',3000,4000),...['Pull','Push'].map(name=>exercise(name,1000,2000,{supersetId:'ss'}))],
    [{name:'Bike',startedAt:t,completedAt:t+500}]);
  assert.deepEqual(w.groups.map(g=>g.name),['Bike','Superset 1','Curl']);
  assert.deepEqual(w.groups[1].members,['Pull','Push']);
  assert.equal(w.to,t+4000);
});
test('average and maximum use actual samples once and exclude gaps between rounds',()=>{
  const samples=readings([[-1,200],[0,95],[1,105],[2,150],[3,130],[3,120]].map(([offset,bpm])=>({at:t+offset,bpm})));
  assert.deepEqual(summary(samples,[{from:t,to:t+1},{from:t+3,to:t+4},{from:t+3,to:t+5}]),{average:110,max:130});
  assert.equal(summary(samples,[{from:t+10,to:t+20}]),null);
});
