package uk.co.loglotechnologies.gymlog;

import android.view.HapticFeedbackConstants;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="GymNavigation")
public class GymNavigationPlugin extends Plugin {
    private boolean backPending;

    @Override public void load() {
        getActivity().runOnUiThread(() -> getActivity().getOnBackPressedDispatcher().addCallback(
            getActivity(), new OnBackPressedCallback(true) {
                @Override public void handleOnBackPressed() {
                    if (backPending) return;
                    backPending = true;
                    getBridge().getWebView().evaluateJavascript(
                        "typeof window.gymLogAndroidBack === 'function' ? window.gymLogAndroidBack() : true",
                        result -> {
                            backPending = false;
                            // Do not finish the activity or discard a workout. Leave normally at Home.
                            if ("false".equals(result)) getActivity().moveTaskToBack(true);
                        }
                    );
                }
            }
        ));
    }

    @PluginMethod public void homePress(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            // No ignore-global-setting flag: obey Android's touch haptic preference.
            boolean played = getBridge().getWebView().performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
            call.resolve(new JSObject().put("played", played));
        });
    }
}
