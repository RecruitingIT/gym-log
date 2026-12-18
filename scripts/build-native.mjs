import { mkdir, rm, copyFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const out = resolve('native-www');
const assets = ['index.html','supabase.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','muscle-front.png','muscle-back.png','muscle-female-hd.png','Gerion-Demo.otf','Alatsi-Regular.ttf'];
await rm(out,{recursive:true,force:true});
await mkdir(resolve(out,'scripts'),{recursive:true});
await copyFile('scripts/heart-rate.js',resolve(out,'scripts/heart-rate.js'));
for (const file of assets) await copyFile(file,resolve(out,file));
const html = await readFile(resolve(out,'index.html'),'utf8');
// Native builds use bundled assets, not the PWA service worker.
const patched = html.replaceAll("'serviceWorker' in navigator","false");
if (patched === html) throw new Error('Expected PWA service worker checks not found; review native build.');
// Store-listing screenshot-only build: never load either affiliate ad placement.
const bannerNeedle = "var showAd=ready&&tab!=='home'&&!document.body.classList.contains('rest-timer-visible');";
const restNeedle = "function showRestAd(){\n  hideRestAd();";
if (!patched.includes(bannerNeedle) || !patched.includes(restNeedle)) throw new Error('Ad placement anchors missing');
const screenshotHtml = patched
  .replace(bannerNeedle, "var showAd=false;")
  .replace(restNeedle, "function showRestAd(){\n  hideRestAd();\n  return;");
// Banner stays hidden and its body class is never applied, so no ad space remains.
await writeFile(resolve(out,'index.html'),screenshotHtml);
console.log('Native web bundle ready.');

const android = resolve('android/app/src/main');
const activity = resolve(android, 'java/uk/co/loglotechnologies/gymlog/MainActivity.java');
const main = await readFile(activity, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
if (main) {
  await copyFile('scripts/GymLoginPlugin.java', resolve(android, 'java/uk/co/loglotechnologies/gymlog/GymLoginPlugin.java'));
  await copyFile('scripts/GymHealthPlugin.java', resolve(android, 'java/uk/co/loglotechnologies/gymlog/GymHealthPlugin.java'));
  await copyFile('scripts/GymRestTimerPlugin.java', resolve(android, 'java/uk/co/loglotechnologies/gymlog/GymRestTimerPlugin.java'));
  await copyFile('scripts/GymRestAudioService.java', resolve(android, 'java/uk/co/loglotechnologies/gymlog/GymRestAudioService.java'));
  if (!main.includes('registerPlugin(GymHealthPlugin.class)')) {
    const marker = 'extends BridgeActivity {';
    if (!main.includes(marker)) throw new Error('Cannot register Health Connect in MainActivity.');
    await writeFile(activity, main.replace(marker, marker + `
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(GymHealthPlugin.class);
        registerPlugin(GymLoginPlugin.class);
        super.onCreate(state);
    }
`));
  }
  if (main.includes('registerPlugin(GymHealthPlugin.class)') && !main.includes('registerPlugin(GymLoginPlugin.class)')) {
    await writeFile(activity,main.replace('registerPlugin(GymHealthPlugin.class);','registerPlugin(GymHealthPlugin.class);\n        registerPlugin(GymLoginPlugin.class);'));
  }
  let registered = await readFile(activity,'utf8');
  if (!registered.includes('registerPlugin(GymRestTimerPlugin.class)')) {
    if (!registered.includes('registerPlugin(GymHealthPlugin.class);')) throw new Error('Cannot register rest timer.');
    registered = registered.replace('registerPlugin(GymHealthPlugin.class);','registerPlugin(GymHealthPlugin.class);\n        registerPlugin(GymRestTimerPlugin.class);');
    await writeFile(activity,registered);
  }
  const manifest = resolve(android, 'AndroidManifest.xml');
  let xml = await readFile(manifest, 'utf8');
  if (!xml.includes("android.permission.USE_BIOMETRIC")) xml = xml.replace("<application", '<uses-permission android:name="android.permission.USE_BIOMETRIC" />\n    <application');
  if (!xml.includes('android.permission.health.READ_HEART_RATE')) {
    xml = xml.replace(/<application\b/, '<uses-permission android:name="android.permission.health.READ_HEART_RATE" />\n    <application');
    xml = xml.replace('</application>', `    <activity-alias android:name=".HealthPermissionUsage"
            android:exported="true" android:targetActivity=".MainActivity"
            android:permission="android.permission.START_VIEW_PERMISSION_USAGE">
            <intent-filter>
                <action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />
                <category android:name="android.intent.category.HEALTH_PERMISSIONS" />
            </intent-filter>
        </activity-alias>
    </application>`);
  }
  if (!xml.includes('android.permission.POST_NOTIFICATIONS')) xml = xml.replace('<application','<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n    <application');
  if (!xml.includes('android.permission.POST_PROMOTED_NOTIFICATIONS')) xml = xml.replace('<application','<uses-permission android:name="android.permission.POST_PROMOTED_NOTIFICATIONS" />\n    <application');
  if (!xml.includes('GymRestTimerPlugin$DismissReceiver')) xml = xml.replace('</application>','<receiver android:name=".GymRestTimerPlugin$DismissReceiver" android:exported="false" />\n    </application>');
  for (const permission of ['FOREGROUND_SERVICE','FOREGROUND_SERVICE_SPECIAL_USE','WAKE_LOCK']) {
    if (!xml.includes('android.permission.'+permission+'"')) xml = xml.replace('<application','<uses-permission android:name="android.permission.'+permission+'" />\n    <application');
  }
  if (!xml.includes('.GymRestAudioService')) xml = xml.replace('</application>',`<service android:name=".GymRestAudioService" android:exported="false" android:foregroundServiceType="specialUse">
            <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="User-initiated workout rest timer: short, precisely timed audible alerts during a workout while the screen is off or another app is visible." />
        </service>
    </application>`);
  await writeFile(manifest, xml);
}
