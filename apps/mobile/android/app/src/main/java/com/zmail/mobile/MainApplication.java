package com.zmail.mobile;

import android.app.Application;
import com.facebook.react.ReactApplication;
import com.facebook.react.ReactHost;
import com.facebook.react.ReactNativeHost;
import com.facebook.react.ReactPackage;
import com.facebook.react.defaults.DefaultReactNativeHost;
import com.facebook.react.shell.MainReactPackage;
import com.facebook.react.soloader.OpenSourceMergedSoMapping;
import com.facebook.soloader.SoLoader;
import java.util.Arrays;
import java.util.List;

public final class MainApplication extends Application implements ReactApplication {
    private final ReactNativeHost host = new DefaultReactNativeHost(this) {
        @Override public boolean getUseDeveloperSupport() { return BuildConfig.DEBUG; }
        @Override protected List<ReactPackage> getPackages() {
            return Arrays.asList(new MainReactPackage(), new DemoSessionPackage());
        }
        @Override protected String getJSMainModuleName() { return "index"; }
        @Override protected boolean isNewArchEnabled() { return false; }
        @Override protected Boolean isHermesEnabled() { return true; }
    };
    @Override public ReactNativeHost getReactNativeHost() { return host; }
    @Override public ReactHost getReactHost() { return null; }
    @Override public void onCreate() {
        super.onCreate();
        try {
            SoLoader.init(this, OpenSourceMergedSoMapping.INSTANCE);
        } catch (Exception error) {
            throw new IllegalStateException("Unable to initialize React Native", error);
        }
    }
}
