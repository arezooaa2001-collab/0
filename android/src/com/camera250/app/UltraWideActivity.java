package com.camera250.app;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.SurfaceTexture;
import android.graphics.drawable.GradientDrawable;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.media.MediaRecorder;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.HandlerThread;
import android.provider.MediaStore;
import android.util.Size;
import android.view.Gravity;
import android.view.OrientationEventListener;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Native screen for the real ultra-wide lens (see UltraWide): live preview, photo at the lens's
 * full resolution and video, saved into the gallery (DCIM/Camera). Opened from the Camera page
 * when 0.4x-0.9x is chosen on a phone whose ultra-wide the WebView cannot reach.
 * Runs in the device's natural orientation, so the preview needs no rotation handling.
 */
public class UltraWideActivity extends Activity implements TextureView.SurfaceTextureListener {
    static final String EXTRA_ZOOM = "zoom";

    private UltraWide.Info info;
    private float zoom;
    private CameraDevice device;
    private CameraCaptureSession session;
    private CaptureRequest.Builder previewRequest;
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
    private TextureView texture;
    private FrameLayout root;
    private Button shutter;
    private Button record;
    private LinearLayout chips;
    private OrientationEventListener orientationListener;
    private boolean pausing;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        info = UltraWide.detect(this);
        if (info == null) {
            Toast.makeText(this, "این دستگاه لنز اولترا واید ندارد", Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        zoom = Math.max(info.minZoom, Math.min(0.99f, getIntent().getFloatExtra(EXTRA_ZOOM, info.minZoom)));
        buildUi();
        orientationListener = new OrientationEventListener(this) {
            @Override
            public void onOrientationChanged(int o) {
                if (o != ORIENTATION_UNKNOWN) deviceOrientation = ((o + 45) / 90 * 90) % 360;
            }
        };
    }

    // ------------------------------------------------------------------ UI
    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        texture = new TextureView(this);
        root.addView(texture, new FrameLayout.LayoutParams(1, 1, Gravity.CENTER));

        LinearLayout bottom = new LinearLayout(this);
        bottom.setOrientation(LinearLayout.VERTICAL);
        bottom.setGravity(Gravity.CENTER_HORIZONTAL);
        bottom.setPadding(dp(12), dp(8), dp(12), dp(20));
        bottom.setBackgroundColor(0x88000000);

        TextView title = new TextView(this);
        title.setText("اولترا واید (لنز واقعی)");
        title.setTextColor(0xFFFFCC33);
        title.setGravity(Gravity.CENTER);
        bottom.addView(title);

        HorizontalScrollView scroll = new HorizontalScrollView(this);
        chips = new LinearLayout(this);
        chips.setOrientation(LinearLayout.HORIZONTAL);
        scroll.addView(chips);
        bottom.addView(scroll, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        buildChips();

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER);
        shutter = roundButton("عکس", 0xFFFFFFFF, 0xFF111111);
        record = roundButton("فیلم", 0xFFFF3B30, 0xFFFFFFFF);
        row.addView(shutter, new LinearLayout.LayoutParams(dp(84), dp(84)));
        View gap = new View(this);
        row.addView(gap, new LinearLayout.LayoutParams(dp(28), 1));
        row.addView(record, new LinearLayout.LayoutParams(dp(84), dp(84)));
        LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        rowLp.topMargin = dp(8);
        bottom.addView(row, rowLp);
        root.addView(bottom, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
        setContentView(root);

        shutter.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                takePhoto();
            }
        });
        record.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (recording) stopRecording(); else startRecording();
            }
        });
    }

    private void buildChips() {
        chips.removeAllViews();
        List<Float> steps = new ArrayList<Float>();
        steps.add(info.minZoom);
        for (float z = 0.4f; z < 0.95f; z += 0.1f) {
            float r = Math.round(z * 10) / 10f;
            if (r > info.minZoom + 0.04f) steps.add(r);
        }
        for (final Float z : steps) {
            Button b = chip(String.format(Locale.US, "%.1f×", z), Math.abs(z - zoom) < 0.02f);
            b.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    zoom = z;
                    buildChips();
                    updatePreview();
                }
            });
            chips.addView(b);
        }
        Button one = chip("1×", false);
        one.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (!recording) finish();
            }
        });
        chips.addView(one);
    }

    private Button chip(String text, boolean active) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(active ? 0xFF111111 : 0xFFFFFFFF);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(18));
        bg.setColor(active ? 0xFFFFCC33 : 0x66000000);
        bg.setStroke(dp(1), 0x44FFFFFF);
        b.setBackground(bg);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(64), dp(40));
        lp.setMargins(dp(4), dp(6), dp(4), dp(6));
        b.setLayoutParams(lp);
        return b;
    }

    private Button roundButton(String text, int color, int textColor) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextColor(textColor);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(color);
        bg.setStroke(dp(4), 0xFFFFFFFF);
        b.setBackground(bg);
        return b;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    // ------------------------------------------------------------------ lifecycle
    @Override
    protected void onResume() {
        super.onResume();
        if (info == null) return;
        pausing = false;
        thread = new HandlerThread("ultrawide");
        thread.start();
        bg = new Handler(thread.getLooper());
        if (orientationListener.canDetectOrientation()) orientationListener.enable();
        if (texture.isAvailable()) openCamera();
        else texture.setSurfaceTextureListener(this);
    }

    @Override
    protected void onPause() {
        pausing = true;
        if (recording) stopRecording();
        closeCamera();
        if (orientationListener != null) orientationListener.disable();
        if (thread != null) {
            thread.quitSafely();
            thread = null;
            bg = null;
        }
        super.onPause();
    }

    @Override
    public void onSurfaceTextureAvailable(SurfaceTexture st, int w, int h) {
        openCamera();
    }

    @Override
    public void onSurfaceTextureSizeChanged(SurfaceTexture st, int w, int h) {
    }

    @Override
    public boolean onSurfaceTextureDestroyed(SurfaceTexture st) {
        return true;
    }

    @Override
    public void onSurfaceTextureUpdated(SurfaceTexture st) {
    }

    // ------------------------------------------------------------------ camera
    private void openCamera() {
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            fail("اجازه دوربین داده نشده است");
            return;
        }
        CameraManager manager = (CameraManager) getSystemService(CAMERA_SERVICE);
        try {
            CameraCharacteristics c = manager.getCameraCharacteristics(info.id);
            StreamConfigurationMap map = c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Integer so = c.get(CameraCharacteristics.SENSOR_ORIENTATION);
            sensorOrientation = so == null ? 90 : so;
            activeArray = c.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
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
            fitPreview();
            manager.openCamera(info.id, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(CameraDevice d) {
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
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(UltraWideActivity.this, message, Toast.LENGTH_LONG).show();
                finish();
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

    // The camera buffer is shown upright in the device's natural orientation (this screen is
    // locked to it); fit it into the screen with its real aspect ratio.
    private void fitPreview() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                int sw = root.getWidth() > 0 ? root.getWidth() : getResources().getDisplayMetrics().widthPixels;
                int sh = root.getHeight() > 0 ? root.getHeight() : getResources().getDisplayMetrics().heightPixels;
                boolean swap = sensorOrientation % 180 != 0;
                float bw = swap ? previewSize.getHeight() : previewSize.getWidth();
                float bh = swap ? previewSize.getWidth() : previewSize.getHeight();
                float s = Math.min(sw / bw, sh / bh);
                texture.setLayoutParams(new FrameLayout.LayoutParams(Math.round(bw * s), Math.round(bh * s), Gravity.CENTER));
            }
        });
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

    // CONTROL_ZOOM_RATIO exists from API 30; set it by reflection (we compile against API 23).
    @SuppressWarnings({"unchecked", "rawtypes"})
    private static void setZoomRatio(CaptureRequest.Builder b, float ratio) {
        try {
            Object key = CaptureRequest.class.getField("CONTROL_ZOOM_RATIO").get(null);
            b.set((CaptureRequest.Key) key, ratio);
        } catch (Exception ignored) {
            // not supported
        }
    }

    private Surface previewSurface() {
        SurfaceTexture st = texture.getSurfaceTexture();
        st.setDefaultBufferSize(previewSize.getWidth(), previewSize.getHeight());
        return new Surface(st);
    }

    private void startPreview() {
        if (device == null || !texture.isAvailable()) return;
        try {
            closeSession();
            final Surface surface = previewSurface();
            previewRequest = device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            previewRequest.addTarget(surface);
            previewRequest.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
            applyZoom(previewRequest);
            device.createCaptureSession(Arrays.asList(surface, jpegReader.getSurface()), new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession s) {
                    session = s;
                    updatePreview();
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession s) {
                    fail("پیش‌نمایش اولترا واید شروع نشد");
                }
            }, bg);
        } catch (Exception e) {
            if (!pausing) fail("اولترا واید این دستگاه برای برنامه‌ها باز نشد");
        }
    }

    private void updatePreview() {
        if (session == null || previewRequest == null) return;
        try {
            applyZoom(previewRequest);
            session.setRepeatingRequest(previewRequest.build(), null, bg);
        } catch (Exception ignored) {
            // session closing
        }
    }

    private int captureOrientation() {
        return (sensorOrientation + deviceOrientation) % 360;
    }

    private void takePhoto() {
        if (device == null || session == null || recording) return;
        try {
            CaptureRequest.Builder b = device.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);
            b.addTarget(jpegReader.getSurface());
            b.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
            b.set(CaptureRequest.JPEG_ORIENTATION, captureOrientation());
            b.set(CaptureRequest.JPEG_QUALITY, (byte) 95);
            applyZoom(b);
            session.capture(b.build(), null, bg);
            shutter.animate().alpha(0.4f).setDuration(80).withEndAction(new Runnable() {
                @Override
                public void run() {
                    shutter.animate().alpha(1f).setDuration(120);
                }
            });
        } catch (Exception e) {
            toast("گرفتن عکس ناموفق بود");
        }
    }

    private void savePhoto(ImageReader reader) {
        Image image = reader.acquireLatestImage();
        if (image == null) return;
        try {
            ByteBuffer buf = image.getPlanes()[0].getBuffer();
            byte[] bytes = new byte[buf.remaining()];
            buf.get(bytes);
            File tmp = new File(getCacheDir(), "uw.jpg");
            FileOutputStream out = new FileOutputStream(tmp);
            out.write(bytes);
            out.close();
            boolean ok = saveToGallery(tmp, fileName("jpg"), "image/jpeg");
            tmp.delete();
            toast(ok ? "عکس اولترا واید در گالری ذخیره شد" : "ذخیره عکس ناموفق بود");
        } catch (Exception e) {
            toast("ذخیره عکس ناموفق بود");
        } finally {
            image.close();
        }
    }

    private void startRecording() {
        if (device == null || recording) return;
        try {
            closeSession();
            boolean audio = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
            videoTmp = new File(getCacheDir(), "uw-" + System.currentTimeMillis() + ".mp4");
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
            applyZoom(b);
            previewRequest = b;
            device.createCaptureSession(Arrays.asList(preview, rec), new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession s) {
                    session = s;
                    try {
                        s.setRepeatingRequest(b.build(), null, bg);
                        recorder.start();
                        recording = true;
                        runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                record.setText("توقف");
                            }
                        });
                    } catch (Exception e) {
                        toast("شروع فیلم ناموفق بود");
                        releaseRecorder();
                        startPreview();
                    }
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession s) {
                    toast("شروع فیلم ناموفق بود");
                    releaseRecorder();
                    startPreview();
                }
            }, bg);
        } catch (Exception e) {
            toast("شروع فیلم ناموفق بود");
            releaseRecorder();
            startPreview();
        }
    }

    private void stopRecording() {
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
            // Copy into the gallery off the UI thread: a long video takes a while.
            new Thread(new Runnable() {
                @Override
                public void run() {
                    boolean saved = saveToGallery(done, fileName("mp4"), "video/mp4");
                    done.delete();
                    toast(saved ? "فیلم اولترا واید در گالری ذخیره شد" : "ذخیره فیلم ناموفق بود");
                }
            }).start();
        } else {
            toast("فیلم خیلی کوتاه بود");
            if (done != null) done.delete();
        }
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                record.setText("فیلم");
            }
        });
        if (!isFinishing() && !pausing) startPreview();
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

    private void toast(final String text) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(UltraWideActivity.this, text, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private static String fileName(String ext) {
        return "Camera_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + "_UW." + ext;
    }

    // ------------------------------------------------------------------ gallery
    private boolean saveToGallery(File file, String name, String mime) {
        try {
            boolean video = mime.startsWith("video/");
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put("relative_path", Environment.DIRECTORY_DCIM + "/Camera");
                values.put("is_pending", 1);
                Uri uri = resolver.insert(video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                OutputStream out = resolver.openOutputStream(uri);
                if (out == null) return false;
                copy(file, out);
                values.clear();
                values.put("is_pending", 0);
                resolver.update(uri, values, null, null);
                return true;
            }
            if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 7);
                return false;
            }
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM), "Camera");
            if (!dir.isDirectory() && !dir.mkdirs()) return false;
            File target = new File(dir, name);
            copy(file, new FileOutputStream(target));
            MediaScannerConnection.scanFile(this, new String[]{target.getAbsolutePath()}, new String[]{mime}, null);
            return true;
        } catch (IOException e) {
            return false;
        }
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
