# Controls agent

Finds what each button does in a game, on any of 25 consoles, and saves it in
[`library/controls.json`](../library/controls.json). It runs by itself on GitHub: no Claude session, no paid key.

**Use it:** Actions > *Look up a game's controls* > *Run workflow*, then type the game and the console.
A picture of the game's own controls screen can be added as a link to an image uploaded to GitHub
(this repository is public, so the picture is too).
With the game left empty, it only re-reads saved games whose source pages changed.

## How it decides

It is a [LangGraph](https://docs.langchain.com/oss/python/langgraph/overview) graph (`graph.py`):

    picture -> find -> read -> judge -- enough --> save
                 ^       ^       |
                 +-------+-------+  next page, or a new search the model writes

1. **find**: the game's scanned manual on archive.org, then web searches, some of them for the buttons still missing.
   The game comes from the daily IGDB list, which also names the sequels, so their pages can be told apart.
2. **read**: the model lists what each button does, with a quote. A button is kept only if that console has it and the quote
   is really on the page, beside the button's name. Manual pages with a drawing of the controller are also read as pictures.
   Skipped: sites that run copied games in the browser, pages about a sequel, a remake, cheats or mods, and
   reprints of a guide already read.
3. **judge**: the model sorts all uses of a button into groups that mean the same. A use needs at least two *different
   sites*. It wins when it has more sites than any other use and at least 40% of those naming the button, or when the
   official manual and one more site give it. Rare extra uses are dropped.
   It goes on until the main buttons are confirmed, or after 12 pages or 7 searches.

A look-up takes between 6 minutes and 1 hour 40 minutes: accuracy comes before speed.

`status` is `agree` (two sites), `one source`, or `picture` (only the player's picture). Buttons that are not
confirmed are named in `note`, and what one site says about them is under `unconfirmed`, not in `controls`. A confirmed entry is never replaced by a weaker one, and its confirmed buttons keep their wording.

## What it uses

| Part | Default | Change it with |
| --- | --- | --- |
| Model | Qwen3.5 9B (Apache 2.0) in llama.cpp on the same machine, text and pictures | `CONTROLS_MODEL_URL`, `CONTROLS_MODEL`, `CONTROLS_MODEL_KEY` (any OpenAI-style server; not tried) |
| Web search | Firecrawl without a key, a daily allowance per address | `FIRECRAWL_API_KEY` secret, for an allowance of its own |
| Watching runs | Off | `LANGSMITH_API_KEY` secret, a *Tracing Only* key. An account outside the US region also needs the `LANGSMITH_ENDPOINT` variable |

With LangSmith on, each look-up is one trace in the project `everplay-controls-agent`: every step, page read, model
answer and time. Pictures, keys and e-mail addresses are taken out first (`watch.py`). Its free plan takes 5,000
traces a month and keeps them 14 days; without a card on file, further ones are dropped, not billed.

Pages are fetched directly, under the name `EverplayControlsBot`. Sites whose robots.txt turns that name or
AI assistants away are skipped, and so are sites that refuse.

## On a computer

    pip install -r controls_agent/requirements.txt pytest
    python -m pytest controls_agent
    gh release download game-catalog -p games.json.gz
    llama-server -m Qwen3.5-9B-Q4_K_M.gguf --mmproj mmproj-F16.gguf -c 12288 -np 1 --jinja --port 8091
    python -m controls_agent lookup "Golden Sun" GBA --picture screen.jpg
    python -m controls_agent changes
