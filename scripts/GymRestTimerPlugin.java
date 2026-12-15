package fit.gymlog.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.widget.RemoteViews;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name="GymRestTimer", permissions={
    @Permission(alias="notifications", strings={Manifest.permission.POST_NOTIFICATIONS})
})
public class GymRestTimerPlugin extends Plugin {
    private static final String CHANNEL="gym_rest_visual";
    private static final int ID=18001;
    private static final long UPDATE_MS=250;
    private static GymRestTimerPlugin active;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private long endElapsed,total,session,dismissedSession=-1;
    private int accent=0xffffa944;
    private boolean running;
    private final Runnable tick=this::publish;

    private NotificationManager manager(){
        return getContext().getSystemService(NotificationManager.class);
    }
    private void channel(){
        NotificationChannel c=new NotificationChannel(CHANNEL,"Rest timer",NotificationManager.IMPORTANCE_LOW);
        c.setDescription("Silent workout rest countdown");
        c.setSound(null,null);
        c.enableVibration(false);
        c.setShowBadge(false);
        c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager().createNotificationChannel(c);
    }
    private boolean allowed(){
        channel();
        return manager().areNotificationsEnabled() &&
            manager().getNotificationChannel(CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE &&
            (Build.VERSION.SDK_INT<33 || getPermissionState("notifications")==PermissionState.GRANTED);
    }
    @PluginMethod public void enable(PluginCall call){
        if(Build.VERSION.SDK_INT>=33 && getPermissionState("notifications")!=PermissionState.GRANTED){
            requestPermissionForAlias("notifications",call,"permissionResult");
        }else permissionResult(call);
    }
    @PermissionCallback private void permissionResult(PluginCall call){
        call.resolve(new JSObject().put("allowed",allowed()));
    }
    @PluginMethod public void start(PluginCall call){
        getActivity().runOnUiThread(()->{
            // JSON durations are usually Integer, whereas epoch times are Long.
            long end=call.getData().optLong("end",-1), duration=call.getData().optLong("total",-1), token=call.getData().optLong("session",-1);
            if(end<=0||token<=0||duration<=0||duration>600000){
                call.reject("Invalid rest timer");return;
            }
            long left=Math.min(duration,end-System.currentTimeMillis());
            if(left<=0){clear();call.resolve(new JSObject().put("posted",false).put("reason","Timer expired"));return;}
            if(!allowed()){clear();call.reject("Android notifications are blocked.");return;}
            if(dismissedSession==token){call.resolve(new JSObject().put("posted",false).put("reason","Dismissed"));return;}
            handler.removeCallbacks(tick);
            session=token;total=duration;endElapsed=SystemClock.elapsedRealtime()+left;
            try{accent=Color.parseColor(call.getString("color","#FAA944"));}catch(Exception ignored){accent=0xffffa944;}
            running=true;active=this;publish();
            if(!running){call.reject("Could not post rest timer notification.");return;}
            handler.postDelayed(()->{
                boolean posted=false;
                for(android.service.notification.StatusBarNotification n:manager().getActiveNotifications()){
                    if(n.getId()==ID){posted=true;break;}
                }
                call.resolve(new JSObject().put("posted",posted));
            },350);
        });
    }
    private void publish(){
        if(!running)return;
        long left=endElapsed-SystemClock.elapsedRealtime();
        if(left<=0||!allowed()){clear();return;}
        int remaining=(int)Math.max(1,Math.min(1000,Math.round(1000.0*left/total)));
        Intent launch=getContext().getPackageManager().getLaunchIntentForPackage(getContext().getPackageName());
        Intent dismiss=new Intent(getContext(),DismissReceiver.class).putExtra("session",session);
        PendingIntent delete=PendingIntent.getBroadcast(getContext(),ID,dismiss,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b=new Notification.Builder(getContext(),CHANNEL)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Rest timer")
            .setColor(accent)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setLocalOnly(true)
            .setShowWhen(true)
            .setWhen(System.currentTimeMillis()+left)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setProgress(1000,remaining,false)
            .setTimeoutAfter(left)
            .setDeleteIntent(delete);
        if(launch!=null)b.setContentIntent(PendingIntent.getActivity(getContext(),ID,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE));
        // Android's standard template controls the bar thickness. A small decorated
        // custom view gives us a clearer track and retains the native countdown.
        // Custom RemoteViews are not eligible for promoted Live Updates.
        try{
            RemoteViews view=new RemoteViews(getContext().getPackageName(),R.layout.gym_rest_notification);
            view.setChronometer(R.id.gym_rest_countdown,endElapsed,null,true);
            view.setChronometerCountDown(R.id.gym_rest_countdown,true);
            view.setImageViewBitmap(R.id.gym_rest_progress,progressImage(remaining));
            b.setShowWhen(false).setUsesChronometer(false)
                .setStyle(new Notification.DecoratedCustomViewStyle())
                .setCustomContentView(view).setCustomBigContentView(view);
            manager().notify(ID,b.build());
        }catch(RuntimeException e){
            android.util.Log.w("GymRestTimer","Custom notification failed; using standard template",e);
            try{
                b.setCustomContentView(null).setCustomBigContentView(null).setStyle(null)
                    .setShowWhen(true).setUsesChronometer(true);
                manager().notify(ID,b.build());
            }catch(RuntimeException failure){clear();return;}
        }
        handler.postDelayed(tick,Math.min(UPDATE_MS,left));
    }
    private Bitmap progressImage(int remaining){
        // A slim, density-independent image view stretches the 800-pixel track
        // to its available width. The bitmap is tiny and has a smooth subpixel edge.
        int w=800,h=24;
        Bitmap bitmap=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(bitmap);
        Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor((accent & 0x00ffffff) | 0x38000000);
        canvas.drawRoundRect(new RectF(0,0,w,h),h/2f,h/2f,paint);
        paint.setColor(accent);
        canvas.drawRoundRect(new RectF(0,0,Math.max(1,w*remaining/1000f),h),h/2f,h/2f,paint);
        return bitmap;
    }
    private void clear(){
        running=false;handler.removeCallbacks(tick);manager().cancel(ID);
        if(active==this)active=null;
    }
    @PluginMethod public void stop(PluginCall call){
        getActivity().runOnUiThread(()->{clear();call.resolve();});
    }
    @Override protected void handleOnDestroy(){clear();super.handleOnDestroy();}
    public static class DismissReceiver extends BroadcastReceiver {
        @Override public void onReceive(Context context,Intent intent){
            GymRestTimerPlugin p=active;
            if(p!=null&&p.session==intent.getLongExtra("session",-1)){
                p.dismissedSession=p.session;p.clear();
            }
        }
    }
}
