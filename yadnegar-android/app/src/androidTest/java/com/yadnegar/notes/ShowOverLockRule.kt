package com.yadnegar.notes

import android.app.Activity
import android.app.Application
import android.os.Build
import android.os.Bundle
import androidx.test.core.app.ApplicationProvider
import org.junit.rules.TestRule
import org.junit.runner.Description
import org.junit.runners.model.Statement

/** Lets the app's screens show (and lay out) even when the test device is locked. */
class ShowOverLockRule : TestRule {
    /** The screen currently in front (for screens that never go idle, like the AR camera). */
    @Volatile
    var resumed: Activity? = null

    override fun apply(base: Statement, description: Description) = object : Statement() {
        override fun evaluate() {
            val app = ApplicationProvider.getApplicationContext<Application>()
            val cb = object : Application.ActivityLifecycleCallbacks {
                override fun onActivityPreCreated(a: Activity, b: Bundle?) {
                    if (Build.VERSION.SDK_INT >= 27) {
                        a.setShowWhenLocked(true)
                        a.setTurnScreenOn(true)
                    }
                }
                override fun onActivityCreated(a: Activity, b: Bundle?) {}
                override fun onActivityStarted(a: Activity) {}
                override fun onActivityResumed(a: Activity) {
                    resumed = a
                }
                override fun onActivityPaused(a: Activity) {}
                override fun onActivityStopped(a: Activity) {}
                override fun onActivitySaveInstanceState(a: Activity, b: Bundle) {}
                override fun onActivityDestroyed(a: Activity) {}
            }
            app.registerActivityLifecycleCallbacks(cb)
            try {
                base.evaluate()
            } finally {
                app.unregisterActivityLifecycleCallbacks(cb)
            }
        }
    }
}
