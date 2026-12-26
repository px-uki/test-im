package com.zmail.mobile;

import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import com.facebook.react.ReactActivity;
import com.facebook.react.ReactActivityDelegate;
import com.facebook.react.defaults.DefaultReactActivityDelegate;

public final class MainActivity extends ReactActivity {
    @Override protected String getMainComponentName() { return "ZmailMobile"; }
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(null);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        }
        View content = findViewById(android.R.id.content);
        content.setBackgroundColor(android.graphics.Color.WHITE);
        content.setOnApplyWindowInsetsListener((root, windowInsets) -> {
            int left, top, right, bottom;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = windowInsets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                left = bars.left; top = bars.top; right = bars.right; bottom = bars.bottom;
            } else {
                left = windowInsets.getSystemWindowInsetLeft();
                top = windowInsets.getSystemWindowInsetTop();
                right = windowInsets.getSystemWindowInsetRight();
                bottom = windowInsets.getSystemWindowInsetBottom();
            }
            // Replace padding on every dispatch so rotations never accumulate insets.
            // All React screens share this physical-pixel boundary; RN handles the keyboard.
            root.setPadding(left, top, right, bottom);
            return windowInsets;
        });
        content.requestApplyInsets();
    }
    @Override protected ReactActivityDelegate createReactActivityDelegate() {
        return new DefaultReactActivityDelegate(this, getMainComponentName(), false);
    }
}
