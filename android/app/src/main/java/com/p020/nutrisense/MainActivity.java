package com.p020.nutrisense;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // Without this the Back button closes the app from every screen. src/services/back.js decides what Back
    // does and answers false when there is nothing left to go back to.
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript("!!window.appBack && window.appBack()", (handled) -> {
                    if (!"true".equals(handled)) finish();
                });
            }
        });
    }
}
