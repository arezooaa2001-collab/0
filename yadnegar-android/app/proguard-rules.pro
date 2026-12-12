# ARCore and CameraX ship their own consumer rules.
-keep class com.google.ar.core.** { *; }
-dontwarn com.google.ar.core.**

# MediaPipe (hand finder) reaches its Java classes from native code and reads protobufs by reflection.
-keep class com.google.mediapipe.** { *; }
-keep class com.google.protobuf.** { *; }
-dontwarn com.google.mediapipe.**
-dontwarn com.google.protobuf.**
-dontwarn com.google.auto.value.**
-dontwarn javax.annotation.**
-dontwarn org.checkerframework.**
# MediaPipe sends usage statistics to Google (TasksStatsLogger -> datatransport). The app has no
# internet permission anyway; removing every call to the logger means nothing is even queued.
-assumenosideeffects interface com.google.mediapipe.tasks.core.logging.TasksStatsLogger {
    void log*(...);
    void record*(...);
}
-assumenosideeffects class com.google.mediapipe.tasks.core.logging.TasksStatsProtoLogger {
    public void log*(...);
    public void record*(...);
}
