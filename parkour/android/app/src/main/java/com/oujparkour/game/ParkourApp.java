package com.oujparkour.game;

import android.app.Application;

/** Installs the crash recorder before any activity code runs. */
public final class ParkourApp extends Application {

    @Override
    public void onCreate() {
        super.onCreate();
        CrashLog.install(this);
    }
}
