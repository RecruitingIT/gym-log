package fit.gymlog.app;

import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.blockstore.Blockstore;
import com.google.android.gms.auth.blockstore.DeleteBytesRequest;
import com.google.android.gms.auth.blockstore.RetrieveBytesRequest;
import com.google.android.gms.auth.blockstore.StoreBytesData;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name="GymLogin")
public class GymLoginPlugin extends Plugin {
    private static final String KEY="gym.login.v1";
    private static final String HINT_KEY="fit.gymlog.app.biometric-hint.v1";
    private CancellationSignal pending;
    private android.content.SharedPreferences prefs(){
        return getContext().getSharedPreferences(KEY,0);
    }
    // This device-local marker only controls the PIN hint. It cannot unlock a credential.
    private byte[] hint(String email) throws java.security.NoSuchAlgorithmException {
        return MessageDigest.getInstance("SHA-256").digest((HINT_KEY+"\n"+email).getBytes(StandardCharsets.UTF_8));
    }
    private void saveHint(String email){
        try{
            StoreBytesData entry=new StoreBytesData.Builder().setKey(HINT_KEY)
                .setBytes(hint(email)).setShouldBackupToCloud(false).build();
            Blockstore.getClient(getContext()).storeBytes(entry);
        }catch(Exception ignored){} // Play services is optional for PIN and biometric sign-in.
    }
    private void clearHint(){
        try{
            Blockstore.getClient(getContext()).deleteBytes(new DeleteBytesRequest.Builder()
                .setKeys(Collections.singletonList(HINT_KEY)).build());
        }catch(Exception ignored){}
    }
    @Override public void load(){
        // Also cover existing users who enabled biometrics before installing this update.
        String email=prefs().getString("email","");
        if(!email.isEmpty())saveHint(email);
    }
    private void checkHint(PluginCall call,String email,JSObject state){
        try{
            byte[] expected=hint(email);
            RetrieveBytesRequest request=new RetrieveBytesRequest.Builder()
                .setKeys(Collections.singletonList(HINT_KEY)).build();
            Blockstore.getClient(getContext()).retrieveBytes(request).addOnCompleteListener(task->{
                if(task.isSuccessful()){
                    var entry=task.getResult().getBlockstoreDataMap().get(HINT_KEY);
                    if(entry!=null&&MessageDigest.isEqual(entry.getBytes(),expected))state.put("setupEmail",email);
                }
                call.resolve(state);
            });
        }catch(Exception ignored){call.resolve(state);}
    }
    private boolean supported(){
        if(android.os.Build.VERSION.SDK_INT<30)return false;
        BiometricManager manager=getContext().getSystemService(BiometricManager.class);
        return manager!=null && manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)==0;
    }
    @PluginMethod public void status(PluginCall call){
        String email=prefs().getString("email","");
        String alias=prefs().getString("alias","");
        // A backup can restore the preference without the installation's Android Keystore key.
        boolean needsSetup=false;
        if(!email.isEmpty()){
            try{needsSetup=alias.isEmpty()||!store().containsAlias(alias);}
            catch(Exception e){call.reject("Use your PIN to sign in.");return;}
        }
        boolean available=supported();
        JSObject state=new JSObject().put("available",available)
            .put("email",needsSetup?"":email).put("setupEmail",needsSetup?email:"");
        String requested=call.getString("email","");
        if(available&&email.isEmpty()&&!requested.isEmpty())checkHint(call,requested,state);
        else call.resolve(state);
    }
    private KeyStore store() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        return ks;
    }
    @PluginMethod public void disable(PluginCall call){
        getActivity().runOnUiThread(()->{
            if(pending!=null)pending.cancel();
            pending=null;
            String alias=prefs().getString("alias","");
            prefs().edit().clear().apply();
            clearHint();
            try{if(alias.startsWith(KEY+"."))store().deleteEntry(alias);call.resolve();}
            catch(Exception e){call.reject("Could not remove the key.");}
        });
    }
    @PluginMethod public void unlock(PluginCall call){
        getActivity().runOnUiThread(()->prompt(call));
    }
    private void prompt(PluginCall call){
        String email=call.getString("email","");
        String pin=call.getString("pin");
        boolean setup=pin!=null;
        if(pending!=null || !supported() || email.isEmpty() ||
            (setup?!pin.matches("[0-9]{6}"):!email.equals(prefs().getString("email","")))){
            call.reject("Use your PIN to sign in.");return;
        }
        String alias=setup?KEY+"."+java.util.UUID.randomUUID():prefs().getString("alias","");
        String previous=prefs().getString("alias","");
        try{
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            if(setup){
                KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
                gen.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setUserAuthenticationRequired(true).setUserAuthenticationParameters(0,KeyProperties.AUTH_BIOMETRIC_STRONG)
                    .setInvalidatedByBiometricEnrollment(true).build());
                cipher.init(Cipher.ENCRYPT_MODE,gen.generateKey());
            }else{
                cipher.init(Cipher.DECRYPT_MODE,store().getKey(alias,null),
                    new GCMParameterSpec(128,Base64.decode(prefs().getString("iv",""),Base64.NO_WRAP)));
            }
            CancellationSignal signal=new CancellationSignal();
            BiometricPrompt prompt=new BiometricPrompt.Builder(getActivity())
                .setTitle(setup?"Enable biometric login":"Sign in to Gym Log")
                .setSubtitle(email).setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .setNegativeButton(setup?"Cancel":"Use PIN",getContext().getMainExecutor(),(d,w)->{
                    if(pending==signal)pending=null;
                    if(setup)remove(alias);
                    call.reject("Cancelled");
                }).build();
            pending=signal;
            prompt.authenticate(new BiometricPrompt.CryptoObject(cipher),signal,getContext().getMainExecutor(),
                new BiometricPrompt.AuthenticationCallback(){
                    @Override public void onAuthenticationError(int code,CharSequence message){
                        if(pending==signal)pending=null;
                        if(setup)remove(alias);
                        call.reject("Biometrics cancelled or unavailable.");
                    }
                    @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result){
                        if(pending!=signal){call.reject("Cancelled");return;}
                        pending=null;
                        try{
                            Cipher c=result.getCryptoObject().getCipher();
                            c.updateAAD(email.getBytes(StandardCharsets.UTF_8));
                            if(setup){
                                byte[] data=c.doFinal(pin.getBytes(StandardCharsets.UTF_8));
                                prefs().edit().putString("email",email).putString("alias",alias)
                                    .putString("iv",Base64.encodeToString(c.getIV(),Base64.NO_WRAP))
                                    .putString("data",Base64.encodeToString(data,Base64.NO_WRAP)).apply();
                                saveHint(email);
                                remove(previous);
                                call.resolve();
                            }else{
                                byte[] data=Base64.decode(prefs().getString("data",""),Base64.NO_WRAP);
                                call.resolve(new JSObject().put("pin",new String(c.doFinal(data),StandardCharsets.UTF_8)));
                            }
                        }catch(Exception e){if(setup)remove(alias);call.reject("Use your PIN and set up biometrics again.");}
                    }
                });
        }catch(Exception e){pending=null;if(setup)remove(alias);call.reject("Use your PIN and set up biometrics again.");}
    }
    private void remove(String alias){
        if(alias.startsWith(KEY+"."))try{store().deleteEntry(alias);}catch(Exception ignored){}
    }
}
