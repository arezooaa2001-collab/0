package com.camera250.app;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.SystemClock;

import java.util.Locale;

/**
 * Gyroscope and gravity for the page's stabilizer, read natively (WebView motion events are
 * not delivered reliably on every phone). Rotation rates are integrated into angles around the
 * device's x, y and z axes; a short history lets the page ask for the angles a few tens of
 * milliseconds ago, when the camera frame on screen was captured.
 */
final class Motion implements SensorEventListener {
    private static final int SIZE = 512;
    private final SensorManager manager;
    private final long[] times = new long[SIZE];
    private final float[][] angles = new float[SIZE][3];
    private int head = -1;
    private int count;
    private float ax;
    private float ay;
    private float az;
    private long lastNs;
    private final float[] gravity = new float[]{0, 9.81f, 0};
    private boolean running;

    Motion(Context context) {
        manager = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
    }

    synchronized void start() {
        if (running || manager == null) return;
        Sensor gyro = manager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
        if (gyro == null) return;
        running = true;
        lastNs = 0;
        manager.registerListener(this, gyro, SensorManager.SENSOR_DELAY_FASTEST);
        Sensor g = manager.getDefaultSensor(Sensor.TYPE_GRAVITY);
        if (g == null) g = manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        if (g != null) manager.registerListener(this, g, SensorManager.SENSOR_DELAY_GAME);
    }

    synchronized void stop() {
        if (!running) return;
        running = false;
        manager.unregisterListener(this);
    }

    boolean available() {
        return manager != null && manager.getDefaultSensor(Sensor.TYPE_GYROSCOPE) != null;
    }

    @Override
    public synchronized void onSensorChanged(SensorEvent e) {
        int type = e.sensor.getType();
        if (type == Sensor.TYPE_GYROSCOPE) {
            if (lastNs != 0) {
                float dt = Math.min(0.1f, (e.timestamp - lastNs) / 1e9f);
                ax += e.values[0] * dt;
                ay += e.values[1] * dt;
                az += e.values[2] * dt;
            }
            lastNs = e.timestamp;
            head = (head + 1) % SIZE;
            times[head] = e.timestamp;
            angles[head][0] = ax;
            angles[head][1] = ay;
            angles[head][2] = az;
            if (count < SIZE) count++;
        } else if (type == Sensor.TYPE_GRAVITY) {
            System.arraycopy(e.values, 0, gravity, 0, 3);
        } else if (type == Sensor.TYPE_ACCELEROMETER) {
            for (int i = 0; i < 3; i++) gravity[i] += (e.values[i] - gravity[i]) * 0.15f;
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
    }

    /** "x,y,z,gx,gy,gz": angles (radians) `lagMs` ago and the current gravity vector, or "". */
    synchronized String sample(int lagMs) {
        return sampleAt(SystemClock.elapsedRealtimeNanos() - lagMs * 1000000L);
    }

    /** The same, at a given sensor time (ns): the capture time of a camera frame. */
    synchronized String sampleAt(long target) {
        if (count == 0) return "";
        float x = angles[head][0];
        float y = angles[head][1];
        float z = angles[head][2];
        for (int i = 0; i < count - 1; i++) {
            int a = (head - i - 1 + SIZE) % SIZE;
            int b = (head - i + SIZE) % SIZE;
            if (times[a] <= target) {
                float f = times[b] > times[a] ? Math.min(1f, (float) (target - times[a]) / (times[b] - times[a])) : 1f;
                x = angles[a][0] + (angles[b][0] - angles[a][0]) * f;
                y = angles[a][1] + (angles[b][1] - angles[a][1]) * f;
                z = angles[a][2] + (angles[b][2] - angles[a][2]) * f;
                break;
            }
        }
        return String.format(Locale.US, "%.5f,%.5f,%.5f,%.3f,%.3f,%.3f", x, y, z, gravity[0], gravity[1], gravity[2]);
    }
}
