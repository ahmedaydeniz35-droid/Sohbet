package com.altili.sohbet;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AltiliNotificationsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
