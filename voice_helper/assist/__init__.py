"""AI Assist: a spoken goal ("assist, go talk to that person") that the app carries out itself.

It works from the picture on the screen only, like a person would. It never reads the game's memory
or its files, and everything runs on this computer.

- speech.py: what the player asked for
- capture.py: takes the game's picture from the mGBA window
- brain.py: two small vision models, in a program of their own
- eyes.py: follows the player's steps and keeps a map of what has been seen (scene.py)
- route.py: finds the way
- runner.py, battle.py: carry it out, one press at a time, and give way to any spoken command

Simple commands never pass through here (see engine.py).
"""
