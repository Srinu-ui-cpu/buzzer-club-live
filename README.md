# Buzzer Club Live

Buzzer Club is a continuous trivia broadcast with two fictional hosts. Daniel reads the question, the audience gets a ten-second countdown, and Maya gives the answer and explains it. The shared UTC clock starts a new round every 45 seconds. The schedule continues through catalog rollover with no repeated question inside a rolling 48-hour window.

Serve `dist` on a static host. For local testing, run `py -m http.server 4199 --bind 127.0.0.1 --directory dist`. `?broadcast=1` opens a clean 16:9 stage. Press M or click **Enable voices & sound** to allow playback. The first run downloads two Piper voice models and prepares the upcoming lines. Capture the browser stage and its audio in OBS. The main view and `?play=1` share the broadcast clock and support A/B/C/D picks with personal scores.

On Windows, `node broadcast-local.mjs` serves the same clock and stage at `http://127.0.0.1:4201/?broadcast=1&native=1` and renders speech through the installed English male and female voices. Set your OBS Browser Source to this address to use local audio. Keep the process and OBS running, and share the public `?play=1` address with viewers.

`node --test quiz.test.mjs` verifies the countdown, spoken scripts, rolling no-repeat windows, and score settlement. The show uses original quiz material, generated portraits with browser-rendered facial motion, and local voice generation with [Piper models](https://huggingface.co/rhasspy/piper-voices) after the open models download. The [broadcast guide](dist/broadcast-guide.html) covers setup, the trivia endpoint checks, and YouTube disclosure.
