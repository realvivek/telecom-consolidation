# Story-mode QA

Playwright harnesses for the 3D story mode. Every suite drives the real page
through `window.__STORY` and reads the label DOM, so what is asserted is what
is on screen.

    python3 -m http.server 8899        # from the repo root
    cd qa && npm install
    node assert.mjs      # invariants at every half-year, four viewports
    node still.mjs       # nothing moves while a chapter plays
    node play.mjs        # prologue held, playback, chapter hand-over
    node interact.mjs    # tap vs drag, walk-up, rotate, close/reopen
    node walk.mjs 430 800   # contact sheet — render it and LOOK at it
    node smoke.mjs       # quick open/scrub/screenshot pass

If Playwright's own Chromium is not installed, point QA_CHROME at one
(e.g. QA_CHROME=/opt/pw-browsers/chromium-1194/chrome-linux/chrome).

The invariants, from the hard requirements:
- No two plates overlap; none off-frame or on the interface.
- No leader crosses a leader or another plate; every plate has a roof dot.
- Leaders bounded; plates always measured, never a fallback size.
- Lit and named are the same set.
- No plate moves within a chapter; the camera shot is byte-identical in
  every chapter.

Also:
    node scan.mjs        # plate-to-own-building closeness + minimum stem length
    node explain.mjs     # dump solver inputs, re-solve offline, show hint compliance
    node bubbles.mjs     # bubble-map names across the clock (early years included)
    node stepper.mjs     # phone stills stepper: no engine download, nav, deep links
    node stills.mjs      # re-render the stepper stills with the live engine
    node content.mjs     # media rows in the ledger, regulatory markers on charts
    node sw.mjs          # offline: page and stepper reload with no server
    node sharecards.mjs  # regenerate s/ share pages and 1200x630 cards
