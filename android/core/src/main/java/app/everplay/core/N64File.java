package app.everplay.core;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** A Nintendo 64 game file. The same game comes in three byte orders (.z64, .v64, .n64); the engine's list is of .z64. */
public final class N64File {
    private N64File() { }

    /** Copies the game in the .z64 order. Returns its SHA-1, or null when it isn't a Nintendo 64 game. */
    public static String copy(InputStream in, OutputStream out) throws IOException {
        MessageDigest sha;
        try { sha = MessageDigest.getInstance("SHA-1"); } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
        byte[] b = new byte[1 << 16];
        int flip = -1;
        for (int n; (n = in.readNBytes(b, 0, b.length)) > 0;) {
            if (flip < 0) {
                flip = n < 4 ? -1 : switch ((b[0] & 255) << 8 | b[1] & 255) { case 0x8037 -> 0; case 0x3780 -> 1; case 0x4012 -> 3; default -> -1; };
                if (flip < 0) return null;
            }
            if (flip > 0) {
                byte[] c = new byte[b.length];
                for (int i = 0; i < n; i++) c[i ^ flip] = b[i];
                n = (n + flip) & ~flip;
                b = c;
            }
            sha.update(b, 0, n);
            out.write(b, 0, n);
        }
        if (flip < 0) return null;
        StringBuilder s = new StringBuilder();
        for (byte x : sha.digest()) s.append(String.format("%02x", x));
        return s.toString();
    }
}
