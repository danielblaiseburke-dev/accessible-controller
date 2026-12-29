package app.everplay;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.MotionEvent;
import android.view.View;
import app.everplay.core.Pad;
import app.everplay.gba.GbaGame;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** The Game Boy Advance's buttons on the screen. They light up for every press, also a spoken one. */
@SuppressLint("ViewConstructor")
final class TouchPad extends View {
    private static final class Key { final RectF at; final String label; final int bit; Key(RectF a, String l, int b) { at = a; label = l; bit = b; } }

    private final Pad pad;
    private final Map<String, Key> keys = new LinkedHashMap<>();
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private Set<String> down = new HashSet<>();
    private volatile int lit;
    private boolean upright = true;

    TouchPad(Context c, Pad p) {
        super(c);
        pad = p;
        paint.setTextAlign(Paint.Align.CENTER);
        setContentDescription("Game buttons");
    }

    void upright(boolean u) { upright = u; lay(); }
    void show(int bits) { if (bits != lit) { lit = bits; postInvalidate(); } }

    @Override protected void onSizeChanged(int w, int h, int ow, int oh) { lay(); }

    private void lay() {
        keys.clear();
        float w = getWidth(), h = getHeight();
        if (w == 0) return;
        float side = upright ? w / 2 : Math.max(w - h * 1.5f, w * 0.36f) / 2;      // room for each thumb
        float u = Math.min(side / 3.7f, h / 7.5f), cy = upright ? h * 0.46f : h * 0.55f, lx = Math.max(side / 2, u * 1.8f), rx = w - lx;
        key("DPAD_UP", "▲", GbaGame.UP, lx, cy - u * 1.1f, u, u);
        key("DPAD_DOWN", "▼", GbaGame.DOWN, lx, cy + u * 1.1f, u, u);
        key("DPAD_LEFT", "◀", GbaGame.LEFT, lx - u * 1.1f, cy, u, u);
        key("DPAD_RIGHT", "▶", GbaGame.RIGHT, lx + u * 1.1f, cy, u, u);
        key("B", "B", GbaGame.B, rx - u * 0.75f, cy + u * 0.55f, u * 1.25f, u * 1.25f);
        key("A", "A", GbaGame.A, rx + u * 0.75f, cy - u * 0.55f, u * 1.25f, u * 1.25f);
        key("LEFT_SHOULDER", "L", GbaGame.L, lx, cy - u * 2.6f, u * 2.4f, u * 0.8f);
        key("RIGHT_SHOULDER", "R", GbaGame.R, rx, cy - u * 2.6f, u * 2.4f, u * 0.8f);
        key("BACK", "Select", GbaGame.SELECT, upright ? w / 2 - u * 1.1f : lx, cy + u * 2.6f, u * 1.9f, u * 0.75f);
        key("START", "Start", GbaGame.START, upright ? w / 2 + u * 1.1f : rx, cy + u * 2.6f, u * 1.9f, u * 0.75f);
        invalidate();
    }

    private void key(String b, String label, int bit, float x, float y, float w, float h) {
        keys.put(b, new Key(new RectF(x - w / 2, y - h / 2, x + w / 2, y + h / 2), label, bit));
    }

    @Override protected void onDraw(Canvas c) {
        for (Key k : keys.values()) {
            boolean on = (lit & k.bit) != 0;
            paint.setColor(on ? 0xFFFF4F86 : upright ? 0xFF22304D : 0x5522304D);
            float r = Math.min(k.at.width(), k.at.height()) / (k.label.equals("A") || k.label.equals("B") ? 2f : 3f);
            c.drawRoundRect(k.at, r, r, paint);
            paint.setColor(on ? 0xFFFFFFFF : 0xFFC9D4EE);
            paint.setTextSize(k.at.height() * (k.label.length() > 1 ? 0.45f : 0.5f));
            c.drawText(k.label, k.at.centerX(), k.at.centerY() - (paint.ascent() + paint.descent()) / 2, paint);
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    @Override public boolean onTouchEvent(MotionEvent e) {
        Set<String> now = new HashSet<>();
        int a = e.getActionMasked();
        if (a != MotionEvent.ACTION_UP && a != MotionEvent.ACTION_CANCEL) {
            for (int i = 0; i < e.getPointerCount(); i++) {
                if (a == MotionEvent.ACTION_POINTER_UP && i == e.getActionIndex()) continue;
                float slack = keys.isEmpty() ? 0 : keys.get("A").at.width() * 0.15f;
                for (Map.Entry<String, Key> k : keys.entrySet()) {
                    RectF r = new RectF(k.getValue().at);
                    r.inset(-slack, -slack);
                    if (r.contains(e.getX(i), e.getY(i))) now.add(k.getKey());
                }
            }
        }
        for (String b : down) if (!now.contains(b)) pad.release(b, "touch");
        for (String b : now) if (!down.contains(b)) pad.press(b, "touch");
        down = now;
        return true;
    }
}
