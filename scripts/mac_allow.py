"""Brings up macOS's microphone and camera questions once, during setup.

OpenCV can only ask for the camera from a program's main thread. Everplay opens the camera in the
background, so without this the first try fails and macOS never asks.
"""

import time


def microphone() -> str:
    try:
        import sounddevice as sd
        with sd.InputStream(channels=1):
            time.sleep(0.5)
        return "opened"
    except Exception as exc:
        return f"not opened ({exc})"


def camera() -> str:
    try:
        import cv2
        cap = cv2.VideoCapture(0)
        ok = cap.isOpened()
        cap.release()
        return "opened" if ok else "not opened"
    except Exception as exc:
        return f"not opened ({exc})"


if __name__ == "__main__":
    mic, cam = microphone(), camera()
    print(f"Microphone: {mic}\nCamera: {cam}")
    if cam != "opened" or mic != "opened":
        print("If you chose Don't Allow: System Settings > Privacy & Security > Microphone / Camera, allow Terminal, "
              "then quit Terminal and open it again.")
