const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
test('Dev bundle uses local profile, no production endpoint, cloud SDK or live ads',async()=>{
  const {isolateDevBundle}=await import('../scripts/dev-bundle.mjs');
  const html=isolateDevBundle(fs.readFileSync('index.html','utf8'));
  assert.ok(html.includes("switchProfile('dev-local',false);fin();"));
  assert.ok(html.includes("var SB_URL='https://disabled.invalid', SB_KEY='';"));
  assert.ok(!html.includes('otglhbqbrvibsodoobvf.supabase.co'));
  assert.ok(!html.includes('src="supabase.js"'));
  assert.ok(html.includes("var showAd=false"));
  assert.ok(html.includes("return; // No live ads in Dev."));
  assert.ok(html.includes('DEV • Local test'));
  for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
  const config=JSON.parse(fs.readFileSync('capacitor.config.json','utf8'));
  assert.equal(config.appId,'uk.co.loglotechnologies.gymlog.dev');
  assert.equal(config.appName,'Gym Log Dev');
});
