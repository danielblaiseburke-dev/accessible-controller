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

1. **find**: scanned manuals on archive.org, then a web search. The game comes from the daily IGDB list.
2. **read**: the model lists button, action and a quote. A button is kept only if that console has it and the quote
   is really on the page, beside the button's name.
   Sites that run copied games in the browser are skipped: their button lists are filler.
3. **judge**: a button is confirmed when at least two *different sites*, and more than half of those naming it, agree.
   What the library already has from one source counts as that site's word. It stops at four or more confirmed
   buttons that make up most of what was found, after 7 pages, or after 3 searches.

`status` is `agree` (two sites), `one source`, or `picture` (only the player's picture). Buttons that are not
confirmed are named in `note`, not saved. A confirmed entry is never replaced by a weaker one, and its confirmed buttons keep their wording.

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
