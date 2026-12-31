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
// The development branch bundles only an offline, local test profile.
const { isolateDevBundle } = await import('./dev-bundle.mjs');
await writeFile(resolve(out,'index.html'),isolateDevBundle(patched));
await rm(resolve(out,'supabase.js'));
console.log('Native web bundle ready.');

const android = resolve('android/app/src/main');
const javaPackage = 'uk.co.loglotechnologies.gymlog.dev';
const javaDirectory = resolve(android, 'java', ...javaPackage.split('.'));
const activity = resolve(javaDirectory, 'MainActivity.java');
const main = await readFile(activity, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
if (main) {
  for (const name of ['GymLoginPlugin','GymHealthPlugin','GymRestTimerPlugin','GymRestAudioService','GymNavigationPlugin']) {
    const source = await readFile('scripts/'+name+'.java','utf8');
    await writeFile(resolve(javaDirectory,name+'.java'), source.replace('package uk.co.loglotechnologies.gymlog;', 'package '+javaPackage+';'));
  }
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
  if (!registered.includes('registerPlugin(GymNavigationPlugin.class)')) {
    if (!registered.includes('registerPlugin(GymHealthPlugin.class);')) throw new Error('Cannot register navigation.');
    registered = registered.replace('registerPlugin(GymHealthPlugin.class);','registerPlugin(GymHealthPlugin.class);\n        registerPlugin(GymNavigationPlugin.class);');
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
  // No network access, no automatic Android cloud backup, even if a library requests it.
  if (!xml.includes('xmlns:tools=')) xml = xml.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
  xml = xml.replace(/<uses-permission android:name="android.permission.INTERNET"[^>]*\/>/g,'');
  xml = xml.replace('<application','<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />\n    <application');
  xml = xml.replace(/android:allowBackup="[^"]*"/,'android:allowBackup="false"');
  await writeFile(manifest, xml);
}
