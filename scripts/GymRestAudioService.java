package uk.co.loglotechnologies.gymlog;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

/** Native audio clock for an active rest interval, independent of WebView visibility. */
public class GymRestAudioService extends Service {
    private static final String CHANNEL="gym_rest_audio";
    private static final int ID=18002, RATE=24000;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wakeLock;
    private AudioTrack track;
    private long session=-1,endElapsed,total;
    private boolean tenPlayed,fivePlayed,finished;
    private final Runnable tick=this::advance;

    @Override public IBinder onBind(Intent intent){return null;}

    private Notification notification(){
        NotificationManager manager=getSystemService(NotificationManager.class);
        Notification.Builder builder;
        if(Build.VERSION.SDK_INT>=26){
            NotificationChannel channel=new NotificationChannel(CHANNEL,"Rest timer audio",NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Keeps rest timer alerts working when Gym Log is not visible");
            channel.setSound(null,null);
            channel.enableVibration(false);
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            manager.createNotificationChannel(channel);
            builder=new Notification.Builder(this,CHANNEL);
        }else{
            builder=new Notification.Builder(this).setPriority(Notification.PRIORITY_LOW).setSound(null);
        }
        Notification.Builder b=builder
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Gym Log")
            .setContentText("Rest timer alerts active")
            .setOnlyAlertOnce(true).setOngoing(true).setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PRIVATE);
        Intent launch=getPackageManager().getLaunchIntentForPackage(getPackageName());
        if(launch!=null)b.setContentIntent(PendingIntent.getActivity(this,ID,launch,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));
        return b.build();
    }

    @Override public int onStartCommand(Intent intent,int flags,int startId){
        try{
            // Android 17 excludes shortService from background audio eligibility.
            if(Build.VERSION.SDK_INT>=34)startForeground(ID,notification(),ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(ID,notification());
            if(intent==null){stopSelf();return START_NOT_STICKY;}
            long next=intent.getLongExtra("session",-1), end=intent.getLongExtra("endElapsed",-1), duration=intent.getLongExtra("total",-1);
            long left=end-SystemClock.elapsedRealtime();
            if(next<=0||duration<=0||duration>120000||left<=0){stopSelf();return START_NOT_STICKY;}
            handler.removeCallbacksAndMessages(null);
            releaseTrack();
            if(session!=next){tenPlayed=false;fivePlayed=false;}
            session=next;endElapsed=end;total=duration;finished=false;
            tenPlayed|=intent.getBooleanExtra("tenPlayed",false);
            fivePlayed|=intent.getBooleanExtra("fivePlayed",false);
            if(left<5000)tenPlayed=true;
            if(left<1000)fivePlayed=true;
            releaseWakeLock();
            PowerManager pm=getSystemService(PowerManager.class);
            wakeLock=pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"GymLog:RestAudio");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire(left+3000);
            advance();
        }catch(RuntimeException e){
            android.util.Log.w("GymRestAudio","Unable to schedule native rest audio",e);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void advance(){
        if(finished)return;
        long left=endElapsed-SystemClock.elapsedRealtime();
        if(left<=0){
            finished=true;playPattern(0);
            handler.postDelayed(this::stopSelf,1000);
            return;
        }
        if(!tenPlayed&&total>10000&&left<=10000){
            tenPlayed=true;
            if(left>5000)playPattern(10);
        }
        if(!fivePlayed&&total>5000&&left<=5000){
            fivePlayed=true;playPattern(5);
        }
        long delay=left;
        if(!tenPlayed&&total>10000)delay=Math.min(delay,Math.max(1,left-10000));
        if(!fivePlayed&&total>5000)delay=Math.min(delay,Math.max(1,left-5000));
        handler.postDelayed(tick,Math.max(1,delay));
    }

    private static void tone(short[] data,double offset,double duration,double low,double high){
        int start=(int)Math.round(offset*RATE), count=(int)Math.round(duration*RATE);
        for(int i=0;i<count&&start+i<data.length;i++){
            double t=(double)i/RATE;
            double envelope=Math.min(1.0,Math.min(t/.018,(duration-t)/.045));
            double wave=.36*Math.signum(Math.sin(2*Math.PI*low*t))+.64*Math.sin(2*Math.PI*high*t);
            data[start+i]=(short)Math.round(32767*.52*Math.max(0,envelope)*wave);
        }
    }

    private void playPattern(int kind){
        releaseTrack();
        double duration=kind==10?.10:kind==5?.25:.71;
        short[] pcm=new short[(int)Math.ceil(RATE*duration)];
        if(kind==10||kind==5){
            tone(pcm,0,.10,740,1110);
            if(kind==5)tone(pcm,.15,.10,740,1110);
        }else{
            for(int i=0;i<3;i++)tone(pcm,i*.13,.085,784,1175);
            tone(pcm,.39,.32,988,1480);
        }
        try{
            track=new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.length*2).build();
            if(track.getState()==AudioTrack.STATE_UNINITIALIZED||track.write(pcm,0,pcm.length)!=pcm.length||track.getState()!=AudioTrack.STATE_INITIALIZED){releaseTrack();return;}
            // Do not deliberately interrupt or duck the user's music.
            track.play();
            AudioTrack current=track;
            handler.postDelayed(()->{if(track==current)releaseTrack();},(long)Math.ceil(duration*1000)+150);
        }catch(RuntimeException e){
            android.util.Log.w("GymRestAudio","Rest alert playback failed",e);releaseTrack();
        }
    }
    private void releaseTrack(){
        if(track==null)return;
        try{track.stop();}catch(RuntimeException ignored){}
        track.release();track=null;
    }
    private void releaseWakeLock(){
        if(wakeLock!=null&&wakeLock.isHeld())wakeLock.release();
        wakeLock=null;
    }
    @Override public void onDestroy(){
        handler.removeCallbacksAndMessages(null);releaseTrack();releaseWakeLock();
        if(Build.VERSION.SDK_INT>=24)stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        super.onDestroy();
    }
}
