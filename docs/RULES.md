# Voice Logbook — Build Rules

Every contributor and every CI step must follow these rules.

1. **One-command start.**  
   `docker compose up --build` must start the app with **no `.env` file** and **no API keys**.  
   If `LLM_API_KEY` is empty the `/api/parse` endpoint returns `{ error: "key not set" }` and the frontend falls back to keyword matching — the app still works.

2. **Port 3000 is the product.**  
   The container exposes port 3000. Opening `http://localhost:3000` shows the real Voice Logbook screen — never a default "Welcome to Express" or Vite placeholder.

3. **Voice never controls machinery.**  
   Voice is only for inspection, logging and reporting. A permanent banner states this.  
   If the operator says "lift", "stop" or any control word, reply that the app does not operate machines and take **no action**.

4. **No typing in the operator flow.**  
   Buttons are at least **64 × 64 px**. Text is at least **20 px**. The operator must be able to complete every step with voice or large taps — never a keyboard.

5. **Original, readable code.**  
   Short comments where useful. No lorem ipsum. No unfinished `TODO`s. No features beyond the spec.

6. **Simulated features are labelled.**  
   WhatsApp alerts, SMS alerts and backend sync are mock. Each one shows a visible "Simulated" badge so reviewers know.
