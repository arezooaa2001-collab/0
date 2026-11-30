# R8 is used only to drop unreachable code (mostly kotlin-stdlib, pulled in by
# androidx.core:core-splashscreen). Names and line numbers stay intact so the crash
# log (AndroidBridge.readCrashLog) is readable without a mapping file.
-dontobfuscate
-dontoptimize
-keepattributes SourceFile,LineNumberTable,RuntimeVisibleAnnotations

# window.AndroidBridge: the WebView looks these methods up by reflection.
-keepclassmembers class com.oujparkour.game.AndroidBridge {
    @android.webkit.JavascriptInterface public *;
}
