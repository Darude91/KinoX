package __PKG__;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ExternalPlayerPlugin.class);
        registerPlugin(CastPlugin.class);
        registerPlugin(RecordPlugin.class);
        // Altijd een schone start: geen herstel van een vorige sessie (Capacitor zou anders een oude plugin-aanroep/speler-resultaat terugspelen)
        super.onCreate(null);
    }
}
