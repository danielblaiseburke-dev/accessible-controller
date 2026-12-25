from voice_helper.trainer import analyse, recommend_confirm_ms, summarise


def test_early_wrong_guess_is_measured():
    s = analyse("up", ["a", "a", "up", "up"], "up")
    assert s.correct and s.first_guess == "a" and s.wrong_ms == 200


def test_clean_sample():
    s = analyse("up", ["up", "up"], "up")
    assert s.correct and s.wrong_ms == 0


def test_misheard_final():
    s = analyse("a", ["up"], "up")
    assert not s.correct and s.final == "up"


def test_recommendation_outlasts_wrong_guesses():
    samples = [analyse("up", ["a", "a", "up"], "up"), analyse("up", ["up"], "up")]
    assert recommend_confirm_ms(samples) == 300
    assert recommend_confirm_ms([analyse("up", ["up"], "up")]) == 150
    assert recommend_confirm_ms([analyse("up", ["a"] * 9 + ["up"], "up")]) == 600


def test_summary_flags_weak_words():
    samples = [analyse("a", ["up"], "up")] * 3 + [analyse("a", ["a"], "a")] * 2
    lines, weak = summarise(samples)
    assert weak == ["a"]
    assert "up x3" in lines[1]
