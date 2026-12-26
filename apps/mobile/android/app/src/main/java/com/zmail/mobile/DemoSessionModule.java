package com.zmail.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Local demo identity only. Never stores passwords or server credentials. */
public final class DemoSessionModule extends ReactContextBaseJavaModule {
    private static final String FILE = "zmail_mobile_demo";
    private static final String KEY = "session_v1";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    DemoSessionModule(ReactApplicationContext context) { super(context); }
    @Override public String getName() { return "DemoSession"; }
    private SharedPreferences preferences() {
        return getReactApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }
    @ReactMethod public void read(Promise promise) {
        executor.execute(() -> {
            try { promise.resolve(preferences().getString(KEY, null)); }
            catch (Exception error) { promise.reject("storage-read", "Unable to restore demo session", error); }
        });
    }
    @ReactMethod public void write(String value, Promise promise) {
        executor.execute(() -> {
            try {
                if (!preferences().edit().putString(KEY, value).commit()) {
                    promise.reject("storage-write", "Unable to persist demo session"); return;
                }
                promise.resolve(null);
            } catch (Exception error) { promise.reject("storage-write", "Unable to persist demo session", error); }
        });
    }
    @ReactMethod public void clear(Promise promise) {
        executor.execute(() -> {
            try {
                if (!preferences().edit().remove(KEY).commit()) {
                    promise.reject("storage-clear", "Unable to clear demo session"); return;
                }
                promise.resolve(null);
            } catch (Exception error) { promise.reject("storage-clear", "Unable to clear demo session", error); }
        });
    }
    @Override public void invalidate() { executor.shutdown(); super.invalidate(); }
}
