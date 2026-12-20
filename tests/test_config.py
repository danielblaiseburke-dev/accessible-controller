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
