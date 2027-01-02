const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),lines=html.split('\n');
function declaration(prefix){const line=lines.find(l=>l.startsWith(prefix));assert.ok(line,prefix);return line;}
function fn(name){const i=lines.findIndex(l=>l.startsWith('function '+name+'('));assert.ok(i>=0,name);if(lines[i].endsWith('}'))return lines[i];const end=lines.findIndex((l,j)=>j>i&&l==='}');assert.ok(end>i);return lines.slice(i,end+1).join('\n');}
function context(){
  const ex=(name,...sets)=>({name,sets:sets.map(([w,r,ok])=>({w,r,ok}))});
  const sessions={
    '2026-10-01-completed-1':{date:'2026-10-01',unit:'kg',exercises:[ex('Bench press',[50,6],[50,6],[55,5]),ex('Calf extension',[60,10]),ex('Assisted pull-ups',[-30,8]),ex('Push-ups',['',8]),ex('Plank',[0,45])]},
    '2026-12-01-completed-2':{date:'2026-12-01',unit:'kg',exercises:[ex('Bench press',[50,10],[50,10]),ex('Calf extension',[65,10]),ex('Assisted pull-ups',[-20,8]),ex('Push-ups',['',12]),ex('Machine shoulder press',[20,8])]},
    '2026-12-30-completed-3':{date:'2026-12-30',unit:'lb',exercises:[ex('Bench press',[132.277357311,6]),ex('Calf extension',[132.277357311,10]),ex('Dumbbell curl',[22.0462262185,10]),ex('Assisted pull-ups',[-22.0462262185,8])]},
    '2026-12-30-completed-4':{date:'2026-12-30',unit:'kg',exercises:[ex('Bench press',[65,8],[70,8],[100,8,false]),ex('Dumbbell curl',[12,10])]}
  };
  const c=vm.createContext({S:{sessions,settings:{exerciseFavourites:['Bench press']}}});
  vm.runInContext(['var LIB=','var CARDIO=','var LEGACY_EXERCISE_NAMES=','var EXERCISE_MACHINES=','var EXERCISE_MUSCLE_ROLES=','var PROGRESSION_GROUPS='].map(declaration).concat(['clone','exerciseDisplayName','favouriteIdentity','retiredExercise','isFavourite','exerciseLibrary','assistedExercise','optionalCoreWeight','muscleGroup','exerciseMuscleRole','legacyMuscleTargets','muscleTargets','localDateKey','historyDate','historyTime','progressionCutoff','progressionGroup','progressionHistory','progressionEntries'].map(fn)).join('\n'),c);
  const keys=Object.keys(sessions).reverse();return {c,keys};
}
test('default groups use catalogue order, known machine classification and completed sets only',()=>{
  const {c,keys}=context(),history=c.progressionHistory(keys,''),entries=c.progressionEntries(history,'all','group');
  assert.equal(entries[0].group,'Shoulders');
  assert.equal(entries.find(e=>e.name==='Bench press').group,'Chest');
  assert.equal(entries.find(e=>e.name==='Calf extension').machine,true);
  assert.equal(entries.find(e=>e.name==='Dumbbell curl').machine,false);
  assert.ok(!entries.some(e=>e.name==='Plank'));
  const bench=entries.find(e=>e.name==='Bench press');
  assert.equal(bench.values[0],50);
  assert.ok(Math.abs(bench.values[2]-60)<0.001);
  assert.equal(bench.values.at(-1),70);
  assert.equal(bench.percent,40);
});
test('biggest/smallest rank percentages and leave single-session and assisted/bodyweight results unranked',()=>{
  const {c,keys}=context(),history=c.progressionHistory(keys,'');
  const biggest=c.progressionEntries(history,'all','biggest'),smallest=c.progressionEntries(history,'all','smallest');
  assert.equal(biggest[0].name,'Bench press');
  assert.equal(smallest[0].name,'Calf extension');
  assert.equal(biggest.find(e=>e.name==='Assisted pull-ups').percent,null);
  assert.equal(biggest.find(e=>e.name==='Push-ups').percent,null);
  assert.equal(biggest.find(e=>e.name==='Machine shoulder press').percent,null);
  assert.ok(biggest.find(e=>e.name==='Assisted pull-ups').change>0);
  assert.ok(biggest.findIndex(e=>e.percent===null)>0);
});
test('date filters, equipment and favourites use the selected subset and rebuild baselines',()=>{
  const {c,keys}=context();
  assert.equal(c.progressionCutoff('30d','2027-01-01'),'2026-12-03');
  assert.equal(c.progressionCutoff('90d','2027-01-01'),'2026-10-04');
  assert.equal(c.progressionCutoff('6m','2027-08-31'),'2027-02-28');
  const history=c.progressionHistory(keys,c.progressionCutoff('30d','2027-01-01'));
  const favourite=c.progressionEntries(history,'favourites','recent');
  assert.equal(favourite.length,1);assert.ok(Math.abs(favourite[0].values[0]-60)<.001);
  assert.equal(favourite[0].values.at(-1),70);
  assert.ok(c.progressionEntries(history,'machine','alpha').every(e=>e.machine));
  assert.ok(c.progressionEntries(history,'free','alpha').every(e=>!e.machine));
});
test('only recorded loads are tracked, not estimates based on repetitions',()=>{
  const {c,keys}=context(),history=c.progressionHistory(keys,''),entries=c.progressionEntries(history,'all','biggest');
  const bench=entries.find(e=>e.name==='Bench press');
  assert.equal(bench.values[0],50);assert.equal(bench.values[1],50);
  assert.ok(Math.abs(bench.values[2]-60)<.001);
  assert.equal(bench.values.at(-1),70);
  assert.ok(history.every(e=>e.sessions.every(s=>!('strength' in s))));
});
test('progression screen renders controls, expandable groups and chart detail',()=>{
 const view=fn('viewWeightsProgression');
 for(const label of ['Muscle group','Biggest improvement','Smallest improvement','Recently performed','Alphabetical','Favourites','Last 30 days','Last 90 days','Last 6 months'])assert.ok(view.includes(label),label);
 assert.doesNotMatch(view,/Estimated strength|state\.metric|picker\('Metric'|h\('select'/);
 assert.match(view,/progression-picker-clip/);assert.match(view,/aria-expanded/);
 assert.match(view,/class:'progression-group'/);assert.match(view,/sparkline\(values\)/);assert.match(view,/drawProgressionGraph\(canvas,graphValues\)/);
});

test('progression picker options are anchored over the page, not laid out below their trigger',()=>{
  assert.match(html,/\.progression-controls\{position:relative;z-index:3;overflow:visible/);
  assert.match(html,/\.progression-control\{position:relative/);
  assert.match(html,/\.progression-picker-clip\{position:absolute;z-index:5;top:calc\(100% \+ 4px\);inset-inline:0/);
  assert.match(html,/grid-template-rows:0fr;opacity:0;pointer-events:none/);
  assert.match(html,/\.progression-control\.open \.progression-picker-clip\{grid-template-rows:1fr;opacity:1;pointer-events:auto/);
  assert.match(html,/transition:grid-template-rows 360ms linear/);
  assert.match(fn('viewWeightsProgression'),/--progression-menu-height/);
  assert.match(fn('viewWeightsProgression'),/box.gymBackDismiss=function/);
  assert.match(html,/querySelectorAll\('\.progression-control\.open'\)/);
  assert.match(html,/querySelectorAll\('\.training-confirm,\.effort-anchor-overlay,\.progression-control\.open'\)/);
});
