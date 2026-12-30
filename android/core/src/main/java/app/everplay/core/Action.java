package app.everplay.core;

/** Something a word asks for. */
public record Action(Kind kind, String button) {
    public enum Kind { TAP, HOLD, REPEAT, RELEASE, RELEASE_ALL, SLEEP, WAKE, APP, COMBO, SWAP, ASSIST }

    static Action of(Kind k) { return new Action(k, ""); }

    @Override public String toString() { return kind.name().toLowerCase() + (button.isEmpty() ? "" : " " + button); }
}
