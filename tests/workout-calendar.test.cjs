const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const lines=html.split('\n');
function fn(name){
  const i=lines.findIndex(l=>l.startsWith('function '+name+'('));
  assert.ok(i>=0,name);
  if(lines[i].endsWith('}'))return lines[i];
  const end=lines.findIndex((l,j)=>j>i&&l==='}');
  return lines.slice(i,end+1).join('\n');
}
function context(){
  const c=vm.createContext({S:{sessions:{
    '2026-12-31-completed-1':{date:'2026-12-31'},
    '2026-12-31-completed-2':{date:'2026-12-31'},
    '2027-01-02-completed-3':{date:'2027-01-02'}
  }}});
  vm.runInContext(['localDateKey','historyDate','workoutCalendarMonth','workoutCalendarDays','workoutCalendarCounts'].map(fn).join('\n'),c);
  return c;
}
test('calendar navigates across December and January in both directions',()=>{
  const c=context();
  assert.equal(c.workoutCalendarMonth('2026-12',1),'2027-01');
  assert.equal(c.workoutCalendarMonth('2027-01',-1),'2026-12');
});
test('calendar uses a Monday-first grid with correct leap-year and month boundaries',()=>{
  const c=context();
  const jan=Array.from(c.workoutCalendarDays('2027-01'));
  assert.equal(jan.length,35);assert.deepEqual(jan.slice(0,5),[null,null,null,null,'2027-01-01']);
  assert.equal(jan.filter(Boolean).length,31);
  assert.equal(jan.at(-1),'2027-01-31');
  const leap=Array.from(c.workoutCalendarDays('2028-02'));
  assert.equal(leap.filter(Boolean).length,29);
  assert.ok(leap.includes('2028-02-29'));
  const feb=Array.from(c.workoutCalendarDays('2027-02'));
  assert.equal(feb.length,28);assert.equal(feb[0],'2027-02-01');
});
test('workout dates use local day keys and count multiple completed sessions separately',()=>{
  const c=context(),counts=c.workoutCalendarCounts(Object.keys(c.S.sessions));
  assert.equal(counts.get('2026-12-31'),2);
  assert.equal(counts.get('2027-01-02'),1);
  assert.equal(counts.has('2027-01-01'),false);
});
test('both results pages share the calendar and Heart Rate has a single chart controlled by its choices',()=>{
  assert.match(fn('viewHistory'),/workoutCalendar\(keys,calendarState/);
  assert.match(fn('viewHistory'),/keys\.filter\(k=>historyDate\(k\)===calendarState\.date\)/);
  assert.doesNotMatch(fn('viewHistory'),/Session List/);
  const heart=fn('viewFitness');
  assert.match(heart,/openWorkoutCalendar\(keys,browse\.date/);
  assert.match(heart,/groups=\[null,\.\.\.data\.groups\]/);
  assert.match(heart,/Whole Session/);
  assert.match(heart,/dayKeys\.length>1/);
  assert.equal((heart.match(/fitnessChart\(/g)||[]).length,1);
});

test('whole-session activity labels use actual timed exercise windows including cardio, supersets and gaps',()=>{
  const c=vm.createContext({exerciseDisplayName:n=>n});
  vm.runInContext([fn('fitnessGroupLabel'),fn('fitnessActivityLabel')].join('\n'),c);
  const groups=[
    {name:'Bench Press',kind:'Weights',round:1,window:{from:1000,to:2000}},
    {name:'Calf Extension',kind:'Weights',round:2,window:{from:2000,to:3000}},
    {name:'Rowing',kind:'Cardio',window:{from:4000,to:5000}},
    {name:'Superset 1',kind:'Superset',window:{from:6000,to:7000}},
    {name:'Untimed',kind:'Weights',round:1,window:null}
  ];
  assert.equal(c.fitnessActivityLabel(groups,1500),'Bench Press - Round 1');
  assert.equal(c.fitnessActivityLabel(groups,2000),'Calf Extension - Round 2');
  assert.equal(c.fitnessActivityLabel(groups,3500),'No exercise recorded');
  assert.equal(c.fitnessActivityLabel(groups,4500),'Rowing');
  assert.equal(c.fitnessActivityLabel(groups,6500),'Superset 1');
  assert.equal(c.fitnessActivityLabel(groups,7500),'No exercise recorded');
  const chart=fn('fitnessChart');
  assert.match(chart,/wholeSession=Array.isArray\(sessionGroups\)/);
  assert.match(chart,/if\(wholeSession\)cursor.append\(guide\)/);
  assert.match(chart,/if\(wholeSession\)graph.append\(tooltip\)/);
});

test('moving whole-session label uses a recorded BPM, preserves its width and shows missing samples honestly',()=>{
  const chart=fn('fitnessChart');
  assert.match(chart,/let recordedBpm=null/);
  assert.match(chart,/if\(index===0\)recordedBpm=p\.bpm/);
  assert.match(chart,/recordedBpm===null\?'—':recordedBpm/);
  assert.match(chart,/fitness-activity-bpm/);
  assert.match(chart,/nameWidth=width-2\*padding-gap-bpmWidth/);
  assert.match(chart,/if\(wholeSession\)graph.append\(tooltip\)/);
});
