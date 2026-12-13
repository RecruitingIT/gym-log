package fit.gymlog.app;

import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.HeartRateRecord;
import android.os.Build;
import android.os.OutcomeReceiver;
import android.os.ext.SdkExtensions;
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

@CapacitorPlugin(name = "GymHealth", permissions = {
    @Permission(alias = "heartRate", strings = {"android.permission.health.READ_HEART_RATE"}),
    @Permission(alias = "history", strings = {"android.permission.health.READ_HEALTH_DATA_HISTORY"})
})
public class GymHealthPlugin extends Plugin {
    @PluginMethod
    public void readHeartRate(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34) {
            call.reject("This Health Connect feature requires Android 14 or later.");
            return;
        }
        if (getPermissionState("heartRate") != PermissionState.GRANTED) {
            requestPermissionForAlias("heartRate", call, "heartRatePermission");
            return;
        }
        read(call);
    }

    @PermissionCallback
    private void heartRatePermission(PluginCall call) {
        if (getPermissionState("heartRate") == PermissionState.GRANTED) read(call);
        else call.reject("Heart-rate access was not granted. You can allow it in Health Connect settings.");
    }

    private boolean historyAvailable() {
        return Build.VERSION.SDK_INT >= 35 ||
            (Build.VERSION.SDK_INT == 34 && SdkExtensions.getExtensionVersion(34) >= 13);
    }

    @PermissionCallback
    private void historyPermission(PluginCall call) {
        if (getPermissionState("history") == PermissionState.GRANTED) read(call);
        else call.reject("Older heart-rate data requires additional history access. You can allow it in Health Connect settings.");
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
        var builder = new ReadRecordsRequestUsingFilters.Builder<>(HeartRateRecord.class)
            .setTimeRangeFilter(new TimeInstantRangeFilter.Builder()
                .setStartTime(Instant.ofEpochMilli(from)).setEndTime(Instant.ofEpochMilli(to)).build());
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
                        // Recent history is already covered by the normal heart-rate permission.
                        // Only ask for expanded access after an older-date read fails.
                        if (from < System.currentTimeMillis() - 30L * 24 * 60 * 60 * 1000
                                && historyAvailable()
                                && getPermissionState("history") != PermissionState.GRANTED
                                && error.getErrorCode() == HealthConnectException.ERROR_SECURITY) {
                            requestPermissionForAlias("history", call, "historyPermission");
                            return;
                        }
                        call.reject("Health Connect could not read this window. Check your permissions and try a recent workout.");
                    }
                });
        } catch (RuntimeException error) {
            call.reject("Health Connect could not read heart-rate data on this phone.");
        }
    }
}
