"""AI Assist: a spoken goal ("assist, go talk to that person") that the app carries out itself.

- speech.py: the sentences it understands
- memory.py: reads the running game's memory in mGBA (never writes to it)
- firered.py: where Pokemon FireRed / LeafGreen keep the player, the people and the map
- route.py: finds the way
- runner.py: walks it, one step at a time, and gives way to any spoken command

Simple commands never pass through here (see engine.py).
"""
