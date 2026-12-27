package com.camera250.app;

import android.content.Context;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.util.Range;
import android.util.SizeF;

import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/**
 * The phone's real lenses, found from their own optics (focal length, sensor size, closest
 * focus). Many phones (e.g. Samsung Galaxy A71) keep the ultra-wide and macro lenses off the
 * camera list the browser engine sees; Camera2 can still reach them here. A lens is reported
 * only if it really exists.
 */
final class Lenses {
    /** A lens the app opens natively, and how its view compares with the main camera (0.55 = 0.55x). */
    static final class Lens {
        String id;
        float zoom = 1f;
        boolean zoomRatio; // the main camera itself zooms out below 1x (Android 11+)
        double focusCm;    // macro: how close it focuses (0: not reported)
        boolean verify;    // macro found from its build alone: confirmed by its focus once open
    }

    String mainId;
    double mainFov;
    String frontId;
    double frontFov;
    Lens ultra;
    Lens macro;

    private static Lenses cached;

    private Lenses() {}

    /** A macro lens that turned out not to focus close is no longer offered. */
    static synchronized void dropMacro(Lens lens) {
        if (cached != null && cached.macro == lens) cached.macro = null;
    }

    static synchronized Lenses get(Context context) {
        if (cached == null) {
            cached = new Lenses();
            try {
                cached.find((CameraManager) context.getSystemService(Context.CAMERA_SERVICE));
            } catch (Exception ignored) {
                // nothing found
            }
        }
        return cached;
    }

    /** {"main":{"id","fov"},"front":{...},"ultra":{"min"},"macro":{"zoom"}} for the page. */
    String toJson() {
        StringBuilder sb = new StringBuilder("{");
        if (mainId != null) sb.append(String.format(Locale.US, "\"main\":{\"fov\":%.2f},", mainFov));
        if (frontId != null) sb.append(String.format(Locale.US, "\"front\":{\"fov\":%.2f},", frontFov));
        if (ultra != null) sb.append(String.format(Locale.US, "\"ultra\":{\"min\":%.2f,\"ratio\":%b},", ultra.zoom, ultra.zoomRatio));
        if (macro != null) sb.append(String.format(Locale.US, "\"macro\":{\"zoom\":%.2f,\"cm\":%.1f},", macro.zoom, macro.focusCm));
        if (sb.length() > 1) sb.setLength(sb.length() - 1);
        return sb.append('}').toString();
    }

    private void find(CameraManager manager) throws Exception {
        // Listed ids first, then hidden ids some vendors still allow apps to open.
        Set<String> ids = new LinkedHashSet<String>();
        for (String id : manager.getCameraIdList()) ids.add(id);
        for (int i = 0; i < 64; i++) ids.add(String.valueOf(i));

        CameraCharacteristics mainChars = null;
        String wideId = null;
        double wideFov = 0;
        String macroId = null;
        double macroFocus = 0;
        double macroFov = 0;
        double mainFocus = 0;
        // Fixed-focus small back cameras (e.g. the Galaxy A71's 5 MP macro), when no lens says it
        // focuses close: a macro lens if it is not a depth/monochrome sensor.
        String fixedId = null;
        double fixedFov = 0;
        long fixedPixels = 0;
        for (String id : ids) {
            CameraCharacteristics c;
            try {
                c = manager.getCameraCharacteristics(id);
            } catch (Exception notThere) {
                continue;
            }
            if (!isColorCamera(c)) continue; // e.g. depth sensors
            Integer facing = c.get(CameraCharacteristics.LENS_FACING);
            double fov = horizontalFov(c);
            if (facing == null || fov <= 0) continue;
            if (facing == CameraCharacteristics.LENS_FACING_FRONT) {
                if (frontId == null) { frontId = id; frontFov = fov; }
                continue;
            }
            if (facing != CameraCharacteristics.LENS_FACING_BACK) continue;
            if (mainId == null) {
                // The first back camera is the main one (the one every app opens by default).
                mainId = id;
                mainFov = fov;
                mainChars = c;
                mainFocus = closestFocus(c);
                continue;
            }
            if (fov > wideFov) { wideId = id; wideFov = fov; }
            double focus = closestFocus(c);
            if (focus > macroFocus) { macroId = id; macroFocus = focus; macroFov = fov; }
            long pixels = pixelCount(c);
            if (isFixedFocus(c) && !isDepthOrMono(c) && pixels > 0 && pixels <= 8500000L && fov <= mainFov * 1.2
                    && (fixedId == null || pixels > fixedPixels)) {
                fixedId = id;
                fixedFov = fov;
                fixedPixels = pixels;
            }
        }
        if (mainId == null) return;

        // A real ultra-wide is clearly wider than the main camera (typically ~120 vs ~75 degrees).
        if (wideId != null && wideFov > mainFov * 1.25) {
            ultra = new Lens();
            ultra.id = wideId;
            ultra.zoom = (float) (Math.round(Math.tan(Math.toRadians(mainFov / 2)) / Math.tan(Math.toRadians(wideFov / 2)) * 100) / 100.0);
        } else {
            // Android 11+: a logical camera can zoom below 1x by switching to its ultra-wide lens.
            Range<?> range = zoomRatioRange(mainChars);
            if (range != null && ((Number) range.getLower()).floatValue() < 0.95f) {
                ultra = new Lens();
                ultra.id = mainId;
                ultra.zoomRatio = true;
                ultra.zoom = ((Number) range.getLower()).floatValue();
            }
        }

        // A real macro lens focuses much closer than the main camera: under ~8 cm (12+ diopters).
        if (macroId != null && !macroId.equals(wideId) && macroFocus >= 12 && macroFocus > mainFocus * 1.3) {
            macro = new Lens();
            macro.id = macroId;
            macro.focusCm = 100.0 / macroFocus;
            macro.zoom = (float) (Math.round(Math.tan(Math.toRadians(mainFov / 2)) / Math.tan(Math.toRadians(macroFov / 2)) * 100) / 100.0);
        } else if (fixedId != null && !fixedId.equals(wideId)) {
            macro = new Lens();
            macro.id = fixedId;
            macro.verify = true;
            macro.zoom = (float) (Math.round(Math.tan(Math.toRadians(mainFov / 2)) / Math.tan(Math.toRadians(fixedFov / 2)) * 100) / 100.0);
        }
    }

    private static boolean isFixedFocus(CameraCharacteristics c) {
        Float min = c.get(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE);
        if (min != null && min > 0) return false;
        int[] af = c.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES);
        if (af == null) return true;
        for (int m : af) if (m != CameraCharacteristics.CONTROL_AF_MODE_OFF) return false;
        return true;
    }

    private static boolean isDepthOrMono(CameraCharacteristics c) {
        int[] caps = c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES);
        if (caps == null) return false;
        // DEPTH_OUTPUT = 8, MONOCHROME = 12 (API 28; compared by value, we compile against API 23)
        for (int cap : caps) if (cap == 8 || cap == 12) return true;
        return false;
    }

    private static long pixelCount(CameraCharacteristics c) {
        android.util.Size px = c.get(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE);
        return px == null ? 0 : (long) px.getWidth() * px.getHeight();
    }

    private static boolean isColorCamera(CameraCharacteristics c) {
        int[] caps = c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES);
        if (caps == null) return true;
        for (int cap : caps) if (cap == CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_BACKWARD_COMPATIBLE) return true;
        return false;
    }

    // Closest focus in diopters (1 / metres). Fixed-focus lenses report 0 there; their hyperfocal
    // distance tells how close they are made to focus.
    private static double closestFocus(CameraCharacteristics c) {
        Float min = c.get(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE);
        Float hyper = c.get(CameraCharacteristics.LENS_INFO_HYPERFOCAL_DISTANCE);
        double a = min == null ? 0 : min;
        double b = hyper == null ? 0 : hyper;
        return a > 0 ? a : b;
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
        if (c == null) return null;
        try {
            Object key = CameraCharacteristics.class.getField("CONTROL_ZOOM_RATIO_RANGE").get(null);
            return (Range<?>) c.get((CameraCharacteristics.Key) key);
        } catch (Exception e) {
            return null;
        }
    }
}
