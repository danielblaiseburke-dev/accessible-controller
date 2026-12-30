package app.everplay;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.view.MotionEvent;
import android.view.View;
import app.everplay.core.Pad;
import app.everplay.gba.GbaGame;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * The lower half of a handheld, drawn under the game: shoulder buttons, a moulded cross, A and B on
 * a slant, round Start and Select, the speaker grille and the power light. Our own drawing in the
 * handheld's layout, with no maker's name or logo. Every press lights its key, also a spoken one.
 * Sideways, the same keys sit at both sides of the game without the shell. Menu opens Save,
 * Save and exit, and Exit.
 */
@SuppressLint("ViewConstructor")
final class TouchPad extends View {
    private static final int SHELL_HI = 0xFF6266CC, SHELL_LO = 0xFF383B92, WELL = 0xFF3A3D8E;
    private static final int KEY = 0xFFDCDEE7, KEY_LO = 0xFFA9ACBB, INK = 0xFF6E7184, LIT = 0xFFFF4F86, LIT_LO = 0xFFD93A6E;

    private enum Shape { ARM, ROUND, SMALL, SHOULDER_L, SHOULDER_R }
    private static final class Key {
        final RectF at; final String label; final int bit; final Shape shape; final char arm;
        Key(RectF a, String l, int b, Shape s, char arm) { at = a; label = l; bit = b; shape = s; this.arm = arm; }
    }

    private final Pad pad;
    private final Runnable onMenu;
    private final Map<String, Key> keys = new LinkedHashMap<>();
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private Set<String> down = new HashSet<>();
    private volatile int lit;
    private boolean upright = true;
    private float tilt;                     // A and B lean, as on the handheld
    private float cx, cy, u;                // the cross's middle, and the unit everything is sized by
    private final RectF menu = new RectF(), grille = new RectF();
    private float ledX, ledY;

    TouchPad(Context c, Pad p, Runnable onMenu) {
        super(c);
        pad = p;
        this.onMenu = onMenu;
        paint.setTextAlign(Paint.Align.CENTER);
        setContentDescription("Game buttons. Menu is at the top, in the middle");
    }

    void upright(boolean on) { upright = on; lay(); }
    /** Upright: the game's screen sits in the shell's top two thirds, the keys in the bottom third. */
    void frame(RectF game, float keysTop) { screen = game; top = keysTop; lay(); }
    private RectF screen;
    private float top;
    void show(int bits) { if (bits != lit) { lit = bits; postInvalidate(); } }

    @Override protected void onSizeChanged(int w, int h, int ow, int oh) { lay(); }

    private void lay() {
        keys.clear();
        float w = getWidth(), h = getHeight() - (upright ? top : 0), y0 = upright ? top : 0;
        if (w == 0 || h <= 0) return;
        // Sideways the game takes the whole height and the keys sit in the strips at its sides:
        // they are mostly for show, since the player plays by voice and face.
        boolean strips = !upright && screen != null;
        float side = upright ? w / 2 : strips ? screen.left : Math.max(w - h * 1.5f, w * 0.36f) / 2;      // room for each thumb
        u = strips ? Math.min(side / 3.3f, h / 7f) : Math.min(side / 3.6f, h / (upright ? 7.2f : 7.5f));
        cy = y0 + (upright ? h * 0.47f : strips ? h * 0.5f : h * 0.55f);
        cx = strips ? side / 2 : Math.max(side / 2, u * 1.9f);
        float rx = w - cx;
        tilt = upright ? -16f : 0f;
        // The cross: four arms around a middle that doesn't press.
        key("DPAD_UP", "", GbaGame.UP, cx, cy - u, u, u, Shape.ARM, 'u');
        key("DPAD_DOWN", "", GbaGame.DOWN, cx, cy + u, u, u, Shape.ARM, 'd');
        key("DPAD_LEFT", "", GbaGame.LEFT, cx - u, cy, u, u, Shape.ARM, 'l');
        key("DPAD_RIGHT", "", GbaGame.RIGHT, cx + u, cy, u, u, Shape.ARM, 'r');
        // A and B: B lower left, A upper right, on a slant.
        double t = Math.toRadians(tilt);
        float d = u * 0.95f;
        key("B", "B", GbaGame.B, rx - (float) Math.cos(t) * d, cy - (float) Math.sin(t) * d + u * 0.15f, u * 1.3f, u * 1.3f, Shape.ROUND, ' ');
        key("A", "A", GbaGame.A, rx + (float) Math.cos(t) * d, cy + (float) Math.sin(t) * d + u * 0.15f, u * 1.3f, u * 1.3f, Shape.ROUND, ' ');
        // The shoulders, at the top corners.
        float sw = upright ? w * 0.34f : strips ? side * 0.8f : u * 2.6f, sh = u * 0.85f, sy = upright ? y0 + sh / 2 + u * 0.2f : strips ? sh / 2 + u * 0.25f : cy - u * 2.9f;
        key("LEFT_SHOULDER", "L", GbaGame.L, upright ? sw / 2 : cx, sy, sw, sh, Shape.SHOULDER_L, ' ');
        key("RIGHT_SHOULDER", "R", GbaGame.R, upright ? w - sw / 2 : rx, sy, sw, sh, Shape.SHOULDER_R, ' ');
        // Start and Select: small and round, under the cross, with their names below.
        float ssy = cy + u * 2.75f;
        key("BACK", "SELECT", GbaGame.SELECT, cx - u * 0.75f, ssy, u * 0.62f, u * 0.62f, Shape.SMALL, ' ');
        key("START", "START", GbaGame.START, cx + u * 0.75f, ssy, u * 0.62f, u * 0.62f, Shape.SMALL, ' ');
        float mw = u * 2.1f, mh = u * 0.62f, my = upright ? y0 + u * 0.25f : h - mh - u * 0.3f, mx = strips ? rx : w / 2;
        menu.set(mx - mw / 2, my, mx + mw / 2, my + mh);
        grille.set(rx - u * 1.1f, cy + u * 2.1f, rx + u * 1.1f, cy + u * 3.3f);
        ledX = rx + u * 1.5f;
        ledY = cy - u * 1.9f;
        invalidate();
    }

    private void key(String b, String label, int bit, float x, float y, float w, float h, Shape s, char arm) {
        keys.put(b, new Key(new RectF(x - w / 2, y - h / 2, x + w / 2, y + h / 2), label, bit, s, arm));
    }

    @Override protected void onDraw(Canvas c) {
        float w = getWidth(), h = getHeight();
        if (keys.isEmpty()) return;
        if (screen != null) {
            // The shell: lit from above, a little darker towards the bottom. The game shows through
            // a hole where its screen is (it is drawn behind this view), in a dark glass bezel.
            path.reset();
            path.setFillType(Path.FillType.EVEN_ODD);
            path.addRect(0, 0, w, h, Path.Direction.CW);
            if (screen != null) path.addRect(screen, Path.Direction.CW);
            paint.setShader(new LinearGradient(0, 0, 0, h, SHELL_HI, SHELL_LO, Shader.TileMode.CLAMP));
            c.drawPath(path, paint);
            paint.setShader(null);
            if (screen != null && !upright) {
                // a thin dark edge either side of the picture, like the bezel's sides
                paint.setColor(0xFF1B1C2E);
                c.drawRect(screen.left - u * 0.18f, 0, screen.left, h, paint);
                c.drawRect(screen.right, 0, screen.right + u * 0.18f, h, paint);
            } else if (screen != null) {
                float b = screen.width() * 0.04f;
                RectF glass = new RectF(Math.max(0, screen.left - b), screen.top - b * 1.2f, Math.min(w, screen.right + b), screen.bottom + b * 1.6f);
                path.reset();
                path.setFillType(Path.FillType.EVEN_ODD);
                path.addRoundRect(glass, b * 1.1f, b * 1.1f, Path.Direction.CW);
                path.addRect(screen, Path.Direction.CW);
                paint.setColor(0xFF1B1C2E);
                c.drawPath(path, paint);
                paint.setColor(0x26FFFFFF);                       // a little light on the glass
                c.drawRect(glass.left + b * 0.4f, glass.top + b * 0.35f, glass.right - b * 0.4f, glass.top + b * 0.45f, paint);
            }
            path.setFillType(Path.FillType.WINDING);
        }
        paint.setColor(screen != null ? WELL : 0x553A3D8E);          // the cross's round dish
        c.drawCircle(cx, cy, u * 1.78f, paint);
        for (Key k : keys.values()) draw(c, k);
        paint.setColor(KEY);                                   // the middle of the cross
        c.drawRect(cx - u / 2 - 1, cy - u / 2, cx + u / 2 + 1, cy + u / 2, paint);
        paint.setColor(0x22000000);
        c.drawCircle(cx, cy, u * 0.16f, paint);
        if (upright && screen != null) {
            c.save();
            c.rotate(tilt, grille.centerX(), grille.centerY());
            paint.setColor(0x55000000);
            for (int row = 0; row < 4; row++) for (int col = 0; col < 6; col++)
                c.drawCircle(grille.left + (col + 0.5f) * grille.width() / 6, grille.top + (row + 0.5f) * grille.height() / 4, u * 0.055f, paint);
            c.restore();
            paint.setShader(new RadialGradient(ledX, ledY, u * 0.22f, 0xFFB6FFC6, 0x007DFF9A, Shader.TileMode.CLAMP));
            c.drawCircle(ledX, ledY, u * 0.22f, paint);
            paint.setShader(null);
            paint.setColor(0xFF7DFF9A);
            c.drawCircle(ledX, ledY, u * 0.07f, paint);
        }
        paint.setColor(screen != null ? 0x33000000 : 0x5514243F);
        c.drawRoundRect(menu, menu.height() / 2, menu.height() / 2, paint);
        paint.setColor(0xEEFFFFFF);
        paint.setTypeface(Typeface.DEFAULT_BOLD);
        paint.setTextSize(menu.height() * 0.48f);
        c.drawText("Menu", menu.centerX(), menu.centerY() - (paint.ascent() + paint.descent()) / 2, paint);
    }

    private void draw(Canvas c, Key k) {
        boolean on = (lit & k.bit) != 0;
        RectF r = k.at;
        float drop = on ? 0 : u * 0.08f;                      // a key that is up casts a small shadow
        switch (k.shape) {
            case ARM -> {
                paint.setColor(0x55000000);
                c.drawRect(r.left, r.top + drop, r.right, r.bottom + drop, paint);
                paint.setShader(new LinearGradient(0, r.top, 0, r.bottom, on ? LIT : KEY, on ? LIT_LO : KEY_LO, Shader.TileMode.CLAMP));
                c.drawRect(r, paint);
                paint.setShader(null);
                float ax = r.centerX(), ay = r.centerY(), s = u * 0.16f;
                path.reset();
                switch (k.arm) {
                    case 'u' -> { path.moveTo(ax, ay - s); path.lineTo(ax - s, ay + s * 0.6f); path.lineTo(ax + s, ay + s * 0.6f); }
                    case 'd' -> { path.moveTo(ax, ay + s); path.lineTo(ax - s, ay - s * 0.6f); path.lineTo(ax + s, ay - s * 0.6f); }
                    case 'l' -> { path.moveTo(ax - s, ay); path.lineTo(ax + s * 0.6f, ay - s); path.lineTo(ax + s * 0.6f, ay + s); }
                    default -> { path.moveTo(ax + s, ay); path.lineTo(ax - s * 0.6f, ay - s); path.lineTo(ax - s * 0.6f, ay + s); }
                }
                path.close();
                paint.setColor(on ? 0xCCFFFFFF : 0x886E7184);
                c.drawPath(path, paint);
            }
            case ROUND -> {
                float rad = r.width() / 2;
                paint.setColor(screen != null ? WELL : 0x553A3D8E);
                c.drawCircle(r.centerX(), r.centerY(), rad * 1.22f, paint);
                paint.setColor(0x55000000);
                c.drawCircle(r.centerX(), r.centerY() + drop, rad, paint);
                paint.setShader(new RadialGradient(r.centerX() - rad * 0.3f, r.centerY() - rad * 0.35f, rad * 1.4f, on ? 0xFFFF8AB0 : 0xFFF1F2F6, on ? LIT : KEY_LO, Shader.TileMode.CLAMP));
                c.drawCircle(r.centerX(), r.centerY(), rad, paint);
                paint.setShader(null);
                paint.setColor(on ? 0xFFFFFFFF : 0xFF8A8DA0);
                paint.setTypeface(Typeface.create(Typeface.SERIF, Typeface.BOLD));
                paint.setTextSize(rad * 0.85f);
                c.drawText(k.label, r.centerX(), r.centerY() - (paint.ascent() + paint.descent()) / 2, paint);
            }
            case SMALL -> {
                float rad = r.width() / 2;
                paint.setColor(screen != null ? WELL : 0x553A3D8E);
                c.drawCircle(r.centerX(), r.centerY(), rad * 1.3f, paint);
                paint.setColor(on ? LIT : KEY);
                c.drawCircle(r.centerX(), r.centerY(), rad, paint);
                paint.setColor(screen != null ? 0xCCE6E8FF : 0xFFC9D4EE);
                paint.setTypeface(Typeface.DEFAULT_BOLD);
                paint.setTextSize(u * 0.24f);
                c.drawText(k.label, r.centerX(), r.bottom + rad * 0.5f + u * 0.24f, paint);
            }
            case SHOULDER_L, SHOULDER_R -> {
                boolean left = k.shape == Shape.SHOULDER_L;
                float big = r.height() * 0.9f, small = r.height() * 0.2f;
                float[] radii = left ? new float[] {big, big, small, small, small, small, big * 0.8f, big * 0.8f}
                    : new float[] {small, small, big, big, big * 0.8f, big * 0.8f, small, small};
                path.reset();
                path.addRoundRect(r, radii, Path.Direction.CW);
                paint.setShader(new LinearGradient(0, r.top, 0, r.bottom, on ? LIT : 0xFFE9EAF0, on ? LIT_LO : KEY_LO, Shader.TileMode.CLAMP));
                c.drawPath(path, paint);
                paint.setShader(null);
                paint.setColor(on ? 0xFFFFFFFF : INK);
                paint.setTypeface(Typeface.DEFAULT_BOLD);
                paint.setTextSize(r.height() * 0.42f);
                c.drawText(k.label, r.centerX(), r.centerY() - (paint.ascent() + paint.descent()) / 2, paint);
            }
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    @Override public boolean onTouchEvent(MotionEvent e) {
        Set<String> now = new HashSet<>();
        int a = e.getActionMasked();
        if (a == MotionEvent.ACTION_DOWN && down.isEmpty() && menu.contains(e.getX(), e.getY())) { onMenu.run(); return true; }
        if (a == MotionEvent.ACTION_DOWN && upright && e.getY() < top) return false;          // the screen part: nothing to press
        if (a != MotionEvent.ACTION_UP && a != MotionEvent.ACTION_CANCEL) {
            for (int i = 0; i < e.getPointerCount(); i++) {
                if (a == MotionEvent.ACTION_POINTER_UP && i == e.getActionIndex()) continue;
                float slack = u * 0.25f;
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
