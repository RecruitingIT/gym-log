const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('home tiles use the supplied PNGs with unchanged labels and routes',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const home=html.slice(html.indexOf('function viewHome(){'),html.indexOf('/* ---------- muscle map ---------- */'));
  const native=fs.readFileSync('scripts/build-native.mjs','utf8');
  const sw=fs.readFileSync('sw.js','utf8');
  for(const [name,label,route] of [
    ['schedule','Schedule','plan'],['workout','Workout','log'],
    ['performance','Performance','performance'],['gains','Gains','muscle']
  ]){
    const file='gym-log-'+name+'.png';
    assert.ok(home.includes(JSON.stringify([file,[label],route]).replaceAll('"',"'").slice(0,-1)));
    assert.ok(native.includes("'"+file+"'"));
    assert.ok(sw.includes("'"+file+"'"));
    const bytes=fs.readFileSync(file);
    assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  }
  assert.ok(home.includes("h('img',{src:b[0],alt:'',draggable:'false'})"));
});
