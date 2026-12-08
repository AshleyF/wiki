# Personal Wiki static site

A dependency-free, client-rendered wiki for GitHub Pages. Content lives in plain-text Markdown files under `pages/`; `app.js` fetches and renders them into the HTML shell.

## Run locally

Browsers usually block `fetch()` from pages opened directly with `file://`, so serve the folder over HTTP:

```sh
python3 scripts/serve-wiki.py 8000
```

Then open `http://localhost:8000`.

The local server serves AAC `.m4a` drum assets as `audio/mp4`, regardless of the operating system's MIME table. Wiki drum blocks, Rhythm Explorer, and the Triplet Vocabulary Trainer use the same generated AAC catalog at `projects/rhythm-explorer/assets/drums-aac/library.json`. Keep the generated tree intact when replacing it. The previous WAV catalog remains in `assets/drums/` for comparison and rollback.

Standalone tools live under `projects/`. The piano tools include the timed reading trainer at `projects/piano/` and the endless letter, grand-staff, and ear-training flashcards at `projects/piano-flashcards/`.

## Add a page

1. Add `pages/my-page.md`.
2. Link to it as `[My page](#/my-page)`.
3. Optionally add it to the sidebar in `index.html`.

The hash-based URL is intentional: GitHub Pages always serves `index.html`, while a path such as `/my-page` would otherwise produce a 404 on a static host.

## Extension blocks

Fenced blocks select a renderer by their language label:

````md
```strudel
note("c3 e3 g3")
```
````

````md
```abc
X:1
T:Example
M:4/4
L:1/8
K:C
CDEF GABc | cBAG FEDC |]
```
````

````md
```drums
tempo 104
meter 4/4
division 8
hh: x x x x x x o x
sn: . . x . . . x .
bd: x . . x . x . .
wb: . . . . . . x .
```
````

````md
```math
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
```
````

````md
```cube-cmll edges=hide center=hide
R U R' U R U2 R'
```
````

Add renderers to `fenceRenderers` in `app.js`. Unknown labels fall back to escaped code. The `strudel` renderer shows a Play button that toggles to Stop during playback, plus a collapsible Source section. It uses the pinned `@strudel/web@1.0.3` browser build from unpkg, so playback requires a network connection unless that dependency is vendored locally. Browsers also require the user to press Play before audio can begin.

The `abc` renderer uses the pinned `abcjs@6.6.3` browser build from jsDelivr to render ABC notation as SVG sheet music and play it through abcjs's synthesized audio. During playback, the current note or chord is highlighted in the score, and playback repeats until stopped. The raw ABC remains available in a collapsible Source section. Ordinary notation defaults to acoustic grand piano playback. ABC is plain-text music notation, so the source remains readable even without the renderer.

The `math` renderer uses the pinned `katex@0.19.0` browser build from jsDelivr. A `math` fence accepts LaTeX-style source and renders it as centered display math using KaTeX's HTML output. The original expression remains available in a collapsible Source section, which opens automatically if the dependency fails to load or the expression is invalid.

The `lisp` and `scheme` fence labels share the dependency-free highlighter in `lisp-highlighter.js`. It subdues delimiters, gives `lambda` and `λ` a dedicated color, and distinguishes special forms, built-ins, numbers, constants, strings, and comments while leaving ordinary identifiers visually quiet. The tokenizer escapes every source token before adding its own markup.

The `drums` renderer uses the pinned `vexflow@4.2.2` browser build from jsDelivr to render a small human-friendly drum notation DSL. The `division` value is the number of source slots in one bar: in 4/4, `division 8` produces eighth-note slots, `division 12` eighth-note-triplet slots, `division 16` sixteenth-note slots, and `division 24` sixteenth-triplet/sextuplet slots; in 6/8, `division 18` produces sixteenth-note-triplet slots and `division 24` produces 32nd-note slots. Simultaneous kit parts share one upward stem and beam, matching compact drum-set notation without filler rests. Its Play button schedules the parsed hits through a dependency-free Web Audio drum synth, highlights the current chord as it plays, and repeats until stopped.

Drum tokens can add common engraving modifiers: `x>` for an accent, `(x)` for a parenthesized ghost note, `x/`, `x//`, or `x///` for one to three tremolo slashes, `f` for a flam, and `d` for a drag. A `stick:` row adds aligned `R`/`L` sticking below the staff. The renderer translates these into VexFlow articulations, parentheses, tremolo slashes, grace-note groups, and annotations. Additional rows include crash (`cr`), ride (`rd`), high/mid/floor toms (`ht`, `mt`, `ft`), and pedal hi-hat (`ph`).

In tuplet grids, dotted space after a single landing hit can engrave as that hit's longer duration. This keeps rudiments such as Single Stroke Seven readable as a sextuplet plus accented quarter-note landing while preserving the plain slot-based source.

The `cube-cmll` renderer is a dependency-free port of Brief Cubing's case-generation approach. It applies the inverse of the written algorithm to a solved facelet model, then renders a CMLL top-layer diagram. Fence options can reveal edges or the U center and specify an AUF or cube rotation.

Strudel blocks are evaluated as JavaScript. Only publish Markdown from authors you trust; this wiki is not designed to safely render untrusted contributions. Strudel is AGPL-3.0 licensed, so review that license before distributing a derived or bundled deployment.

The parser is intentionally small rather than fully CommonMark-compliant. It supports basic pipe-delimited tables with a Markdown delimiter row and optional column alignment, but nested lists, images, raw HTML, multiline quotes, and complex inline nesting are not supported. If those become important, replace `renderMarkdown()` with a maintained parser while keeping the same page format and extension registry.

## GitHub Pages

Published site: [https://ashleyf.github.io/wiki/](https://ashleyf.github.io/wiki/)

Publish this directory from a branch or GitHub Actions. Relative asset and content URLs make it work both at a user site and under a project subpath. File names must use lowercase letters, digits, and hyphens because the router rejects other characters.
