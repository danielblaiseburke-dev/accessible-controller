"""The Minish Cap: every combo, what unlocks it, and how the game says that something was found.

From guides and the instruction booklet (list and sources: docs/COMBO_PROGRESS.md). The waits in the
sequences are first guesses that nobody has measured in the game yet. The sword is on B and the
other item on A, as in the app's ready-made profile.
"""

GAME = "The Legend of Zelda: The Minish Cap"

# In the order of the story. Everything not marked optional has to be found before the next stage,
# so finding one thing tells that all of the earlier stages' things were found too.
STAGES = [
    ["smiths_sword", "small_shield"],
    ["ezlo", "jabber_nut"],
    ["gust_jar", "earth_element"],
    ["bomb_bag", "kinstone_bag", "scroll_spin_attack"],
    ["grip_ring"],
    ["cane_of_pacci", "fire_element"],
    ["white_sword_2", "scroll_rock_breaker?"],
    ["pegasus_boots", "boomerang?", "scroll_dash_attack?", "scroll_roll_attack?"],
    ["bow"],
    ["mole_mitts", "ocarina_of_wind"],
    ["power_bracelets", "flippers", "scroll_peril_beam?"],
    ["flame_lantern", "water_element"],
    ["white_sword_3", "scroll_sword_beam?"],
    [],
    ["rocs_cape", "wind_element"],
    ["four_sword", "scroll_down_thrust?", "scroll_great_spin?"],
]

# Things found in the same stage that need each other.
IMPLIES = {
    "jabber_nut": ["ezlo"],
    "scroll_spin_attack": ["smiths_sword"],
    "scroll_rock_breaker": ["white_sword_2"],
    "scroll_dash_attack": ["pegasus_boots"],
    "scroll_peril_beam": ["flippers"],
    "scroll_great_spin": ["scroll_spin_attack", "scroll_rock_breaker", "scroll_dash_attack", "scroll_roll_attack",
                          "scroll_sword_beam", "scroll_peril_beam", "scroll_down_thrust"],
}


def _got(name: str, article: str = "the") -> list[str]:
    return [f"You got {article} {name}!"]


def _learned(name: str) -> list[str]:
    return [f"You learned the secret {name}"]


# id: (name, kind, how the game says it was found, how the menu names it)
UNLOCKS = {
    "smiths_sword": ("Smith's Sword", "Items", _got("Smith's Sword"), "Smith's Sword"),
    "small_shield": ("Small Shield", "Items", ["Princess Zelda gave you a small shield!"], "Small Shield"),
    "ezlo": ("Ezlo, the cap", "Story", [], ""),
    "jabber_nut": ("Jabber Nut", "Story", ["You ate the Jabber Nut!"], "Jabber Nut"),
    "gust_jar": ("Gust Jar", "Items", _got("Gust Jar"), "Gust Jar"),
    "earth_element": ("Earth Element", "Story", _got("Earth Element"), "Earth Element"),
    "bomb_bag": ("Bombs", "Items", _got("Bomb Bag", "a"), "Bombs"),
    "kinstone_bag": ("Kinstone Bag", "Items", _got("Kinstone bag", "a"), "Kinstone Bag"),
    "scroll_spin_attack": ("Spin Attack", "Sword techniques", _learned("Spin Attack"), "Spin Attack"),
    "grip_ring": ("Grip Ring", "Story", _got("Grip Ring"), "Grip Ring"),
    "cane_of_pacci": ("Cane of Pacci", "Items", _got("Cane of Pacci"), "Cane of Pacci"),
    "fire_element": ("Fire Element", "Story", _got("Fire Element"), "Fire Element"),
    "white_sword_2": ("White Sword with two elements", "Items",
                      ["The powers of the Earth and Fire Elements have infused your blade!"], ""),
    "scroll_rock_breaker": ("Rock Breaker", "Sword techniques", _learned("Rock Breaker"), "Rock Breaker"),
    "pegasus_boots": ("Pegasus Boots", "Items", _got("Pegasus Boots"), "Pegasus Boots"),
    "boomerang": ("Boomerang", "Items", ["You got a boomerang! This", "You got the Magical Boomerang!"], "Boomerang"),
    "scroll_dash_attack": ("Dash Attack", "Sword techniques", _learned("Dash Attack"), "Dash Attack"),
    "scroll_roll_attack": ("Roll Attack", "Sword techniques", _learned("Roll Attack"), "Roll Attack"),
    "bow": ("Bow", "Items", ["You got a bow! Now you can", "You got the Light Arrow!"], "Bow"),
    "mole_mitts": ("Mole Mitts", "Items", _got("Mole Mitts"), "Mole Mitts"),
    "ocarina_of_wind": ("Ocarina of Wind", "Items", _got("Ocarina of Wind"), "Ocarina of Wind"),
    "power_bracelets": ("Power Bracelets", "Story", _got("Power Bracelets"), "Power Bracelets"),
    "flippers": ("Flippers", "Items", _got("flippers"), "Flippers"),
    "scroll_peril_beam": ("Peril Beam", "Sword techniques", _learned("Peril Beam"), "Peril Beam"),
    "flame_lantern": ("Flame Lantern", "Items", _got("Flame Lantern"), "Flame Lantern"),
    "water_element": ("Water Element", "Story", _got("Water Element"), "Water Element"),
    "white_sword_3": ("White Sword with three elements", "Story",
                      ["The power of the Water Element has infused your blade!"], ""),
    "scroll_sword_beam": ("Sword Beam", "Sword techniques", _learned("Sword Beam"), "Sword Beam"),
    "rocs_cape": ("Roc's Cape", "Items", _got("Roc's Cape"), "Roc's Cape"),
    "wind_element": ("Wind Element", "Story",
                     [*_got("Wind Element"), "The power of the Wind Element has infused your blade!"], "Wind Element"),
    "four_sword": ("Four Sword", "Story", ["your blade has become the Four Sword"], "Four Sword"),
    "scroll_down_thrust": ("Down Thrust", "Sword techniques", _learned("Down Thrust"), "Down Thrust"),
    "scroll_great_spin": ("Great Spin Attack", "Sword techniques", _learned("Great Spin Attack"), "Great Spin Attack"),
}

A, B, L, R = "A", "B", "LEFT_SHOULDER", "RIGHT_SHOULDER"


def _press(word: str, button: str) -> dict:
    """One press of a button the player already has a word for: no new word."""
    return {"press": button, "say": word}


def _hold(word: str, *buttons: str) -> dict:
    return {"word": word, "combo": {"mode": "hold", "buttons": list(buttons)}}


def _steps(word: str, *steps: tuple) -> dict:
    """(buttons, milliseconds) one after another; no button = wait."""
    return {"word": word, "combo": {"mode": "sequence", "steps": [
        {"buttons": [b] if b else [], "ms": ms} for b, ms in steps]}}


# (id, name, group, needs, on A, tip, what to say and press)
COMBOS = [
    ("slash", "Sword slash", "Combat", ["smiths_sword"], "", "", _press("sword", B)),
    ("block", "Block with the shield", "Combat", ["small_shield"], "Small Shield", "", _hold("shield", A)),
    ("shield_flip", "Flip an enemy with the shield, then slash", "Combat", ["small_shield", "smiths_sword"], "Small Shield",
     "For the Spiked Beetle", _steps("flip", (A, 900), (B, 120))),
    ("roll", "Roll", "Movement", [], "", "While walking: say a direction first", _press("roll", R)),
    ("mushroom", "Grab and pull", "Movement", [], "",
     "Then a direction, then “stop” to let go. Launches you from a stretchy mushroom", _hold("grab", R)),
    ("shrink", "Shrink or grow", "Movement", ["ezlo"], "", "On a stump, pot or other portal", _press("roll", R)),
    ("bubble", "Pull things in, then blow", "Items", ["gust_jar"], "Gust Jar", "“Stop” blows", _hold("vacuum", A)),
    ("jar_slash", "Gust Jar, then slash", "Combat", ["gust_jar", "smiths_sword"], "Gust Jar",
     "For Puffstool, Helmasaur, Peahat and Big Green ChuChu", _steps("pull", (A, 1800), (None, 150), (B, 120))),
    ("spin_attack", "Spin Attack", "Combat", ["scroll_spin_attack"], "", "", _steps("spin", (B, 1500))),
    ("bomb_throw", "Bomb: place, lift, throw", "Items", ["bomb_bag"], "Bombs", "",
     _steps("bomb", (A, 120), (None, 250), (R, 120), (None, 500), (R, 120))),
    ("fuse", "Fuse Kinstones", "Talking", ["kinstone_bag"], "", "When the person has a thought bubble", _press("fuse", L)),
    ("cane_flip", "Flip with the Cane of Pacci", "Items", ["cane_of_pacci"], "Cane of Pacci",
     "Pots, minecarts, platforms and some enemies", _press("item", A)),
    ("cane_launch", "Launch out of a hole", "Movement", ["cane_of_pacci"], "Cane of Pacci",
     "Facing the hole, then walk into it", _press("item", A)),
    ("rock_breaker", "Rock Breaker", "Combat", ["scroll_rock_breaker"], "", "Facing a pot or rock", _press("sword", B)),
    ("split", "Split into copies", "Combat", ["white_sword_2"], "",
     "On a glowing tile; then walk over the others", _hold("double", B)),
    ("dash_attack", "Dash Attack", "Combat", ["scroll_dash_attack"], "Pegasus Boots",
     "Say a direction first; “stop” ends it", _hold("charge", A, B)),
    ("roll_attack", "Roll Attack", "Combat", ["scroll_roll_attack"], "", "While walking: say a direction first",
     _steps("lunge", (R, 120), (None, 270), (B, 120))),
    ("boomerang_slash", "Boomerang, then slash", "Combat", ["boomerang", "smiths_sword"], "Boomerang",
     "For blue ChuChus, Lakitu and Scissors Beetles", _steps("throw", (A, 120), (None, 500), (B, 120))),
    ("dash", "Dash", "Movement", ["pegasus_boots"], "Pegasus Boots", "Say a direction first; “stop” ends it", _hold("dash", A)),
    ("shoot", "Shoot an arrow", "Items", ["bow"], "Bow", "", _press("item", A)),
    ("dig", "Dig", "Items", ["mole_mitts"], "Mole Mitts", "", _press("item", A)),
    ("peril_beam", "Peril Beam", "Combat", ["scroll_peril_beam"], "", "With one heart or less", _press("sword", B)),
    ("fast_swim", "Swim faster", "Movement", ["flippers"], "", "In deep water", _press("item", A)),
    ("dive", "Dive", "Movement", ["flippers"], "", "In deep water", _press("sword", B)),
    ("light", "Light or put out the lantern", "Items", ["flame_lantern"], "Flame Lantern", "", _press("item", A)),
    ("lantern_slash", "Burn, then slash", "Combat", ["flame_lantern", "smiths_sword"], "Flame Lantern", "For Gibdos",
     _steps("burn", (A, 120), (None, 900), (B, 120))),
    ("sword_beam", "Sword Beam", "Combat", ["scroll_sword_beam"], "", "When all hearts are full", _press("sword", B)),
    ("jump", "Jump", "Movement", ["rocs_cape"], "Roc's Cape", "", _press("item", A)),
    ("glide", "Long jump and glide", "Movement", ["rocs_cape"], "Roc's Cape", "“Stop” lands", _hold("glide", A)),
    ("down_thrust", "Down Thrust", "Combat", ["scroll_down_thrust"], "Roc's Cape", "",
     _steps("thrust", (A, 120), (None, 200), (B, 150))),
    ("great_spin", "Great Spin Attack", "Combat", ["scroll_great_spin"], "", "",
     _steps("tornado", (B, 1500), *[(B, 60)] * 10)),
]
