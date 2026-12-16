package uk.co.loglotechnologies.gymlog;

import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.HeartRateRecord;
import android.os.Build;
import android.os.OutcomeReceiver;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.time.Instant;
import java.time.ZoneId;

@CapacitorPlugin(name = "GymHealth", permissions = {
    @Permission(alias = "heartRate", strings = {"android.permission.health.READ_HEART_RATE"})
})
public class GymHealthPlugin extends Plugin {
    @PluginMethod
    public void readHeartRate(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34) {
            call.reject("This Health Connect feature requires Android 14 or later.");
            return;
        }
        if (getPermissionState("heartRate") != PermissionState.GRANTED) {
            // Opening a session must never launch a permission dialog on its own.
            if (Boolean.TRUE.equals(call.getBoolean("requestAccess", false))) {
                requestPermissionForAlias("heartRate", call, "heartRatePermission");
            } else {
                call.reject("Allow Gym Log to read heart rate in Health Connect.", "HEART_RATE_ACCESS");
            }
            return;
        }
        read(call);
    }

    @PermissionCallback
    private void heartRatePermission(PluginCall call) {
        if (getPermissionState("heartRate") == PermissionState.GRANTED) read(call);
        else call.reject("Heart-rate access was not granted. You can allow it in Health Connect settings.");
    }

    private void read(PluginCall call) {
        Long from = call.getLong("from"), to = call.getLong("to");
        if (from == null || to == null || from <= 0 || to <= from || to - from > 172800000L) {
            call.reject("Choose a valid workout time window.");
            return;
        }
        HealthConnectManager manager = getContext().getSystemService(HealthConnectManager.class);
        if (manager == null) {
            call.reject("Health Connect is unavailable on this phone.");
            return;
        }
        readPage(call, manager, from, to, null, new JSArray());
    }

    private void readPage(PluginCall call, HealthConnectManager manager, long from, long to,
                          Long token, JSArray samples) {
        // Watches may batch several hours of samples in a record that starts
        // before the workout. Only pass the requested interval to the WebView.
        ZoneId zone = ZoneId.systemDefault();
        Instant dayStart = Instant.ofEpochMilli(from).atZone(zone).toLocalDate()
            .atStartOfDay(zone).toInstant();
        var builder = new ReadRecordsRequestUsingFilters.Builder<>(HeartRateRecord.class)
            .setTimeRangeFilter(new TimeInstantRangeFilter.Builder()
                .setStartTime(dayStart).setEndTime(Instant.ofEpochMilli(to)).build());
        if (token != null) builder.setPageToken(token);
        try {
            manager.readRecords(builder.build(), getContext().getMainExecutor(),
                new OutcomeReceiver<ReadRecordsResponse<HeartRateRecord>, HealthConnectException>() {
                    @Override public void onResult(ReadRecordsResponse<HeartRateRecord> result) {
                        for (var record : result.getRecords()) {
                            String source = record.getMetadata().getDataOrigin().getPackageName();
                            for (var sample : record.getSamples()) {
                                long at = sample.getTime().toEpochMilli();
                                if (at < from || at >= to) continue;
                                samples.put(new JSObject().put("at", at)
                                    .put("bpm", sample.getBeatsPerMinute()).put("source", source));
                            }
                        }
                        long next = result.getNextPageToken();
                        if (next != -1 && (token == null || next != token)) {
                            readPage(call, manager, from, to, next, samples);
                        } else call.resolve(new JSObject().put("samples", samples));
                    }

                    @Override public void onError(HealthConnectException error) {
                        call.reject("Health Connect could not read this window. Check your permissions and try a recent workout.");
                    }
                });
        } catch (RuntimeException error) {
            call.reject("Health Connect could not read heart-rate data on this phone.");
        }
    }
}
