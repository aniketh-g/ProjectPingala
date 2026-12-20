# Piṅgala

The website for Piṅgala, a Sanskrit metre-aware chanting synthesiser. Plain HTML/JS, served by GitHub Pages.
The model runs on a separate inference API; this repo has no model, weights or recordings.

Local development (with the private model repo next to this one):

    PINGALA_SITE=../ProjectPingala .venv-matcha/bin/python -m uvicorn server.api:app --port 8000

then open http://localhost:8000.
