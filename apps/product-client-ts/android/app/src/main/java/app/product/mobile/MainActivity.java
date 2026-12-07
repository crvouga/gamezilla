package app.product.mobile;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

public class MainActivity extends BridgeActivity {

    @CapacitorPlugin(name = "SystemChrome")
    public static class SystemChromePlugin extends Plugin {

        @PluginMethod
        public void setBackgroundColor(PluginCall call) {
            String hex = call.getString("color");
            if (hex == null || hex.isEmpty()) {
                call.reject("color is required");
                return;
            }
            final int parsed;
            try {
                parsed = Color.parseColor(hex);
            } catch (IllegalArgumentException error) {
                call.reject("Invalid color value");
                return;
            }
            getActivity().runOnUiThread(() -> {
                getActivity().getWindow().getDecorView().setBackgroundColor(parsed);
                call.resolve();
            });
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(StoreBillingPlugin.class);
        registerPlugin(SystemChromePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
