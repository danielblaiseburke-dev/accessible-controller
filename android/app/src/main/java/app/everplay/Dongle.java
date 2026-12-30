package app.everplay;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.BluetoothStatusCodes;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.ParcelUuid;
import android.os.SystemClock;
import app.everplay.core.DongleLink;
import app.everplay.core.Pad;
import app.everplay.core.Trace;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * The Bluetooth link to the dongle in the Switch (dongle/). Finds it, connects, and comes back by itself
 * when the link is lost. What is sent and when is DongleLink's job; this only talks to Android.
 * Everything here runs on one thread of its own, except send() and changed().
 */
@SuppressLint("MissingPermission")          // SwitchActivity asks first and only then calls start()
final class Dongle implements DongleLink.Radio {
    private static final UUID SERVICE = UUID.fromString("7a1c0001-5f3b-4c2e-9d41-0b6a7c3e2f10");
    private static final UUID REPORT = UUID.fromString("7a1c0002-5f3b-4c2e-9d41-0b6a7c3e2f10");
    private static final UUID STATUS = UUID.fromString("7a1c0003-5f3b-4c2e-9d41-0b6a7c3e2f10");
    private static final UUID TELL_ME = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private static final long SET_UP_MS = 10_000;       // connecting takes longer than this: start again

    private final Context context;
    private final Store store;
    private final Consumer<String> says;
    private final Runnable gone;
    private final HandlerThread thread = new HandlerThread("dongle", android.os.Process.THREAD_PRIORITY_URGENT_DISPLAY);
    private final Handler handler;
    private final DongleLink link;
    private volatile BluetoothGatt gatt;
    private volatile BluetoothGattCharacteristic report;
    private BluetoothLeScanner scanner;
    private boolean wanted, ready;
    private int ticks;
    private long readyAt;

    /** @param gone called when the link is lost: what was held must not start again by itself later */
    Dongle(Context c, Store s, Trace trace, Consumer<String> says, Runnable gone) {
        context = c.getApplicationContext();
        store = s;
        this.says = says;
        this.gone = gone;
        thread.start();
        handler = new Handler(thread.getLooper());
        link = new DongleLink(this, trace, says, SystemClock::uptimeMillis);
        trace.through(link::number, app.everplay.core.SwitchPad::name);
    }

    void changed(Pad.State s) { link.changed(s); }

    void start() { handler.post(() -> { if (!wanted) { wanted = true; ticks = 0; tick(); look(); } }); }

    void stop() {
        handler.post(() -> { wanted = false; handler.removeCallbacksAndMessages(null); drop(); });
    }

    void close() { stop(); thread.quitSafely(); }

    private void tick() {
        link.tick();
        if (++ticks % 100 == 0) { String t = link.times(); if (t != null) store.log("dongle", t); }
        handler.postDelayed(this::tick, DongleLink.EVERY_MS);
    }

    // ---- finding it ----
    private final ScanCallback found = new ScanCallback() {
        @Override public void onScanResult(int type, ScanResult r) { handler.post(() -> connect(r.getDevice())); }
        @Override public void onScanFailed(int error) {
            handler.post(() -> { store.log("dongle", "looking failed: " + error); scanner = null; again(10_000); });
        }
    };

    private void look() {
        if (!wanted || gatt != null || scanner != null) return;
        BluetoothManager m = context.getSystemService(BluetoothManager.class);
        BluetoothLeScanner s = m == null || m.getAdapter() == null ? null : m.getAdapter().getBluetoothLeScanner();
        if (s == null) { says.accept("turn Bluetooth on"); again(2000); return; }     // null while Bluetooth is off
        says.accept("looking for the dongle");
        store.log("dongle", "looking");
        scanner = s;
        s.startScan(List.of(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build()),
            new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), found);
    }

    private void stopLooking() {
        if (scanner == null) return;
        try { scanner.stopScan(found); } catch (IllegalStateException e) { store.log("dongle", "stop looking: " + e.getMessage()); }   // Bluetooth was turned off
        scanner = null;
    }

    private final Runnable look = this::look;

    private void again(long ms) { handler.removeCallbacks(look); if (wanted) handler.postDelayed(look, ms); }

    private void connect(BluetoothDevice d) {
        if (!wanted || gatt != null) return;
        stopLooking();
        store.log("dongle", "found");
        gatt = d.connectGatt(context, false, talk, BluetoothDevice.TRANSPORT_LE, BluetoothDevice.PHY_LE_1M_MASK, handler);
        if (gatt == null) { again(3000); return; }
        handler.postDelayed(slow, SET_UP_MS);
    }

    private final Runnable slow = () -> fail("connecting took too long");

    private void fail(String why) {
        store.log("dongle", why);
        drop();
        // A link that worked for a while is looked for again at once. Otherwise not so fast: Android
        // allows five searches in half a minute.
        boolean worked = readyAt > 0 && SystemClock.uptimeMillis() - readyAt > 30_000;
        readyAt = 0;
        again(worked ? 300 : 6500);
    }

    private void drop() {
        handler.removeCallbacks(slow);
        stopLooking();
        report = null;
        BluetoothGatt g = gatt;
        gatt = null;
        if (g != null) { g.disconnect(); g.close(); }
        if (ready) { ready = false; link.disconnected(); gone.run(); }
    }

    // ---- talking to it ----
    private final BluetoothGattCallback talk = new BluetoothGattCallback() {
        @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
            if (g != gatt) return;
            if (state == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                g.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH);     // the shortest wait between sends
                if (!g.discoverServices()) fail("its services can't be read");
            } else if (state == BluetoothProfile.STATE_DISCONNECTED) fail("disconnected, code " + status);
        }

        @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
            if (g != gatt) return;
            BluetoothGattService s = g.getService(SERVICE);
            BluetoothGattCharacteristic st = s == null ? null : s.getCharacteristic(STATUS);
            if (st == null || s.getCharacteristic(REPORT) == null) { fail("this isn't our dongle, code " + status); return; }
            BluetoothGattDescriptor d = st.getDescriptor(TELL_ME);
            g.setCharacteristicNotification(st, true);
            if (d == null || g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) != BluetoothStatusCodes.SUCCESS) fail("it won't answer");
        }

        @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) {
            if (g != gatt) return;
            if (status != BluetoothGatt.GATT_SUCCESS || !g.readCharacteristic(d.getCharacteristic())) fail("it won't answer, code " + status);
        }

        @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] v, int status) {
            if (g != gatt || ready) return;
            if (status != BluetoothGatt.GATT_SUCCESS) { fail("its state can't be read, code " + status); return; }
            handler.removeCallbacks(slow);
            ready = true;
            readyAt = SystemClock.uptimeMillis();
            report = g.getService(SERVICE).getCharacteristic(REPORT);
            store.log("dongle", "connected" + (v.length < 5 ? ", with old firmware that can't tell what the Switch reads" : ""));
            link.connected(v);
        }

        @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) { if (g == gatt) link.wrote(); }
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] v) { if (g == gatt) link.answer(v); }
    };

    /** Called from whichever thread pressed the button, so a press never waits for this class's own thread. */
    @Override public boolean send(byte[] r) {
        BluetoothGatt g = gatt;
        BluetoothGattCharacteristic c = report;
        return g != null && c != null
            && g.writeCharacteristic(c, r, BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE) == BluetoothStatusCodes.SUCCESS;
    }
}
