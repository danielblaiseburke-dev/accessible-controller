from pathlib import Path

import pytest

from voice_helper.config import ConfigError, load_config, parse_config

ROOT = Path(__file__).resolve().parent.parent


def test_default_config_loads():
    cfg = load_config(ROOT / "config" / "default.toml")
    assert cfg.buttons["up"] == "DPAD_UP"
    assert cfg.buttons["yes"] == "A"  # alias resolved
    assert {"go", "stop", "a", "b"} <= set(cfg.vocabulary)
    assert cfg.keyboard["A"] == "x" and cfg.keyboard["DPAD_UP"] == "up"


def test_unknown_button_rejected():
    with pytest.raises(ConfigError, match="unknown button"):
        parse_config({"buttons": {"jump": "SPACE"}})


def test_alias_must_point_to_a_button_word():
    with pytest.raises(ConfigError, match="not in"):
        parse_config({"buttons": {"a": "A"}, "aliases": {"yes": "x"}})


def test_word_used_twice_rejected():
    with pytest.raises(ConfigError, match="used twice"):
        parse_config({"buttons": {"stop": "A"}})


def test_stop_word_required():
    with pytest.raises(ConfigError, match="stop word"):
        parse_config({"buttons": {"a": "A"}, "hold": {"stop_words": []}})


def test_check_reports_bad_config(tmp_path, capsys):
    from voice_helper.selfcheck import run_check

    assert run_check(str(tmp_path / "missing.toml"), str(tmp_path / "no-model")) == 1
    assert "[FAIL] word list" in capsys.readouterr().out


def test_user_settings_override_defaults(tmp_path):
    from voice_helper.config import load_config
    default = tmp_path / "default.toml"
    default.write_text('[settings]\ntap_ms = 120\nconfirm_ms = 200\n[buttons]\nup = "DPAD_UP"\na = "A"\n')
    user = tmp_path / "settings.toml"
    user.write_text('[settings]\nconfirm_ms = 350\n[aliases]\npress = "a"\n')
    cfg = load_config(default, user)
    assert cfg.confirm_ms == 350 and cfg.tap_ms == 120
    assert cfg.buttons["press"] == "A" and cfg.buttons["up"] == "DPAD_UP"


def test_set_value_updates_template(tmp_path):
    import tomllib
    from voice_helper.settings import ensure_settings_file, set_value
    path = ensure_settings_file(tmp_path / "VH" / "settings.toml")
    set_value(path, "settings", "confirm_ms", "300")
    set_value(path, "settings", "confirm_ms", "350")
    set_value(path, "aliases", "press", '"a"')
    set_value(path, "newsection", "x", "1")
    data = tomllib.loads(path.read_text())
    assert data["settings"] == {"confirm_ms": 350}
    assert data["aliases"] == {"press": "a"}
    assert data["newsection"] == {"x": 1}
