package com.camera250.app;

import android.content.Context;
import android.graphics.ImageFormat;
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
import android.util.Size;

import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * One full-resolution still from the main (or front) camera, for zoomed photos: the sensor's own
 * resolution (e.g. 16 MP on a Galaxy A71) instead of a 2 MP video frame, so a zoomed crop keeps
 * real detail. The page releases its camera first; the still keeps the sensor's orientation.
 */
final class StillShot {
    static final class Result {
        byte[] jpeg;
        int sensorOrientation;
    }

    private StillShot() {}

    /**
     * Blocks (never call on the UI thread) until the still is taken or the timeout passes. The
     * page has just let go of the camera, which can take a moment, so a busy camera is retried.
     */
    static Result take(Context context, String cameraId, long timeoutMs) {
        long end = System.currentTimeMillis() + timeoutMs;
        while (true) {
            long left = end - System.currentTimeMillis();
            if (left < 800) return null;
            Result r = takeOnce(context, cameraId, left);
            if (r != null) return r;
            try { Thread.sleep(250); } catch (InterruptedException e) { return null; }
        }
    }

    private static Result takeOnce(Context context, String cameraId, long timeoutMs) {
        final Result result = new Result();
        final CountDownLatch done = new CountDownLatch(1);
        final HandlerThread thread = new HandlerThread("stillshot");
        thread.start();
        final Handler bg = new Handler(thread.getLooper());
        final CameraDevice[] device = new CameraDevice[1];
        final ImageReader[] readers = new ImageReader[2];
        try {
            CameraManager manager = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
            CameraCharacteristics c = manager.getCameraCharacteristics(cameraId);
            Integer so = c.get(CameraCharacteristics.SENSOR_ORIENTATION);
            result.sensorOrientation = so == null ? 90 : so;
            boolean af = false;
            int[] afModes = c.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES);
            if (afModes != null) for (int m : afModes) if (m == CameraCharacteristics.CONTROL_AF_MODE_CONTINUOUS_PICTURE) af = true;
            final boolean autoFocus = af;
            StreamConfigurationMap map = c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Size jpegSize = largest(map.getOutputSizes(ImageFormat.JPEG));
            Size small = smallest(map.getOutputSizes(ImageFormat.YUV_420_888));
            final ImageReader jpeg = ImageReader.newInstance(jpegSize.getWidth(), jpegSize.getHeight(), ImageFormat.JPEG, 1);
            final ImageReader preview = ImageReader.newInstance(small.getWidth(), small.getHeight(), ImageFormat.YUV_420_888, 2);
            readers[0] = jpeg;
            readers[1] = preview;
            preview.setOnImageAvailableListener(new ImageReader.OnImageAvailableListener() {
                @Override
                public void onImageAvailable(ImageReader r) {
                    Image i = r.acquireLatestImage();
                    if (i != null) i.close();
                }
            }, bg);
            jpeg.setOnImageAvailableListener(new ImageReader.OnImageAvailableListener() {
                @Override
                public void onImageAvailable(ImageReader r) {
                    Image i = r.acquireLatestImage();
                    if (i == null) return;
                    try {
                        ByteBuffer b = i.getPlanes()[0].getBuffer();
                        byte[] bytes = new byte[b.remaining()];
                        b.get(bytes);
                        result.jpeg = bytes;
                    } finally {
                        i.close();
                        done.countDown();
                    }
                }
            }, bg);
            manager.openCamera(cameraId, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(final CameraDevice d) {
                    device[0] = d;
                    try {
                        d.createCaptureSession(Arrays.asList(preview.getSurface(), jpeg.getSurface()), new CameraCaptureSession.StateCallback() {
                            @Override
                            public void onConfigured(final CameraCaptureSession s) {
                                try {
                                    // Let focus and exposure settle on a short preview, then take the still.
                                    final CaptureRequest.Builder p = d.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                                    p.addTarget(preview.getSurface());
                                    if (autoFocus) p.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
                                    final int[] frames = {0};
                                    s.setRepeatingRequest(p.build(), new CameraCaptureSession.CaptureCallback() {
                                        @Override
                                        public void onCaptureCompleted(CameraCaptureSession session, CaptureRequest request, TotalCaptureResult r) {
                                            Integer ae = r.get(CaptureResult.CONTROL_AE_STATE);
                                            boolean settled = ae == null || ae == CaptureResult.CONTROL_AE_STATE_CONVERGED
                                                    || ae == CaptureResult.CONTROL_AE_STATE_FLASH_REQUIRED;
                                            if (++frames[0] == 40 || (frames[0] >= 8 && settled)) {
                                                frames[0] = 1000;
                                                try {
                                                    s.stopRepeating();
                                                    CaptureRequest.Builder b = d.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);
                                                    b.addTarget(jpeg.getSurface());
                                                    if (autoFocus) b.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
                                                    b.set(CaptureRequest.JPEG_ORIENTATION, 0);
                                                    b.set(CaptureRequest.JPEG_QUALITY, (byte) 95);
                                                    s.capture(b.build(), null, bg);
                                                } catch (Exception e) {
                                                    done.countDown();
                                                }
                                            }
                                        }
                                    }, bg);
                                } catch (Exception e) {
                                    done.countDown();
                                }
                            }

                            @Override
                            public void onConfigureFailed(CameraCaptureSession s) {
                                done.countDown();
                            }
                        }, bg);
                    } catch (Exception e) {
                        done.countDown();
                    }
                }

                @Override
                public void onDisconnected(CameraDevice d) {
                    d.close();
                    done.countDown();
                }

                @Override
                public void onError(CameraDevice d, int error) {
                    d.close();
                    done.countDown();
                }
            }, bg);
            done.await(timeoutMs, TimeUnit.MILLISECONDS);
        } catch (Exception ignored) {
            // no still: the page uses its own frame
        } finally {
            if (device[0] != null) device[0].close();
            for (ImageReader r : readers) if (r != null) r.close();
            thread.quitSafely();
        }
        return result.jpeg == null ? null : result;
    }

    // The largest size up to ~20 MP: 50-200 MP modes would be too heavy to decode in the page.
    private static Size largest(Size[] sizes) {
        Size best = null;
        for (Size s : sizes) {
            long a = (long) s.getWidth() * s.getHeight();
            if (a <= 20000000L && (best == null || a > (long) best.getWidth() * best.getHeight())) best = s;
        }
        return best != null ? best : sizes[0];
    }

    private static Size smallest(Size[] sizes) {
        Size best = sizes[0];
        for (Size s : sizes) {
            long a = (long) s.getWidth() * s.getHeight();
            if (a >= 320 * 240 && a < (long) best.getWidth() * best.getHeight()) best = s;
        }
        return best;
    }
}
