const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const lines=html.split('\n');
function declaration(prefix){const line=lines.find(l=>l.startsWith(prefix));assert.ok(line,prefix);return line;}
function fn(name){const i=lines.findIndex(l=>l.startsWith('function '+name+'('));assert.ok(i>=0,name);if(lines[i].endsWith('}'))return lines[i];const end=lines.findIndex((l,j)=>j>i&&l==='}');assert.ok(end>i);return lines.slice(i,end+1).join('\n');}
test('all inline scripts parse',()=>{for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);});
test('date keys are stable and sortable regardless of locale',()=>{
 const c=vm.createContext({});vm.runInContext(fn('localDateKey'),c);
 assert.equal(vm.runInContext('localDateKey(new Date(2026,11,7,23,59))',c),'2026-12-07');
 assert.equal(vm.runInContext('localDateKey(new Date(2027,0,1))',c),'2027-01-01');
});
test('Christmas is inactive even with saved preference enabled',()=>{
 const c=vm.createContext({S:{settings:{seasonalFeatures:true}}});vm.runInContext(declaration('var SEASONAL_CAMPAIGNS=')+'\n'+fn('seasonalActive'),c);assert.equal(c.seasonalActive('christmas'),false);
});
test('calf extension has a separate machine identity and correct muscle mapping',()=>{
 const c=vm.createContext({});vm.runInContext(['var LIB=','var EXERCISE_MACHINES=','var LEGACY_EXERCISE_NAMES=','var EXERCISE_MUSCLE_ROLES='].map(declaration).join('\n'),c);
 assert.ok(c.LIB.Legs.includes('Calf extension')&&c.LIB.Legs.includes('Standing calf raise'));assert.ok(c.EXERCISE_MACHINES.has('Calf extension'));assert.equal(c.LEGACY_EXERCISE_NAMES['Calf extension'],undefined);assert.equal(c.EXERCISE_MUSCLE_ROLES['calf extension'].p.join(','),'gast,sol');
});
test('favourites are correctly scoped to all, machine and free exercises without mixing calf variants',()=>{
 const c=vm.createContext({S:{settings:{exerciseFavourites:['Dumbbell curl','Machine shoulder press','Calf extension','Exercise Bike']}}});
 vm.runInContext(['var LEGACY_EXERCISE_NAMES=','var EXERCISE_MACHINES=','var CARDIO='].map(declaration).concat(['favouriteIdentity','retiredExercise','isFavourite','equipmentFavourite'].map(fn)).join('\n'),c);
 for(const [name,machine] of [['Dumbbell curl',false],['Machine shoulder press',true],['Calf extension',true]]){
  assert.equal(c.equipmentFavourite(name,null),true);
  assert.equal(c.equipmentFavourite(name,machine),true);
  assert.equal(c.equipmentFavourite(name,!machine),false);
 }
 assert.equal(c.equipmentFavourite('Exercise Bike',null),false);
 assert.equal(c.equipmentFavourite('Standing calf raise',false),false);
 assert.ok(html.includes("equipmentAction('Favourites',function(){showExercises(null,true);})"));
 assert.ok(html.includes("equipmentAction('Favourites',function(){showExercises(machine,true);})"));
 assert.ok(html.includes('favourites?equipmentFavourite(option.value,machine):EXERCISE_MACHINES.has(option.value)===machine'));
});
function saveContext(failOn){
 const key='2026-12-27-adhoc',archiveKey='2026-12-27-completed-123',draft={exercises:[{name:'Calf extension',sets:[{w:50,r:10}]}]},archived={...draft,sessionSubmitted:true},fresh={exercises:[]};
 const data=new Map([['gl-s-'+key,JSON.stringify(draft)],['gl-pending','[]']]),writes=[];
 const localStorage={setItem(k,v){if(k===failOn)throw Error('quota');data.set(k,v);},removeItem(k){data.delete(k);}};
 const c=vm.createContext({localStorage,storageKey:k=>k,pendingGet:()=>JSON.parse(data.get('gl-pending')),S:{sessions:{[key]:draft}},cloud:{user:{id:'test'}},timers:{},clearTimeout(){},col:{doc(id){return {set(v){writes.push([id,v]);}}}}});
 vm.runInContext(fn('persistCompletedSession'),c);
 return {key,archiveKey,draft,archived,fresh,data,writes,c};
}
test('completed session and both pending writes are persisted before clearing active session',()=>{
 const {key,archiveKey,archived,fresh,data,writes,c}=saveContext();
 assert.equal(c.persistCompletedSession(key,archiveKey,archived,fresh),true);
 assert.equal(JSON.parse(data.get('gl-s-'+archiveKey)).sessionSubmitted,true);assert.deepEqual(JSON.parse(data.get('gl-s-'+key)),fresh);
 assert.deepEqual(JSON.parse(data.get('gl-pending')),['s-'+archiveKey,'s-'+key]);assert.equal(writes.length,2);
});
test('failed archive or reset never clears the active workout or claims success',()=>{
 for(const failure of ['gl-s-2026-12-27-completed-123','gl-pending','gl-s-2026-12-27-adhoc']){
  const {key,archiveKey,draft,archived,fresh,data,writes,c}=saveContext(failure);
  assert.equal(c.persistCompletedSession(key,archiveKey,archived,fresh),false);assert.deepEqual(JSON.parse(data.get('gl-s-'+key)),draft);assert.equal(c.S.sessions[key],draft);assert.equal(writes.length,0);
 }
});
test('history round numbering restarts and pending empty drafts are retried',()=>{
 assert.ok(html.includes('if(entry.roundStart)setNumber=0;'));assert.ok(html.includes('Array.from(new Set(localIds().concat(pend)))'));
});
test('18 selectable cardio types and 3 legacy types allow duration and effort without optional readings',()=>{
 const c=vm.createContext({D:()=>'km',EFF:['','Easy','Moderate','Hard','Very hard','Max'],dconv:(x)=>x});
 const section=html.slice(html.indexOf('var CARDIO_METRICS='),html.indexOf('function cardiosOf('));
 vm.runInContext(declaration('var CARDIO=')+'\n'+section,c);
 assert.equal(c.CARDIO.length,18);
 const legacy=['SkiErg','Air Bike','Vertical Climber'];
 for(const type of legacy){
  assert.ok(!c.CARDIO.includes(type));
  assert.ok(!c.cardioOptions().includes(type));
  assert.ok(c.cardioOptions(type).includes(type));
  assert.ok(c.cardioFields({type}).some(f=>f[0]==='calories'));
  assert.ok(c.cardioSummary({type,min:5,e:3,metrics:{calories:22}}).some(x=>x.includes('22')));
 }
 assert.ok(!c.cardioFields({type:'Skipping'}).some(f=>f[0]==='calories'));
 for(const type of [...c.CARDIO,...legacy]){
   assert.ok(c.cardioFields({type}).length,type);
   assert.equal(c.cardioValid({type,min:'20',e:3}),true,type);
   assert.equal(c.cardioValid({type,min:'0',e:3}),false,type);
   assert.equal(c.cardioValid({type,min:'20',e:0}),false,type);
 }
 assert.equal(c.cardioValid({type:'Exercise Bike',min:20,e:3,dist:-1}),false);
 assert.equal(c.cardioValid({type:'Skipping',min:20,e:3,metrics:{skips:1.5}}),false);
 assert.ok(c.cardioSummary({type:'Exercise Bike',min:30,e:3,dist:10}).includes('Avg 20.0 km/h'));
 assert.equal(c.cardioType('Stair climber'),'Stair master');
 assert.equal(c.cardioType('Rowing machine'),'Rowing');
});
test('exercise rest settings override the default; supersets use longest member duration',()=>{
 const c=vm.createContext({S:{settings:{restSecs:60}},saveSettings(){}});
 vm.runInContext(declaration('var LEGACY_EXERCISE_NAMES=')+'\n'+['favouriteIdentity','restDuration','setExerciseRest','restForSuperset'].map(fn).join('\n'),c);
 assert.equal(c.restDuration('Dumbbell curl'),60);
 c.setExerciseRest('Dumbbell curl',30);
 c.setExerciseRest('Calf extension',90);
 assert.equal(c.restDuration('dumbbell curl'),30);
 assert.equal(c.restForSuperset({exercises:[{name:'Dumbbell curl'},{name:'Calf extension'}]}),90);
 c.setExerciseRest('Calf extension',0);assert.equal(c.restDuration('Calf extension'),0);
});
test('machine quick jumps retain kg and lb values and retired shrugs remain unavailable',()=>{
 const c=vm.createContext({});vm.runInContext(fn('machineQuickJumps')+'\n'+fn('retiredExercise')+'\n'+declaration('var LIB=')+'\n'+declaration('var EXERCISE_MACHINES='),c);
 assert.equal(c.machineQuickJumps('kg').join(','),'4.5,11,18,25,32,39,45,52,59,66,73,79,86,93,100,107,113,120,127,134');
 assert.equal(c.machineQuickJumps('lb')[19],295);
 assert.equal(c.retiredExercise('Machine shrugs'),true);
 assert.equal(c.EXERCISE_MACHINES.has('Machine shrugs'),false);
 assert.ok(!Object.values(c.LIB).flat().includes('Machine shrugs'));
});
test('restore backup confirms persisted writes and rejects malformed or failed imports',()=>{
 const initial={plan:{Mon:{ex:[]}},sessions:{old:{exercises:[]}},settings:{restSecs:60}};
 function ctx(failKey){
  const state=JSON.parse(JSON.stringify(initial)),storage=new Map([['gl-plan',JSON.stringify(initial.plan)],['gl-settings',JSON.stringify(initial.settings)],['gl-s-old',JSON.stringify(initial.sessions.old)]]);
  const c=vm.createContext({S:state,DEF_SET:{restSecs:60},clone:o=>JSON.parse(JSON.stringify(o)),storageKey:k=>k,col:null,localStorage:{getItem:k=>storage.get(k)??null,setItem(k,v){if(k===failKey)throw Error('quota');storage.set(k,v);},removeItem:k=>storage.delete(k)}});
  vm.runInContext(fn('restoreBackup'),c);return {c,state,storage};
 }
 const raw=JSON.stringify({plan:{Mon:{ex:[]}},settings:{restSecs:90},sessions:{new:{exercises:[]}}});
 const success=ctx();success.c.restoreBackup(raw);
 assert.equal(success.state.settings.restSecs,90);
 assert.equal(success.storage.get('gl-s-new'),'{"exercises":[]}');
 assert.equal(JSON.parse(success.storage.get('gl-settings')).restSecs,90);
 const failed=ctx('gl-s-new'),before=Array.from(failed.storage);
 assert.throws(()=>failed.c.restoreBackup(raw));
 assert.deepEqual(failed.state,initial);assert.deepEqual(Array.from(failed.storage),before);
 assert.throws(()=>failed.c.restoreBackup('invalid'));
 assert.throws(()=>failed.c.restoreBackup('{"sessions":[]}'));
 assert.throws(()=>failed.c.restoreBackup('{"sessions":{"bad":null}}'));
 assert.ok(html.includes("restoreMsg.textContent='data import successful'"));
 assert.ok(html.includes("restoreMsg.textContent='import unsuccessful. Please try again or contact support.'"));
});
test('DEV launch targets three seconds with a synchronised scan, title and home fade',()=>{
 const stage=Number(html.match(/animation:gsFigure ([\d.]+)s both/)[1])*1000;
 const title=Number(html.match(/brand\.style\.transition='transform ([\d.]+)s/)[1])*1000;
 const handoff=Number(html.match(/\},(\d+)\);\s*\},reduced\?350:(\d+)\)/)[1]);
 const mainTimer=Number(html.match(/\},reduced\?350:(\d+)\)/)[1]);
 const finish=Number(html.match(/target\.style\.visibility='';finish\(\);\},(\d+)\)/)[1]);
 assert.equal(stage,mainTimer);assert.ok(handoff>=title);assert.equal(stage+handoff+finish,3000);
 for(const name of ['gsActivate','gsScan','gsGym','gsLog','gsHatReveal'])assert.ok(html.includes('animation:'+name+' 2.05s both'));
 assert.ok(html.includes('transition:opacity .4s ease'));
 assert.ok(html.includes('loading.hidden=true;'));
 assert.ok(html.includes('loadingHint=setTimeout(function(){loading.hidden=false;},1000)'));
 assert.ok(html.includes('clearTimeout(loadingHint);loading.remove()'));
 assert.ok(!html.includes('2000-(Date.now()-loadingSince)'));
 assert.ok(html.includes('if(updatePending||(!ready&&Date.now()-loadingSince<15000))'));
});
test('workout beep muting requires confirmation while unmuting and Settings remain immediate',()=>{
 const writes=[],sync=[],dialog=[];
 const c=vm.createContext({S:{settings:{restMuted:false}},restEnd:123,
  lsSet:(k,v)=>writes.push(JSON.parse(v).restMuted),
  saveSettings(){},syncRestMute:()=>sync.push('switch'),
  unlockRestAudio:()=>sync.push('unlock'),restNativeAudioSync:()=>sync.push('native'),
  h:(tag,attrs,kids)=>({tag,attrs,kids}),confirmRestMute:trigger=>dialog.push(trigger)});
 vm.runInContext(fn('setRestMuted')+'\n'+fn('makeRestMuteSwitch'),c);
 const workout=c.makeRestMuteSwitch(),settings=c.makeRestMuteSwitch(true);
 workout.attrs.onclick.call(workout);
 assert.equal(c.S.settings.restMuted,false);assert.deepEqual(writes,[]);assert.deepEqual(sync,[]);assert.deepEqual(dialog,[workout]);
 c.setRestMuted(true);assert.equal(c.S.settings.restMuted,true);assert.deepEqual(writes,[true]);assert.deepEqual(sync,['switch','native']);
 workout.attrs.onclick.call(workout);assert.equal(c.S.settings.restMuted,false);assert.equal(dialog.length,1);assert.deepEqual(writes,[true,false]);assert.deepEqual(sync,['switch','native','switch','unlock','native']);
 settings.attrs.onclick.call(settings);assert.equal(c.S.settings.restMuted,true);assert.equal(dialog.length,1);
 assert.match(fn('confirmRestMute'),/text:'Keep beeps on',onclick:cancel/);
 assert.match(fn('confirmRestMute'),/text:'Mute beeps',onclick:function\(\)\{close\(true\);setRestMuted\(true\);\}/);
 assert.match(fn('confirmRestMute'),/overlay.gymBackDismiss=cancel/);
 assert.match(fn('stopRest'),/if\(closeRestMute\)closeRestMute\(false\)/);
});

test('display names preserve apostrophe casing and the shorter Cross Trainer name',()=>{
 const c=vm.createContext({});vm.runInContext(fn('exerciseDisplayName')+'\n'+fn('cardioDisplayName'),c);
 assert.equal(c.exerciseDisplayName("Farmer's carry"),"Farmer's Carry");
 assert.equal(c.exerciseDisplayName("Farmer'S walk"),"Farmer's Walk");
 assert.equal(c.cardioDisplayName('Cross Trainer'),'Cross Trainer');
});
test('quick jumps have an explicit faster bounded duration, without changing weight increments',()=>{
 const c=vm.createContext({});vm.runInContext(fn('quickJumpDuration'),c);
 assert.equal(c.quickJumpDuration(44),60);
 assert.ok(c.quickJumpDuration(308)<160);
 assert.ok(c.quickJumpDuration(880)<261);
 assert.equal(c.quickJumpDuration(11000),350);
 assert.ok(html.includes('jumpTo(Math.round((v-min)/inc)*step)'));
});
test('optional cardio metrics have accessible input labels but no duplicate visible field headings',()=>{
 assert.ok(fn('cardioMetricInput').includes("'aria-label':label,placeholder:label"));
 assert.ok(!fn('cardioAdditional').includes("h('label'"));
 assert.ok(html.includes('grid-column:1/-1'));
});
