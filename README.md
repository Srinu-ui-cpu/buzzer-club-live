# Buzzer Club Live

Buzzer Club is an original self-running trivia broadcast. The shared UTC clock advances every 45 seconds. The timer opens a hint at 17 seconds, reveals the answer at 31 seconds, and then starts the next round automatically. A 48-hour window contains fewer rounds than the distinct question catalog. The schedule continues past that window and eventual catalog rollover.

Serve the `dist` directory on a static host. To test locally, you can run `py -m http.server 4199 --bind 127.0.0.1 --directory dist`. `?broadcast=1` opens a clean 16:9 stage. The main view and `?play=1` share the same questions and support A/B/C/D votes with a personal score. M enables or mutes synthesized sound. The browser stage is captured by OBS.

`node --test quiz.test.mjs` verifies the clock, the full unique catalog, rolling 48-hour windows including catalog wraparound, and score settlement. The distributed files contain original questions and deterministic puzzles. The art asset in `dist/assets/stage.jpg` is a generated arcade set, and the two animated mascots are drawn in `dist/hosts.mjs`. Refer to the [broadcast guide](dist/broadcast-guide.html) for the endpoint checks and YouTube policy review.
