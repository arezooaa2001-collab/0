package com.camera250.app;

import android.content.Context;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.util.Range;
import android.util.SizeF;

import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Finds a real ultra-wide rear lens from the cameras' own optics (focal length and sensor size).
 * Many phones (e.g. Samsung Galaxy A71) keep the ultra-wide off the camera list that the
 * browser engine sees, so the WebView cannot open it; Camera2 can still reach it here.
 * Nothing is reported unless the lens really exists.
 */
final class UltraWide {
    /** Camera id to open, and how wide it is compared with the main camera (e.g. 0.55 = 0.55x). */
    static final class Info {
        String id;
        float minZoom;
        boolean zoomRatio; // true: the main camera itself zooms out below 1x
    }

    private static Info cached;
    private static boolean detected;

    private UltraWide() {}

    static synchronized Info detect(Context context) {
        if (detected) return cached;
        detected = true;
        try {
            cached = find((CameraManager) context.getSystemService(Context.CAMERA_SERVICE));
        } catch (Exception e) {
            cached = null;
        }
        return cached;
    }

    private static Info find(CameraManager manager) throws Exception {
        // Listed ids first, then hidden ids some vendors still allow apps to open.
        Set<String> ids = new LinkedHashSet<String>();
        for (String id : manager.getCameraIdList()) ids.add(id);
        for (int i = 0; i < 64; i++) ids.add(String.valueOf(i));

        String mainId = null;
        double mainFov = 0;
        String wideId = null;
        double wideFov = 0;
        CameraCharacteristics mainChars = null;
        for (String id : ids) {
            CameraCharacteristics c;
            try {
                c = manager.getCameraCharacteristics(id);
            } catch (Exception notThere) {
                continue;
            }
            Integer facing = c.get(CameraCharacteristics.LENS_FACING);
            if (facing == null || facing != CameraCharacteristics.LENS_FACING_BACK) continue;
            double fov = horizontalFov(c);
            if (fov <= 0) continue;
            if (mainId == null) {
                // The first back camera is the main one (the one every app opens by default).
                mainId = id;
                mainFov = fov;
                mainChars = c;
            } else if (fov > wideFov) {
                wideId = id;
                wideFov = fov;
            }
        }
        if (mainId == null) return null;

        // A real ultra-wide is clearly wider than the main camera (typically ~120 vs ~75 degrees).
        if (wideId != null && wideFov > mainFov * 1.25) {
            Info info = new Info();
            info.id = wideId;
            info.zoomRatio = false;
            double ratio = Math.tan(Math.toRadians(mainFov / 2)) / Math.tan(Math.toRadians(wideFov / 2));
            info.minZoom = (float) (Math.round(ratio * 100) / 100.0);
            return info;
        }

        // Android 11+: a logical camera can zoom below 1x by switching to its ultra-wide lens.
        Range<?> range = zoomRatioRange(mainChars);
        if (range != null) {
            float lower = ((Number) range.getLower()).floatValue();
            if (lower < 0.95f) {
                Info info = new Info();
                info.id = mainId;
                info.zoomRatio = true;
                info.minZoom = lower;
                return info;
            }
        }
        return null;
    }

    static double horizontalFov(CameraCharacteristics c) {
        float[] focal = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
        SizeF sensor = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
        if (focal == null || focal.length == 0 || sensor == null) return 0;
        float f = focal[0];
        for (float x : focal) f = Math.min(f, x);
        if (f <= 0) return 0;
        double w = Math.max(sensor.getWidth(), sensor.getHeight());
        return Math.toDegrees(2 * Math.atan(w / (2 * f)));
    }

    // CONTROL_ZOOM_RATIO_RANGE exists from API 30; read it by reflection (we compile against API 23).
    @SuppressWarnings({"unchecked", "rawtypes"})
    static Range<?> zoomRatioRange(CameraCharacteristics c) {
        try {
            Object key = CameraCharacteristics.class.getField("CONTROL_ZOOM_RATIO_RANGE").get(null);
            return (Range<?>) c.get((CameraCharacteristics.Key) key);
        } catch (Exception e) {
            return null;
        }
    }
}
