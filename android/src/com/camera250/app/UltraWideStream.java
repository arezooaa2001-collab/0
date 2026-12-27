package com.camera250.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.CaptureResult;
import android.hardware.camera2.TotalCaptureResult;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Range;
import android.util.Size;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.ByteBuffer;
import java.util.Arrays;

/**
 * The real ultra-wide lens (see UltraWide) streamed into the Camera page as JPEG frames, so
 * the page uses it exactly like any other camera: every mode, effect, the stabilizer and
 * recording. The page fetches frames from /uw/frame and full-resolution stills from /uw/still
 * (served by MainActivity). Frames are in the sensor's own orientation; the page turns them.
 */
final class UltraWideStream {
    interface Events {
        void onEvent(String type, String message);
    }

    private final Activity activity;
    private final Events events;
    private Lenses.Lens info;
    private boolean realtimeClock;
    private CameraDevice device;
    private CameraCaptureSession session;
    private CameraCharacteristics chars;
    private ImageReader yuvReader;
    private ImageReader jpegReader;
    private HandlerThread thread;
    private Handler bg;
    private boolean wanted;
    private boolean night;
    private int sensorOrientation = 90;

    private final Object lock = new Object();
    private byte[] frame;
    private long seq;
    private long frameTime; // sensor timestamp (ns), same clock as the gyroscope when realtimeClock
    private byte[] still;
    private long stillSeq;

    UltraWideStream(Activity activity, Events events) {
        this.activity = activity;
        this.events = events;
    }

    static File inboxDir(Context c) {
        File dir = new File(c.getFilesDir(), "inbox");
        if (!dir.isDirectory()) dir.mkdirs();
        return dir;
    }

    boolean isActive() {
        return wanted;
    }

    int sensorOrientation() {
        return sensorOrientation;
    }

    // ------------------------------------------------------------------ control
    /** Streams the given lens (ultra-wide or macro); switching lens restarts the stream. */
    synchronized void start(Lenses.Lens lens, boolean nightMode) {
        night = nightMode;
        if (wanted && info == lens) {
            updateRepeating();
            return;
        }
        if (wanted) stop();
        info = lens;
        if (info == null) {
            events.onEvent("error", "این لنز روی این دستگاه نیست");
            return;
        }
        wanted = true;
        thread = new HandlerThread("ultrawide");
        thread.start();
        bg = new Handler(thread.getLooper());
        openCamera();
    }

    synchronized void setNight(boolean nightMode) {
        night = nightMode;
        updateRepeating();
    }

    synchronized void stop() {
        if (!wanted) return;
        wanted = false;
        if (session != null) {
            try { session.close(); } catch (Exception ignored) { /* closed */ }
            session = null;
        }
        if (device != null) {
            device.close();
            device = null;
        }
        if (yuvReader != null) { yuvReader.close(); yuvReader = null; }
        if (jpegReader != null) { jpegReader.close(); jpegReader = null; }
        if (thread != null) {
            thread.quitSafely();
            thread = null;
            bg = null;
        }
        synchronized (lock) {
            frame = null;
            lock.notifyAll();
        }
    }

    // ------------------------------------------------------------------ frames for the page
    /** Blocks until a frame newer than `after` exists (or the timeout); returns {seq, jpeg} or null. */
    /** "x-timestamp" header value: the frame's sensor time in ns, when it shares the gyroscope's clock. */
    String frameTimeHeader(long time) {
        return realtimeClock ? String.valueOf(time) : "";
    }

    Object[] waitFrame(long after, long timeoutMs) {
        long end = System.currentTimeMillis() + timeoutMs;
        synchronized (lock) {
            while (wanted && (frame == null || seq <= after)) {
                long left = end - System.currentTimeMillis();
                if (left <= 0) return null;
                try { lock.wait(left); } catch (InterruptedException e) { return null; }
            }
            return frame == null ? null : new Object[]{seq, frame, frameTime};
        }
    }

    /** Takes a full-resolution still and waits for it (up to the timeout). */
    byte[] takeStill(long timeoutMs) {
        long before;
        synchronized (lock) { before = stillSeq; }
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                captureStill();
            }
        });
        long end = System.currentTimeMillis() + timeoutMs;
        synchronized (lock) {
            while (wanted && stillSeq == before) {
                long left = end - System.currentTimeMillis();
                if (left <= 0) return null;
                try { lock.wait(left); } catch (InterruptedException e) { return null; }
            }
            return stillSeq == before ? null : still;
        }
    }

    // ------------------------------------------------------------------ camera
    private void openCamera() {
        if (activity.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            fail("اجازه دوربین داده نشده است");
            return;
        }
        CameraManager manager = (CameraManager) activity.getSystemService(Context.CAMERA_SERVICE);
        try {
            chars = manager.getCameraCharacteristics(info.id);
            StreamConfigurationMap map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Integer so = chars.get(CameraCharacteristics.SENSOR_ORIENTATION);
            sensorOrientation = so == null ? 90 : so;
            Integer src = chars.get(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE);
            realtimeClock = src != null && src == CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE_REALTIME;
            Size jpeg = largest(map.getOutputSizes(ImageFormat.JPEG));
            // Stream frames with the same aspect as the full sensor, so stills line up with them.
            Size yuv = pick(map.getOutputSizes(ImageFormat.YUV_420_888), 1600, (float) jpeg.getWidth() / jpeg.getHeight());
            yuvReader = ImageReader.newInstance(yuv.getWidth(), yuv.getHeight(), ImageFormat.YUV_420_888, 3);
            yuvReader.setOnImageAvailableListener(new ImageReader.OnImageAvailableListener() {
                @Override
                public void onImageAvailable(ImageReader reader) {
                    encodeFrame(reader);
                }
            }, bg);
            jpegReader = ImageReader.newInstance(jpeg.getWidth(), jpeg.getHeight(), ImageFormat.JPEG, 2);
            jpegReader.setOnImageAvailableListener(new ImageReader.OnImageAvailableListener() {
                @Override
                public void onImageAvailable(ImageReader reader) {
                    Image img = reader.acquireLatestImage();
                    if (img == null) return;
                    try {
                        ByteBuffer b = img.getPlanes()[0].getBuffer();
                        byte[] bytes = new byte[b.remaining()];
                        b.get(bytes);
                        synchronized (lock) {
                            still = bytes;
                            stillSeq++;
                            lock.notifyAll();
                        }
                    } finally {
                        img.close();
                    }
                }
            }, bg);
            manager.openCamera(info.id, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(CameraDevice d) {
                    if (!wanted) { d.close(); return; }
                    device = d;
                    startSession();
                }

                @Override
                public void onDisconnected(CameraDevice d) {
                    d.close();
                    device = null;
                }

                @Override
                public void onError(CameraDevice d, int error) {
                    d.close();
                    device = null;
                    fail("این لنز برای برنامه‌ها باز نشد (خطای " + error + ")");
                }
            }, bg);
        } catch (Exception e) {
            fail("این لنز برای برنامه‌ها باز نشد");
        }
    }

    private void startSession() {
        try {
            device.createCaptureSession(Arrays.asList(yuvReader.getSurface(), jpegReader.getSurface()), new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession s) {
                    session = s;
                    updateRepeating();
                    events.onEvent("ready", "{\"so\":" + sensorOrientation + "}");
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession s) {
                    fail("پیش‌نمایش این لنز شروع نشد");
                }
            }, bg);
        } catch (Exception e) {
            fail("این لنز برای برنامه‌ها باز نشد");
        }
    }

    private void configure(CaptureRequest.Builder b) {
        if (hasMode(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)) {
            b.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
        }
        // The lens's optical stabilizer, if it has one (the page adds its own stabilization).
        if (hasMode(CameraCharacteristics.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION, CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_ON)) {
            b.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE, CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_ON);
        }
        if (info.zoomRatio) setZoomRatio(b, info.zoom);
        if (night) {
            // Night: brighter exposure and a lower frame rate so each frame can expose longer.
            Range<Integer> ec = chars.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_RANGE);
            if (ec != null && ec.getUpper() > 0) b.set(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION, Math.round(ec.getUpper() * 0.6f));
            Range<Integer>[] ranges = chars.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
            if (ranges != null) {
                Range<Integer> best = null;
                for (Range<Integer> r : ranges) if (r.getUpper() >= 24 && (best == null || r.getLower() < best.getLower())) best = r;
                if (best != null) b.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, best);
            }
        }
    }

    private synchronized void updateRepeating() {
        if (session == null || device == null || bg == null) return;
        try {
            CaptureRequest.Builder b = device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            b.addTarget(yuvReader.getSurface());
            configure(b);
            session.setRepeatingRequest(b.build(), info.verify ? verifyMacro : null, bg);
        } catch (Exception ignored) {
            // closing
        }
    }

    // A macro lens found from its build alone: its fixed focus distance, as the camera reports it
    // once running, must be close (a far-focused fixed lens would be a depth or other camera).
    private final CameraCaptureSession.CaptureCallback verifyMacro = new CameraCaptureSession.CaptureCallback() {
        private int seen;

        @Override
        public void onCaptureCompleted(CameraCaptureSession s, CaptureRequest request, TotalCaptureResult result) {
            if (++seen != 5) return;
            Float d = result.get(CaptureResult.LENS_FOCUS_DISTANCE);
            if (d != null && d > 0 && d < 6f) {
                info.verify = false;
                Lenses.Lens wrong = info;
                fail("لنز ماکروی واقعی روی این گوشی پیدا نشد");
                Lenses.dropMacro(wrong);
            } else if (d != null && d > 0) {
                info.focusCm = 100.0 / d;
            }
        }
    };

    private synchronized void captureStill() {
        if (session == null || device == null || bg == null) return;
        try {
            CaptureRequest.Builder b = device.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);
            b.addTarget(jpegReader.getSurface());
            configure(b);
            b.set(CaptureRequest.JPEG_ORIENTATION, 0); // same orientation as the stream frames
            b.set(CaptureRequest.JPEG_QUALITY, (byte) 95);
            session.capture(b.build(), null, bg);
        } catch (Exception ignored) {
            // the page falls back to the stream frame
        }
    }

    private void encodeFrame(ImageReader reader) {
        Image img = reader.acquireLatestImage();
        if (img == null) return;
        try {
            int w = img.getWidth();
            int h = img.getHeight();
            byte[] nv21 = toNv21(img);
            ByteArrayOutputStream out = new ByteArrayOutputStream(w * h / 4);
            new YuvImage(nv21, ImageFormat.NV21, w, h, null).compressToJpeg(new Rect(0, 0, w, h), 85, out);
            long ts = img.getTimestamp();
            synchronized (lock) {
                frame = out.toByteArray();
                frameTime = ts;
                seq++;
                lock.notifyAll();
            }
        } catch (Exception ignored) {
            // skip this frame
        } finally {
            img.close();
        }
    }

    private static byte[] toNv21(Image image) {
        int w = image.getWidth();
        int h = image.getHeight();
        Image.Plane[] p = image.getPlanes();
        byte[] out = new byte[w * h * 3 / 2];
        ByteBuffer y = p[0].getBuffer();
        int yRow = p[0].getRowStride();
        int yPix = p[0].getPixelStride();
        int pos = 0;
        for (int r = 0; r < h; r++) {
            int base = r * yRow;
            if (yPix == 1) {
                y.position(base);
                y.get(out, pos, w);
                pos += w;
            } else {
                for (int c = 0; c < w; c++) out[pos++] = y.get(base + c * yPix);
            }
        }
        ByteBuffer u = p[1].getBuffer();
        ByteBuffer v = p[2].getBuffer();
        int uvRow = p[1].getRowStride();
        int uvPix = p[1].getPixelStride();
        for (int r = 0; r < h / 2; r++) {
            int base = r * uvRow;
            for (int c = 0; c < w / 2; c++) {
                int i = base + c * uvPix;
                out[pos++] = v.get(i);
                out[pos++] = u.get(i);
            }
        }
        return out;
    }

    private void fail(final String message) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                stop();
                events.onEvent("error", message);
            }
        });
    }

    private boolean hasMode(CameraCharacteristics.Key<int[]> key, int mode) {
        int[] modes = chars == null ? null : chars.get(key);
        if (modes == null) return false;
        for (int m : modes) if (m == mode) return true;
        return false;
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static void setZoomRatio(CaptureRequest.Builder b, float ratio) {
        try {
            Object key = CaptureRequest.class.getField("CONTROL_ZOOM_RATIO").get(null);
            b.set((CaptureRequest.Key) key, ratio);
        } catch (Exception ignored) {
            // not supported
        }
    }

    private static Size largest(Size[] sizes) {
        Size best = sizes[0];
        for (Size s : sizes) if ((long) s.getWidth() * s.getHeight() > (long) best.getWidth() * best.getHeight()) best = s;
        return best;
    }

    // Largest size no wider than maxW, preferring the given aspect ratio.
    private static Size pick(Size[] sizes, int maxW, float aspect) {
        Size best = null;
        for (Size s : sizes) {
            int w = Math.max(s.getWidth(), s.getHeight());
            int h = Math.min(s.getWidth(), s.getHeight());
            if (w > maxW) continue;
            boolean match = Math.abs((float) w / h - Math.max(aspect, 1 / aspect)) < 0.02f;
            if (best == null) { best = s; continue; }
            int bw = Math.max(best.getWidth(), best.getHeight());
            int bh = Math.min(best.getWidth(), best.getHeight());
            boolean bestMatch = Math.abs((float) bw / bh - Math.max(aspect, 1 / aspect)) < 0.02f;
            if ((match && !bestMatch) || (match == bestMatch && w * h > bw * bh)) best = s;
        }
        return best != null ? best : sizes[0];
    }
}
