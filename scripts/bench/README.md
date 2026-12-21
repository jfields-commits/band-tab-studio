# Audio → tab benchmark

13 riffs written as tab data (`riffs.ts`: Drop D / standard, 95–180 BPM; chugs, gallops, power chords, octaves, single-note runs,
hammer-ons, slides, syncopation, a breakdown). 9 are for tuning (`train`), 4 are held out (`test`: djent, stdchug, emo, breakdown) and
must not be tuned on.

Each riff is played through the app's own HQ engine (real DI samples → NAM EVH 5153 amp → cab; also the clean amp) and made into four
variants: `dist` (clean take through the amp), `clean`, `drift` (a player who speeds up and slows down ±3 %, 1 % fast overall, pitch untouched)
and `real` (room reverb + hiss + hum + 128 kbps mp3).

    npx tsx scripts/bench/run.mts                       # render + Basic Pitch -> scripts/bench/.bench-cache (~20 min on 2 shared cores, incremental)
    npx vitest run --config tests/bench/vitest.config.ts --reporter=verbose   # score every pipeline
    BENCH_PIPE=legacyRiff BENCH_VARIANTS=dist,real BENCH_JSON=out.json npx vitest run --config tests/bench/vitest.config.ts --reporter=verbose

Needs ffmpeg, Chrome (`CHROME=`), Playwright (`PLAYWRIGHT=`, default /opt/npm-tools/node_modules/playwright). Starts its own vite on port 5231.

Metrics (`score.ts`): onset / pitch / string+fret F1 (50 ms, `src/guitab/eval.ts`, best global offset), `rhythm` = F1 of written 16th positions after
quantizing (this is what punishes a wrong tempo or grid), `value` = share of matched positions with the right note value, `pm` = palm-mute
flag accuracy, tempo error and whether it is a half/double reading.

Pipelines (`pipelines.ts`): `legacyRiff` (current Legacy "Riff" mode = `src/riff3.ts`), `legacyRiffBaseline` (frozen copy of riff3 before the
accuracy work), `legacyAi` (Legacy "AI" mode). The Guitab engine needs its ONNX models from huggingface.co, so it is not part of this benchmark
(dev-eval.html scores it by hand).
