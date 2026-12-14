package com.camera250.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.media.MediaRecorder;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Size;
import android.view.OrientationEventListener;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;

/**
 * The real ultra-wide lens (see UltraWide) drawn into a TextureView that sits behind the
 * transparent Camera page, so it is used from the page's own zoom bar and shutter.
 * Photos and videos go into the app's private inbox; the page moves them into its gallery.
 */
final class UltraWideCamera implements TextureView.SurfaceTextureListener {
    interface Events {
        void onEvent(String type, String message);
    }

    private final Activity activity;
    private final TextureView texture;
    private final Events events;
    private UltraWide.Info info;
    private float zoom = 0.5f;
    private boolean wanted;
    private CameraDevice device;
    private CameraCaptureSession session;
    private CaptureRequest.Builder request;
    private CameraCharacteristics chars;
    private ImageReader jpegReader;
    private MediaRecorder recorder;
    private File videoTmp;
    private boolean recording;
    private Size previewSize;
    private Size videoSize;
    private Rect activeArray;
    private int sensorOrientation;
    private int deviceOrientation;
    private HandlerThread thread;
    private Handler bg;
    private final OrientationEventListener orientation;

    UltraWideCamera(Activity activity, TextureView texture, Events events) {
        this.activity = activity;
        this.texture = texture;
        this.events = events;
        texture.setSurfaceTextureListener(this);
        orientation = new OrientationEventListener(activity) {
            @Override
            public void onOrientationChanged(int o) {
                if (o != ORIENTATION_UNKNOWN) deviceOrientation = ((o + 45) / 90 * 90) % 360;
            }
        };
    }

    static File inboxDir(Context c) {
        File dir = new File(c.getFilesDir(), "inbox");
        if (!dir.isDirectory()) dir.mkdirs();
        return dir;
    }

    boolean isActive() {
        return wanted;
    }

    // ------------------------------------------------------------------ control (UI thread)
    void start(float z) {
        info = UltraWide.detect(activity);
        if (info == null) {
            events.onEvent("error", "این دستگاه لنز اولترا واید ندارد");
            return;
        }
        zoom = clampZoom(z);
        if (wanted) {
            updatePreview();
            return;
        }
        wanted = true;
        thread = new HandlerThread("ultrawide");
        thread.start();
        bg = new Handler(thread.getLooper());
        if (orientation.canDetectOrientation()) orientation.enable();
        texture.setVisibility(View.VISIBLE);
        if (texture.isAvailable()) openCamera();
    }

    void setZoom(float z) {
        zoom = clampZoom(z);
        updatePreview();
    }

    void stop() {
        if (!wanted) return;
        wanted = false;
        if (recording) stopVideo();
        closeCamera();
        orientation.disable();
        texture.setVisibility(View.INVISIBLE);
        if (thread != null) {
            thread.quitSafely();
            thread = null;
            bg = null;
        }
    }

    private float clampZoom(float z) {
        float min = info != null ? info.minZoom : 0.5f;
        return Math.max(min, Math.min(0.99f, z));
    }

    // ------------------------------------------------------------------ TextureView
    @Override
    public void onSurfaceTextureAvailable(SurfaceTexture st, int w, int h) {
        if (wanted && device == null) openCamera();
    }

    @Override
    public void onSurfaceTextureSizeChanged(SurfaceTexture st, int w, int h) {
        configureTransform();
    }

    @Override
    public boolean onSurfaceTextureDestroyed(SurfaceTexture st) {
        return true;
    }

    @Override
    public void onSurfaceTextureUpdated(SurfaceTexture st) {
    }

    // TextureView stretches the camera picture (upright in the device's natural orientation)
    // over the whole view. Give it its real aspect, turn it back by the screen rotation and fit
    // it inside the view.
    void configureTransform() {
        if (previewSize == null) return;
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                int vw = texture.getWidth();
                int vh = texture.getHeight();
                if (vw == 0 || vh == 0 || previewSize == null) return;
                int rot = activity.getWindowManager().getDefaultDisplay().getRotation() * 90;
                boolean swap = sensorOrientation % 180 != 0;
                float bw = swap ? previewSize.getHeight() : previewSize.getWidth();
                float bh = swap ? previewSize.getWidth() : previewSize.getHeight();
                float f = rot % 180 == 0 ? Math.min(vw / bw, vh / bh) : Math.min(vw / bh, vh / bw);
                float cx = vw / 2f;
                float cy = vh / 2f;
                Matrix m = new Matrix();
                m.postScale(bw * f / vw, bh * f / vh, cx, cy);
                m.postRotate(-rot, cx, cy);
                texture.setTransform(m);
            }
        });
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
            activeArray = chars.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
            previewSize = pick(map.getOutputSizes(SurfaceTexture.class), 1920, 1080);
            videoSize = pick(map.getOutputSizes(MediaRecorder.class), 1920, 1080);
            Size jpeg = largest(map.getOutputSizes(ImageFormat.JPEG));
            jpegReader = ImageReader.newInstance(jpeg.getWidth(), jpeg.getHeight(), ImageFormat.JPEG, 2);
            jpegReader.setOnImageAvailableListener(new ImageReader.OnImageAvailableListener() {
                @Override
                public void onImageAvailable(ImageReader reader) {
                    savePhoto(reader);
                }
            }, bg);
            configureTransform();
            manager.openCamera(info.id, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(CameraDevice d) {
                    if (!wanted) { d.close(); return; }
                    device = d;
                    startPreview();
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
                    fail("اولترا واید این دستگاه برای برنامه‌ها باز نشد (خطای " + error + ")");
                }
            }, bg);
        } catch (Exception e) {
            fail("اولترا واید این دستگاه برای برنامه‌ها باز نشد");
        }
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

    private static Size pick(Size[] sizes, int maxW, int maxH) {
        Size best = null;
        for (Size s : sizes) {
            int w = Math.max(s.getWidth(), s.getHeight());
            int h = Math.min(s.getWidth(), s.getHeight());
            if (w > maxW || h > maxH) continue;
            boolean wide = Math.abs((float) w / h - 16f / 9f) < 0.02f;
            if (best == null) { best = s; continue; }
            int bw = Math.max(best.getWidth(), best.getHeight());
            int bh = Math.min(best.getWidth(), best.getHeight());
            boolean bestWide = Math.abs((float) bw / bh - 16f / 9f) < 0.02f;
            if ((wide && !bestWide) || (wide == bestWide && w * h > bw * bh)) best = s;
        }
        return best != null ? best : sizes[0];
    }

    private static Size largest(Size[] sizes) {
        Size best = sizes[0];
        for (Size s : sizes) if ((long) s.getWidth() * s.getHeight() > (long) best.getWidth() * best.getHeight()) best = s;
        return best;
    }

    private void applyZoom(CaptureRequest.Builder b) {
        if (info.zoomRatio) {
            setZoomRatio(b, zoom);
            return;
        }
        if (activeArray == null) return;
        float digital = Math.max(1f, zoom / info.minZoom);
        int w = Math.round(activeArray.width() / digital);
        int h = Math.round(activeArray.height() / digital);
        int x = activeArray.left + (activeArray.width() - w) / 2;
        int y = activeArray.top + (activeArray.height() - h) / 2;
        b.set(CaptureRequest.SCALER_CROP_REGION, new Rect(x, y, x + w, y + h));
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

    // The lens's optical stabilizer (if it has one) and the camera's own video stabilization.
    private void applyStabilization(CaptureRequest.Builder b) {
        if (hasMode(CameraCharacteristics.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION, CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_ON)) {
            b.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE, CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_ON);
        }
        if (hasMode(CameraCharacteristics.CONTROL_AVAILABLE_VIDEO_STABILIZATION_MODES, CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE_ON)) {
            b.set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE, CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE_ON);
        }
    }

    private boolean hasMode(CameraCharacteristics.Key<int[]> key, int mode) {
        if (chars == null) return false;
        int[] modes = chars.get(key);
        if (modes == null) return false;
        for (int m : modes) if (m == mode) return true;
        return false;
    }

    private Surface previewSurface() {
        SurfaceTexture st = texture.getSurfaceTexture();
        st.setDefaultBufferSize(previewSize.getWidth(), previewSize.getHeight());
        return new Surface(st);
    }

    private void startPreview() {
        if (device == null || !texture.isAvailable() || !wanted) return;
        try {
            closeSession();
            final Surface surface = previewSurface();
            request = device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            request.addTarget(surface);
            request.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
            applyStabilization(request);
            applyZoom(request);
            device.createCaptureSession(Arrays.asList(surface, jpegReader.getSurface()), new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession s) {
                    session = s;
                    updatePreview();
                    configureTransform();
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession s) {
                    fail("پیش‌نمایش اولترا واید شروع نشد");
                }
            }, bg);
        } catch (Exception e) {
            if (wanted) fail("اولترا واید این دستگاه برای برنامه‌ها باز نشد");
        }
    }

    private void updatePreview() {
        if (session == null || request == null || bg == null) return;
        try {
            applyZoom(request);
            session.setRepeatingRequest(request.build(), null, bg);
        } catch (Exception ignored) {
            // session closing
        }
    }

    private int captureOrientation() {
        return (sensorOrientation + deviceOrientation) % 360;
    }

    void takePhoto() {
        if (device == null || session == null || recording) return;
        try {
            CaptureRequest.Builder b = device.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);
            b.addTarget(jpegReader.getSurface());
            b.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
            b.set(CaptureRequest.JPEG_ORIENTATION, captureOrientation());
            b.set(CaptureRequest.JPEG_QUALITY, (byte) 95);
            applyStabilization(b);
            applyZoom(b);
            session.capture(b.build(), null, bg);
        } catch (Exception e) {
            events.onEvent("error-soft", "گرفتن عکس ناموفق بود");
        }
    }

    private void savePhoto(ImageReader reader) {
        Image image = reader.acquireLatestImage();
        if (image == null) return;
        try {
            ByteBuffer buf = image.getPlanes()[0].getBuffer();
            byte[] bytes = new byte[buf.remaining()];
            buf.get(bytes);
            File part = new File(inboxDir(activity), fileName("jpg") + ".part");
            FileOutputStream out = new FileOutputStream(part);
            out.write(bytes);
            out.close();
            finishInbox(part);
        } catch (Exception e) {
            post("error-soft", "ذخیره عکس ناموفق بود");
        } finally {
            image.close();
        }
    }

    void startVideo() {
        if (device == null || recording || bg == null) return;
        try {
            closeSession();
            boolean audio = activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
            videoTmp = new File(activity.getCacheDir(), "uw-" + System.currentTimeMillis() + ".mp4");
            recorder = new MediaRecorder();
            if (audio) recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setVideoSource(MediaRecorder.VideoSource.SURFACE);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setOutputFile(videoTmp.getAbsolutePath());
            recorder.setVideoEncodingBitRate(16000000);
            recorder.setVideoFrameRate(30);
            recorder.setVideoSize(videoSize.getWidth(), videoSize.getHeight());
            recorder.setVideoEncoder(MediaRecorder.VideoEncoder.H264);
            if (audio) {
                recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
                recorder.setAudioSamplingRate(48000);
                recorder.setAudioEncodingBitRate(160000);
            }
            recorder.setOrientationHint(captureOrientation());
            recorder.prepare();
            final Surface preview = previewSurface();
            final Surface rec = recorder.getSurface();
            final CaptureRequest.Builder b = device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
            b.addTarget(preview);
            b.addTarget(rec);
            b.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO);
            applyStabilization(b);
            applyZoom(b);
            request = b;
            device.createCaptureSession(Arrays.asList(preview, rec), new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession s) {
                    session = s;
                    try {
                        s.setRepeatingRequest(b.build(), null, bg);
                        recorder.start();
                        recording = true;
                        post("recording", "");
                    } catch (Exception e) {
                        post("error-soft", "شروع فیلم ناموفق بود");
                        releaseRecorder();
                        startPreview();
                    }
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession s) {
                    post("error-soft", "شروع فیلم ناموفق بود");
                    releaseRecorder();
                    startPreview();
                }
            }, bg);
        } catch (Exception e) {
            post("error-soft", "شروع فیلم ناموفق بود");
            releaseRecorder();
            startPreview();
        }
    }

    void stopVideo() {
        if (!recording) return;
        recording = false;
        boolean ok = true;
        try {
            session.stopRepeating();
        } catch (Exception ignored) {
            // already stopped
        }
        try {
            recorder.stop();
        } catch (RuntimeException e) {
            ok = false; // too short to be a valid video
        }
        releaseRecorder();
        final File done = videoTmp;
        videoTmp = null;
        if (ok && done != null && done.length() > 0) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        File part = new File(inboxDir(activity), fileName("mp4") + ".part");
                        if (!done.renameTo(part)) {
                            copy(done, new FileOutputStream(part));
                            done.delete();
                        }
                        finishInbox(part);
                    } catch (IOException e) {
                        post("error-soft", "ذخیره فیلم ناموفق بود");
                    }
                }
            }).start();
        } else {
            post("error-soft", "فیلم خیلی کوتاه بود");
            if (done != null) done.delete();
        }
        post("stopped-recording", "");
        if (wanted) startPreview();
    }

    boolean isRecording() {
        return recording;
    }

    private void finishInbox(File part) {
        String name = part.getName().substring(0, part.getName().length() - 5);
        if (part.renameTo(new File(part.getParentFile(), name))) post("saved", name);
        else post("error-soft", "ذخیره ناموفق بود");
    }

    private void post(final String type, final String message) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                events.onEvent(type, message);
            }
        });
    }

    private void releaseRecorder() {
        if (recorder != null) {
            try {
                recorder.reset();
                recorder.release();
            } catch (Exception ignored) {
                // released
            }
            recorder = null;
        }
    }

    private void closeSession() {
        if (session != null) {
            try {
                session.close();
            } catch (Exception ignored) {
                // closed
            }
            session = null;
        }
    }

    private void closeCamera() {
        closeSession();
        if (device != null) {
            device.close();
            device = null;
        }
        if (jpegReader != null) {
            jpegReader.close();
            jpegReader = null;
        }
    }

    private static String fileName(String ext) {
        return "Camera_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + "_UW." + ext;
    }

    private static void copy(File from, OutputStream out) throws IOException {
        InputStream in = new FileInputStream(from);
        try {
            byte[] buf = new byte[1 << 16];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } finally {
            in.close();
            out.close();
        }
    }
}
