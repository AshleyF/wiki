# Personal Wiki: agent guide

This file is the project briefing for coding agents and maintainers. Read it before changing the site.

## Purpose and product concept

Personal Wiki is a personal, static wiki for writing ordinary prose alongside small domain-specific languages. The source of truth is meant to remain readable plain text—currently a deliberately small Markdown dialect—while the browser turns selected fenced blocks into richer, interactive artifacts.

The first interactive custom language is Strudel. A note can explain a musical idea and place executable Strudel code directly beside the explanation:

````md
```strudel
note("c3 e3 g3").sound("sawtooth")
```
````

The first notation language is ABC. A note can include compact text music notation and have the browser render it as staff notation:

````md
```abc
X:1
K:C
CDEF GABc |]
```
````

The first purpose-built notation language is `drums`. It avoids forcing drum-kit notation through ABC and instead renders a small drum DSL with VexFlow:

````md
```drums
tempo 104
meter 4/4
hh: x x x x x x o x
sn: . . x . . . x .
bd: x . . x . x . .
wb: . . . . . . x .
```
````

Cubing notes use a standard algorithm body with a purpose-specific fence label:

````md
```cube-cmll edges=hide center=hide
R U R' U R U2 R'
```
````

The long-term idea is broader than music. Future fences might describe drawing gestures, diagrams, visualizations, timelines, or other small languages. The prose must remain useful when read as raw text. Interactive rendering is progressive enhancement, not the canonical representation of the note.

## Non-negotiable constraints

- The deployed site must work as static files on GitHub Pages.
- There is no application server, database, server-side rendering, or runtime API.
- Wiki content remains plain-text files committed with the site.
- URLs and assets must work when the site is hosted under a GitHub project subpath.
- Page navigation must not require server-side fallback routing.
- Unknown fenced languages must remain visible as escaped source code.
- Do not introduce a build system or framework casually. The current zero-build design is intentional.

Third-party browser dependencies are acceptable when they unlock an interactive language, but they should be pinned to a version and documented. Consider whether a dependency should eventually be vendored for offline use and deterministic deployment.

Browser-generated audio shared by the wiki and standalone projects should route through `projects/shared/audio-output.js`. Its moderate gain lift and compressor make the site's deliberately conservative synth and sample levels easier to hear while containing overlapping peaks. Preserve musical velocity differences upstream of that output stage, and do not apply the browser-audio boost to MIDI velocities.

Long-running MIDI practice tools share `projects/shared/screen-wake-lock.js`. It wraps the standard Screen Wake Lock API, releases the lock when the document is hidden, reacquires it on return while the practice state remains active, and silently degrades when the API is unavailable. The Piano Reading Trainer holds it while running or paused awaiting the correct note; the Triplet Vocabulary Trainer holds it only during playback; Piano Flashcards holds it while either MIDI port is selected. Do not replace it with hidden looping video or duplicate wake-lock lifecycle code in individual projects. Run `node projects/shared/screen-wake-lock.test.mjs` when changing it.

## Shared behavior and change propagation

For intentional browser audio, call `requestMediaPlaybackSession()` from `projects/shared/audio-output.js` before starting or resuming Web Audio. It requests media playback on browsers that expose the Audio Session API, allowing audible playback on iPhones in Silent Mode. Don't request it for microphone input or MIDI-only playback; leave unsupported browsers on their existing path.

On the next explicit playback after backgrounding, the shared helper reasserts the media category and `recoverPlaybackContext()` replaces stale site-owned audio contexts, even if WebKit still reports them as running. Reconnect nodes that belong to the old context; decoded drum buffers can still be reused. Don't start playback on a visibility event.

The iPhone Triplet Trainer target lives in `ios/TripletTrainer.xcodeproj`. Its build bundles the canonical trainer and shared modules rather than maintaining an iOS copy of the rhythm logic. Native code adapts bundled asset serving, CoreMIDI, and screen wake; VexFlow's iOS copy must stay at the same pinned version as the web trainer. Keep the GitHub Pages site independent of the Xcode build.

Prefer one shared implementation whenever two pages or tools are intended to render, play, or behave the same way. Before recreating a renderer, control, scheduler, parser, or interaction in a standalone project, search the repository for an existing implementation that can be extracted into a DOM-independent module or otherwise reused. A shared dependency is preferable to silently divergent copies when the product requirement is parity.

If duplication is genuinely necessary, document the canonical implementation and list every duplicated consumer beside it in this file. Any later bug fix or behavior change must audit and verify every listed consumer in the same change. Do not tell a maintainer that a fix applies “everywhere” unless the behavior is shared or every copy has actually been inspected and tested.

## Repository map

```text
.
├── index.html       Persistent page shell and sidebar navigation
├── styles.css       All shell, article, responsive, and extension styling
├── app.js           Router, Markdown renderer, extension renderers, interactions
├── cube-notation.js Cubing facelet model and CMLL SVG renderer
├── pages/           Plain-text wiki content
│   ├── home.md
│   ├── sound.md
│   └── cubing.md
├── projects/        Standalone static experiments and reusable project assets
├── README.md        Short operator and author documentation
└── AGENTS.md        Architecture and maintenance guidance (this file)
```

There is intentionally no generated output directory. GitHub Pages serves these files exactly as committed.

## Runtime architecture

The runtime has four layers:

1. `index.html` provides a persistent header, navigation sidebar, and empty `<main id="content">` element.
2. The hash router in `app.js` converts a URL such as `#/music` into `pages/music/index.md`, and nested URLs such as `#/music/rudiments` into matching nested Markdown files.
3. `fetch()` loads that file as plain text and `renderMarkdown()` converts the supported syntax to HTML.
4. Fenced-language renderers and delegated event handlers add behavior to special blocks such as Strudel.

The main page-load flow is:

```text
initial load or hashchange
        ↓
currentPage() validates #/<slug>
        ↓
loadPage() fetches the matching Markdown file under pages/
        ↓
renderMarkdown() walks source line by line
        ↓
inline() handles supported inline syntax
        ↓
HTML replaces #content; shell remains mounted
```

All content navigation uses hash URLs such as `#/home`. This is required because GitHub Pages has no rewrite rule that maps `/sound` back to `index.html`. A hash changes client-side state without requesting a different HTML file from the host.

Page paths are restricted by `currentPage()` to lowercase ASCII letters, digits, hyphens, and single `/` separators. This prevents arbitrary paths and defines the file-naming convention. An invalid or missing hash resolves to `home`. A valid path whose file does not exist renders the in-shell not-found state.

## Markdown dialect

`renderMarkdown()` is a small purpose-built renderer, not a CommonMark implementation. It currently supports:

- ATX headings at levels 1–6
- paragraphs
- ordered and unordered single-level lists
- single-line block quotes
- horizontal rules from lines containing four or more hyphens
- forced line breaks from a trailing backslash at the end of a paragraph line
- fenced code blocks using triple backticks
- pipe-delimited tables with a delimiter row and optional column alignment
- inline code, bold, emphasis, and links

It does not support nested lists, images, raw HTML, multiline block quotes, alternate heading syntax, or complex/nested inline markup. Preserve this distinction in documentation and tests. If the content eventually needs broad Markdown compatibility, replace the parser with a maintained implementation rather than continually growing fragile regular expressions. Keep the fenced renderer contract when doing so.

Raw HTML from Markdown is intentionally unsupported. `escapeHtml()` runs before inline substitutions, and ordinary fenced code is escaped. Link destinations are limited to `http:`, `https:`, `mailto:`, hash links, and restricted relative paths under `projects/`. Do not weaken these rules without explicitly redesigning the trust model.

Rendered external `http:` and `https:` Markdown links and local `projects/...` links open in a new tab with `target="_blank"` and `rel="noopener noreferrer"`. Hash wiki links and `mailto:` links stay in the current browsing context. Project-relative links deliberately accept only lowercase letters, digits, slashes, and hyphens; traversal and arbitrary relative assets remain rejected.

## Fenced-language extension architecture

`fenceRenderers` is the extension registry. The word immediately following an opening triple-backtick fence selects a renderer:

```js
const fenceRenderers = {
  languageName(source) {
    return "...rendered HTML...";
  },
  default(source, language) {
    return "...escaped fallback...";
  }
};
```

To add a language:

1. Choose a stable, lowercase fence label.
2. Add a renderer to `fenceRenderers`.
3. Escape source whenever it is inserted into HTML or an attribute.
4. Prefer delegated events on `#content`, because page navigation replaces its descendants.
5. Add language-specific styles with a distinct class namespace.
6. Ensure an unknown or failed block still leaves its source readable.
7. Add an example page or example block that exercises the integration.

Renderers are synchronous HTML producers at present. Expensive libraries should initialize lazily on first interaction where practical. If a renderer needs asynchronous transformation, add an explicit post-render enhancement phase rather than making `renderMarkdown()` itself perform network work.

## Math notation integration

`index.html` loads the pinned `katex@0.19.0` browser CSS and JavaScript from jsDelivr before `app.js`. A `math` fence accepts LaTeX-style source and renders one centered display expression. Authors write LaTeX-like notation, not MathML; `renderMathBlocks()` deliberately requests KaTeX's HTML-only output.

Math rendering is progressive enhancement. `renderMarkdown()` creates a placeholder and a collapsed copy of the escaped source, then `loadPage()` calls `renderMathBlocks()` after replacing `#content`. If KaTeX is unavailable or parsing fails, show a concise error and open the Source section so the canonical text remains readable. Do not add `$...$` or `$$...$$` parsing to the small inline Markdown renderer as a side effect of this fence; inline-math syntax would be a separate parser feature with its own escaping and delimiter rules.

## Lisp syntax highlighting

`lisp` and `scheme` fences share the DOM-independent tokenizer in `lisp-highlighter.js`. Keep it small and Scheme-oriented rather than adding a general highlighting runtime: delimiters are intentionally subdued, `lambda` and `λ` receive their own emphasis, and special forms, common built-ins, numbers, constants, strings, and comments are distinguished without coloring every identifier. All source fragments must pass through the module's HTML escaper before it emits `<span>` markup. Run `node lisp-highlighter.test.mjs` after changing tokenization or token classes.

## ABC notation integration

`index.html` loads the pinned `abcjs@6.6.3` browser bundle from jsDelivr before `app.js`. An `abc` fence renders a notation panel with a target `<div>` for generated SVG, a single Play/Stop button, and a collapsible copy of the raw source.

ABC rendering is a progressive enhancement. `renderMarkdown()` creates the placeholder HTML synchronously, then `loadPage()` calls `renderAbcBlocks()` after replacing `#content`. `renderAbcBlocks()` passes each decoded ABC source string to `window.ABCJS.renderAbc()` with responsive SVG sizing and stores the first returned visual object on the block for playback. If the library is unavailable or rendering throws, the notation area shows a concise error and the escaped source remains available in the collapsible Source section.

ABC playback uses abcjs's built-in synth API rather than translating ABC to Strudel. The first user click creates or resumes a shared `AudioContext`, initializes `ABCJS.synth.CreateSynth()` from the stored visual object, primes the buffer, and starts playback. Ordinary notation defaults to MIDI program `0` (`acoustic_grand_piano`). If the ABC source explicitly looks percussive through a percussion clef or `%%MIDI drum` directive, playback uses MIDI channel 10. This heuristic is intentionally small; future instrument mapping should come from ABC metadata or a project-specific convention rather than hard-coded page names.

ABC playback highlighting uses `ABCJS.TimingCallbacks`. The first version intentionally keeps the cursor simple: `eventCallback` clears the previous `.abc-current-note` class and applies it to the current event's SVG elements. `renderAbc()` must keep `add_classes: true` so the generated SVG remains suitable for styling. Stop, end-of-tune, and navigation must clear the highlight.

Only one audio source should play at a time. Starting ABC playback calls `stopStrudelBlocks()` and starting Strudel playback calls `stopAbcBlocks()`. Navigation stops both.

ABC source is declarative music notation, not executable JavaScript. It is still third-party parser input, so keep the raw source visible, escape all fallback HTML, and avoid accepting untrusted remote Markdown without revisiting the broader trust model.

## Piano score integration

The `piano-score` fence is the wiki's compact, interactive score format for piano practice. It accepts `title`, `tempo`, `meter`, `clef`, the optional `note-names show|hide` directive, and a bar-separated `notes:` body. Note tokens use scientific pitch plus a duration (`C4:q`), `r` represents a rest (`r:e`), brackets represent chords (`[C4,E4,G4]:h`), and a trailing duration dot makes a dotted value (`F4:q.`). Each written measure must exactly fill the declared meter. Note names are hidden by default; when enabled, compact pitch-class labels appear beneath playable notes while rests remain unlabeled.

VexFlow renders the score and the parsed event list drives playback and note highlighting. Each block's tempo control starts from the source `tempo` directive and remains a playback-only override. Both browser and MIDI playback use a 100 ms rolling lookahead, so live tempo changes affect the next unscheduled interval without restarting the song. Browser audio is the fallback; while the score's shared MIDI connection is enabled and an output is selected, Play sends channel-1 note events to that output instead. Stop must cancel the scheduler, clear the output queue, send explicit note-offs for pitches used by the performance, and send All Sound Off plus All Notes Off so Reset responds promptly even with a virtual MIDI destination. Ordinary note gates use 96% of their written duration: this leaves repeated pitches articulated without turning quarter notes into an audibly staccato sequence. Playback normally keeps the current event centered horizontally and vertically, but wheel, touch, pointer, tempo, or keyboard scrolling interaction suspends automatic scrolling for a short quiet period; continued interaction extends that period. Follow mode is deliberately untimed: it skips written rests, highlights the next playable event, and advances only when the selected MIDI input supplies the exact pitch or chord. Reset stops automatic playback and returns the cursor to the first playable event; when invoked during Follow, it restarts Follow from that event. The selected input shares the Piano Reading Trainer's `piano-reading-trainer-midi-input` preference, and the selected output persists under `personal-wiki-piano-score-midi-output`. Starting another wiki audio block, navigating, hiding the document, or blurring the window must stop score playback and following cleanly without disabling the MIDI connection.

## Drum notation integration

The wiki, Rhythm Explorer, and Triplet Vocabulary Trainer use `DRUM_SAMPLE_CATALOG_URL` from `projects/shared/drum-sample-catalog.js`. It points to the generated AAC-LC delivery tree at `projects/rhythm-explorer/assets/drums-aac/`. Copy the entire export as-is, including auditions. The older `assets/drums/` WAV tree is retained for comparison and rollback, not selected at runtime. Run `python3 scripts/serve-wiki.py` for local testing with the `audio/mp4` MIME type. The local `projects/rhythm-explorer/drum-sample-aac-check.html` fixture compares decoded attack timing and ride decay against the WAV baseline.

Leaf sample manifests may optionally define `gain.low_velocity_expansion` with `reference_velocity` and a negative `minimum_gain_db`. Playback applies a linear-in-decibels ramp from that minimum at velocity 1 to unity at the reference velocity, with no change above it. Use this only for a kit whose recorded acoustic range is perceptually too narrow; the Evans practice pad uses it to separate ghost strokes from ordinary hits without changing the snare kits or MIDI velocities.

Leaf manifests may also define `gain.playback_gain_db` for a fixed browser-audio gain correction when an entire captured articulation is consistently quieter or louder than the rest of the library. This gain is applied after the per-variant gain and low-velocity expansion, and never changes MIDI velocity. Prefer fixing capture levels when possible; use this field for a measured whole-kit mismatch while preserving the articulation's internal velocity differences.

Everything inside an exported sample-kit directory—including `kit.json`, `audition.wav`, and `samples/`—is generated output and must not be hand-edited in this repository. If timing offsets, measured levels, kit IDs, mappings, or any other exported metadata are wrong, report the problem to the capture/exporter workflow and regenerate the kit there. Hand patches will be lost on the next export and create regressions. Consumer code may validate generated metadata and should fail clearly when required invariants are broken, but it must not silently repair or override bad exporter output. Keep integration-only configuration outside generated kit directories.

`index.html` loads the pinned `vexflow@4.2.2` browser bundle from jsDelivr before `app.js`. A `drums` fence renders a VexFlow percussion staff and a collapsible copy of the raw source.

The `drums` DSL is intentionally narrow in its first version:

- `tempo N`
- `meter 4/4`
- `voices auto`, `voices split`, or `voices single`; `auto` is the default
- `division 8`, `division 12`, `division 16`, or `division 24`; the number is the slot count per bar. In 4/4, these correspond to eighth notes, eighth-note triplets, sixteenth notes, and sixteenth-note triplets/sextuplets. In 6/8, `division 18` provides a sixteenth-note-triplet grid and `division 24` provides a 32nd-note grid.
- `hh: ...` for hi-hat
- `sn: ...` for snare
- `bd: ...` for bass drum/kick
- `cr: ...` and `rd: ...` for crash and ride cymbals
- `ht: ...`, `mt: ...`, and `ft: ...` for high, mid, and floor toms
- `ph: ...` for pedal hi-hat
- `wb: ...` for woodblock

Each row currently takes a whole-bar multiple of `division` slots. `x` means hit, `o` means open hi-hat in source semantics, and `.` means an unengraved silent slot. `_` is a playback-only ghost stroke: it occupies and sounds softly on its source slot but is not itself engraved or highlighted. `~` is an ordinary-strength playback-only stroke; `~>` is its strong, accent-velocity counterpart. The triplet-vocabulary page uses `~>` for a clearly audible pedal-hi-hat timekeeper that remains absent from the reduced engraving. Three-slot groups containing hidden playback strokes use `drumHiddenTripletSpellings`: `100` becomes an ordinary quarter note without a tuplet mark, `101` becomes quarter–eighth under a triplet bracket, `110` becomes two eighths plus an eighth rest, and `010` becomes an eighth rest plus a quarter. Necessary rests belong to the reduced melody spelling, not to the hidden playback strokes themselves. Rendering maps hi-hat and woodblock to X noteheads and drums to normal noteheads; stem direction follows the semantic voice rules below. Playback is scheduled from the parsed event grid rather than by reverse-engineering rendered SVG.

When adding rudiments, keep the audible stroke spacing consistent with the existing examples unless the note is deliberately about a different speed. The playback engine computes one source slot as `240 / (tempo * division)` seconds, so equivalent plain-stroke grids need different tempos:

- `division 16` at `tempo 100` is the baseline plain sixteenth-note spacing.
- `division 8` needs `tempo 200` to sound equally fast with plain `x` strokes.
- `division 12` needs `tempo 133.333` to sound equally fast with plain triplet-grid strokes.
- `division 24` needs `tempo 66.667` when the written figure uses twice as many tuplet slots for the same audible stroke spacing.

Do not use diddle shorthand (`x/`) just to save horizontal space when the rudiment is meant to show evenly spaced written strokes. `x/` schedules two hits inside one source slot, so its effective inner stroke spacing is half the slot duration. For diddle-roll examples that use `x/`, slow the slot tempo accordingly; for explicit triplet or paradiddle examples, prefer plain `x` tokens and set `tempo` from the grid division.

Flams and drags add grace-note playback around the written slot. Their grace timing should stay proportional to the current `stepDuration`; do not use a fixed millisecond offset that makes faster rudiments feel rushed or slower rudiments feel too open. When a flam or drag token is accented, the accent applies to the main written stroke, not to the grace note; keep grace-note playback light. Rendering automatically adds tiny sticking annotations to grace notes from the opposite hand; do not duplicate those grace-note stickings in the source DSL.

Keep `drums` separate from ABC. ABC remains useful for melodic staff notation and abcjs playback, but abcjs does not provide idiomatic drum-kit engraving such as X-shaped hi-hat noteheads and compact kit layout. The `drums` fence exists specifically to preserve a human-friendly source format while targeting a renderer with lower-level engraving control.

The renderer treats each slot as one rhythmic event. Every instrument hit in that slot becomes a notehead in a single VexFlow chord with an upward stem; continuous hits provide the shared beam. This deliberately avoids separate percussion voices and the rests they introduce, producing the compact drum-set convention used by teaching tools such as Drumeo.

Notation layout is selected once for the complete `drums` fence. If exactly one instrument row has visible hits, render a one-line staff; audible-but-hidden `_`, `~`, and `~>` events on any row do not disqualify it. If every visible hit also has a single `R` or `L` sticking, place right-hand noteheads above the line and left-hand noteheads below it, place flam/drag grace notes on the opposite side, and omit the now-redundant sticking letters. If sticking is absent or incomplete, keep every visible notehead on the line and retain any available labels. Any visible hit from a second instrument anywhere in the fence—including one crash in an otherwise snare-only phrase—forces the entire fence to use the full five-line percussion staff; never switch layouts bar by bar. The shared eligibility and one-line geometry helpers live in `projects/rhythm-explorer/drum-notation-core.js`, and the wiki renderer plus `reduced-triplet-renderer.js` must use them rather than recreating the rules.

Future rudiment-specific rendering may deserve its own fence, likely `rudiment`, instead of continuing to force all rudiments through VexFlow drum-staff notation. A useful target is the common single-line rudimental engraving style: one horizontal line, right-hand noteheads above the line, left-hand noteheads below the line, rhythm shown by stems/beams, and accents/flams/roll slashes drawn directly. This would preserve the current plain-text `drums`-style source while giving rudiments cleaner notation, simpler dark-mode styling, and more reliable playback highlighting. Keep VexFlow for full drum-staff examples unless this custom renderer is implemented deliberately.

For tuplet grids, the renderer may collapse a beat group that contains one hit followed only by `.` slots into a longer landing note. For example, in `division 24`, `x x x x x x x> . . . . .` engraves as a sextuplet followed by an accented quarter-note landing instead of a short sextuplet note followed by hidden spacer rests. Playback still follows the original source slots.

For ordinary grids such as `division 16`, the renderer may also collapse a hit followed by silent `.` slots into a longer note value when the occupied slot count maps cleanly to a standard duration. For example, `x> . . . d x x x` engraves as an accented quarter note followed by four sixteenth-note events, not as a beamed sixteenth note plus invisible spacer rests. Playback still follows the original source slots. Scan the entire consecutive silent run and choose the longest prefix that maps to a standard duration; do not stop at an invalid intermediate prefix such as three sixteenth slots, because the following fourth slot completes a valid quarter note.

For `division 16` in `meter 4/4`, use the explicit beat-cell spellings in `drumSixteenthBeatSpellings` instead of the generic duration-collapse pass. Each quarter-note beat is one four-slot cell, beams never cross that boundary, rests are consolidated, and equivalent cells always receive the same spelling. The 16 canonical masks are rendered and explained on `pages/music/percussion-notation.md`; treat that page as the visual regression fixture when changing durations, rests, or beam grouping. In particular, preserve compound spellings such as `0001` = dotted-eighth rest plus a standalone sixteenth, `0101` = sixteenth rest plus a beamed eighth–sixteenth pair, `1001` = beamed dotted-eighth–sixteenth, `1100` = two beamed sixteenths plus an eighth rest, and `1101` = a beamed sixteenth–eighth–sixteenth group with partial secondary beams at both ends.

Groove engraving separates semantic voices rather than choosing stems from average staff position. In `voices auto`, a hi-hat or ride row that occupies at least half the grid and has a hit in every quarter-note beat triggers a split: crash/ride/hi-hat/woodblock form the stems-up upper voice, while toms/snare/kick/pedal hi-hat form the stems-down lower voice. Sparse cymbal accents do not trigger the split. `voices split` forces that organization and `voices single` disables it. Keep playback on the original unified event grid; the voice split is engraving-only. This role-based rule is deliberate: moving an otherwise identical lower-voice rhythm between kick and tom must not reverse its stems.

Playback highlighting must honor the engraved duration of collapsed notes and rests. A glyph that consumes several source slots remains current throughout all of those slots; otherwise a correctly engraved quarter note or longer rest appears to go blank after its first subdivision. Store the consumed-slot span on the `StaveNote` and map its rendered SVG elements into every corresponding `drumStepElements` entry. Visible rests are highlighted; invisible spacer rests and playback-only hidden strokes are not.

Tokens may carry idiomatic modifiers: `x>` adds a VexFlow `Articulation('a>')`, `(x)` wraps that row's notehead with `Parenthesis` modifiers, `x/`, `x//`, or `x///` add one to three VexFlow `Tremolo` slashes, `f` attaches one slashed `GraceNote` as a flam, and `d` attaches two beamed grace notes as a drag. Playback treats `x/` as two equal-velocity ordinary strokes by the same hand; the slash is rhythmic shorthand and must not give the second stroke a different timbre or lower velocity. `x//`/`x///` remain short multiple-bounce clusters whose later bounces decay. A separate `stick:` row accepts `R`, `L`, `RL`, `LR`, `K` (kick), or `.` in each slot and adds a bottom-positioned VexFlow `Annotation`. In rendering, a single diddle token such as `x/` expands a simple sticking annotation from `R` to `RR` or from `L` to `LL`, while accented written strokes render their sticking annotation in bold. These are DSL conventions, not VexFlow's own text syntax; VexFlow is the rendering target.

VexFlow's default above-positioned accents can overlap upward stems and beams in compact percussion engraving, and its modifier-level vertical shift is not reliable after this renderer's formatting and beam pass. VexFlow 4.2.2 appends the accent glyph path to the first `.vf-notehead` group without retaining an SVG element on the `Articulation` object. After VexFlow draws the voice and beams, `positionDrumAccents()` identifies that appended direct-child path for accented notes and compares its SVG bounding box with beams crossing the same horizontal position. Inspect the notehead group's actual children rather than using a `:scope` selector. The main notehead glyph is the first direct path and its accent is the second; a flam may append its grace-note slash as a later path in that same outer group, so never select the last path. For a sloped beam, calculate its top edge at the accent's horizontal center rather than using the bounding box's global top. An overlapping accent is translated upward just far enough to leave six pixels beneath it; unbeamed accents retain VexFlow's placement. A beam is the horizontal connector joining eighth notes (one beam), sixteenth notes (two), and shorter values.

VexFlow is an engraving library and does not provide audio. Drum playback therefore uses the same parsed DSL events to schedule Web Audio. Snare, kick, high-tom, mid-tom, floor-tom, crash, and closed-hi-hat hits use the velocity-layered, round-robin sample library under `projects/rhythm-explorer/assets/drums/`; the remaining instruments retain the dependency-free synthesized kit. The wiki selects `ludwig-black-beauty-snare-center` as its default kit through `library.json`, rather than depending on a leaf manifest's directory. Playback honors the optional `tempo` directive, highlights the VexFlow chord at each slot, and loops until the user presses Stop or navigates away. Open hi-hats use the conventional circle just above the X notehead; this marker is added to the finished SVG because VexFlow's generic top annotation is positioned above the beam instead.

Kick, high-tom, mid-tom, floor-tom, crash, and hi-hat playback also use fixed acoustic kits discovered through `library.json`: `kick-center`, `high-tom-center`, `mid-tom-center`, `floor-tom-center`, `crash-cymbal-bow`, `crash-cymbal-choke`, `hi-hat-closed-edge`, `hi-hat-closed-tip`, `hi-hat-open-tip`, and `hi-hat-pedal-chick`. Their shared IDs and edge/tip alternation live in `projects/shared/drum-sample-orchestration.js`; the wiki and standalone trainers must import that module rather than recreating the rule. There is no kit selector for these single available articulations. An ordinary `cr:` event always uses the sustained `crash-cymbal-bow` articulation (Superior Drummer MIDI note 49); the short MIDI-note-50 recordings are retained separately as `crash-cymbal-choke` and must not be substituted for an ordinary crash. Successive closed-hi-hat strokes alternate edge/shank then bow/tip continuously across loop boundaries, without changing the engraving. An open `hh: o` event uses the open-tip sample (MIDI note 46), and a later closed-hi-hat or pedal-hi-hat event chokes its browser-audio tail. Pedal `ph:` events use the pedal-chick sample in browser audio and MIDI note 44 with a MIDI output. The Triplet Vocabulary Trainer also uses this kit for its metronome count-in and ongoing pedal pulse, including Metronome-only playback; keep its synthesized noise only as a load-failure fallback. MIDI mirrors the core kit orchestration with note 22 for closed edge, note 42 for closed tip, note 44 for pedal chick, note 46 for open tip, note 36 for kick center, note 48 for high-tom center, note 47 for mid-tom center, and note 43 for floor-tom center. The Triplet Vocabulary Trainer's Kick 1, Kick 2, and Kick 1 + 2 modes use the same fixed kick and closed-hi-hat kits and alternation; wiki drum blocks use the fixed bow-crash and tom kits for every visible or playback-only `cr:`, `ht:`, `mt:`, and `ft:` hit.

`projects/rhythm-explorer/drum-sample-kit.js` is a reusable, DOM-free sample library shared from the Rhythm Explorer directory. `DrumSampleLibrary` validates the `drum-sample-library/1` discovery manifest, lists matching kits for UI controls, and resolves a stable `kit_id` to its leaf manifest; `DrumSampleKit` validates that `drum-sample-kit/1` manifest, fetches only the variants mapped to the exact velocities required by the current pattern, and decodes and caches each WAV independently. Fetch discovery and leaf JSON with `cache: 'no-store'`, because regenerated timing metadata may retain the same URL; continue caching the much larger WAV files independently. Separate kit instances keep the cache isolated per instrument/articulation, while sample-level caching lets later velocity requests reuse overlapping variants and fetch only newly required WAVs. Normal playback must call `prepare(context, velocities)` and must not download unrelated velocities speculatively. The explicit `prepareAll(context)` API is reserved for a future user-requested full-kit pre-cache workflow where real-time input cannot wait for on-demand loading. Playback selects prepared variants with the manifest's weights while avoiding immediate repeats and applies each variant's `gain_linear`. WAV files retain variable pre-attack audio, so playback must also honor each sample's `playback_offset_seconds` by calling `source.start(beatTime, playbackOffset)`; this places the detected attack onset on the musical event instead of aligning file frame zero. Channel handling follows leaf-manifest metadata: true mono buffers are centered by Web Audio before the existing subtle sticking pan, while genuine stereo buffers remain stereo. If a file declared mono unexpectedly decodes with multiple channels—for example, a stale cached capture with a silent interface channel—the loader reduces it to the highest-energy channel rather than treating the silent channel as half of a stereo image. A kit instance and its decoded buffers are shared by every drum block for the lifetime of the page. The Play button should display Loading only when a required manifest or decoded velocity layer is actually missing, not merely because playback preparation crosses an asynchronous boundary. Every drum block exposes the same synchronized snare selector. Its selection is global across wiki drum blocks, persists under `personal-wiki-drum-snare-kit`, and restarts active playback when changed. Ludwig Black Beauty remains the fallback default if no valid preference exists. The wiki maps its existing strength convention through the current ghost/normal/accent profile, whose defaults are MIDI velocities `16`, `64`, and `111`, and preserves right/left stereo panning after sample selection. If the library, manifest, or a sample cannot load, snare playback falls back to the synthesized sound. Selecting an actual MIDI output bypasses browser sample playback exactly as it bypasses the synthesized kit; selecting `None` retains browser audio.

Acoustic runtime kits deliberately map one requested velocity to several nearby physical strikes rather than only the closest recording. The acoustic exporter currently supplies seven weighted variants from an inferred ±8-velocity neighborhood, permits gain matching in both directions, limits boost to 3 dB, retains at least 0.5 dB peak headroom, and applies a 1 dB output safety trim. Preserve the `source_velocity` field on variants so this neighborhood remains auditable. The wider mapping and `avoid_immediate_repeat` behavior are what keep repeated equal-velocity rudimental strokes from sounding like the identical WAV every time.

Superior Drummer-derived kits preserve every genuinely observed round robin at its original MIDI velocity. A post-export diversification pass supplements only mappings with fewer than seven choices, drawing from nearby velocity layers under the same ±8 window, 3 dB boost limit, 0.5 dB headroom floor, and 1 dB output trim. Its weights retain observed-frequency influence while reducing extreme dominance and penalizing velocity distance. Keep `mapping_origin=observed|neighbor`, `source_velocity`, measured sample `attack_rms_db`/`peak_dbfs`, and `selection.neighbor_diversification` intact; these fields distinguish authentic same-layer round robins from gain-matched neighboring layers and make the safety constraints testable.

Each drum block has one three-handle velocity control for ghost, normal, and accented hits. The defaults are symmetric MIDI values `16`, `64`, and `111`: ghost is 16 above zero, accent is 16 below 127, and normal is the MIDI midpoint. Handles remain strictly ordered; moving one through a neighbor pushes that neighbor and can cascade into the third handle. The current values feed the same piecewise strength-to-velocity mapping used by sample preparation, live Web Audio scheduling, synthesized fallback sounds, grace/bounce dynamics, and MIDI output. MIDI responds directly to every `input` event. Sample playback coalesces rapid input into a serialized preparation queue: it continues using the last fully prepared profile, then atomically latches each newly prepared recent profile while the pointer is still down. Never fall back to synthesized snare hits merely because a newly requested layer is still loading, and never launch overlapping preparation waves for every pointer event.

Every drum block has a playback-only swing control. Its range is deliberately symmetric around triplet swing: 50% at the left is straight 1:1 timing, 66⅔% at the physical midpoint is a 2:1 pair, and 83⅓% at the right is the same additional percentage-point distance beyond triplet swing. The optional `swing N` source directive sets a block's initial slider value; it must remain between 50 and 83.333. The midpoint has a visible tick and a narrow pointer/touch-only magnetic snap zone; do not apply that snap indiscriminately to keyboard input or the arrow keys can become trapped at the midpoint. Swing delays every odd-numbered grid slot while leaving each two-slot pair's total duration unchanged. Web Audio, MIDI, and playback highlighting must all use the same swung timestamps. Moving the slider updates playback without stopping or restarting it: both MIDI and Web Audio use short rolling schedulers and latch the latest value at the next two-slot pair. The slider does not rewrite the fenced source or alter VexFlow engraving.

Each drum block exposes a persistent MIDI output selector whose first option is `None`; there is no separate MIDI-enable checkbox. Focusing the selector requests Web MIDI, and selecting an actual output sends percussion on channel 10 and automatically suppresses built-in Web Audio while preserving looping and notation highlighting. The scheduler maps the same parsed hit data—including accents, ghost notes, flams, drags, and tremolo/bounce strokes—to MIDI timing. Core kit notes follow Toontrack Standard where it differs materially from General MIDI: the wiki sends high tom on note 48 because Superior Drummer uses GM high-tom note 50 for a muted crash. Snare sticking uses a Superior Drummer-oriented articulation convention: `R` sends center-snare note 38, `L` sends off-center-snare note 125, and unsticked snare hits remain on note 38. Flam and drag grace notes use the opposite hand's snare articulation, matching built-in stereo playback. Toontrack mappings can vary by library, so a non-core kit may need those notes assigned in Superior Drummer's MIDI mapping. MIDI uses a short rolling lookahead rather than timestamping a whole loop. Stopping or navigating cancels that scheduler, clears the output queue, and sends immediate plus tail-end All Sound Off and All Notes Off messages. Replacing an active MIDI rudiment delays the new start only through that bounded tail, preventing the old and new patterns from overlapping. Web MIDI requires a compatible browser and a secure context such as GitHub Pages or localhost.

If a drum block includes a `stick:` row, playback uses subtle stereo placement: `R` pans slightly right, `L` pans slightly left, and `RL`, `LR`, `.`, or missing sticking stay centered. The spread should suggest the physical width between two hands over one drum, not instruments placed near opposite speakers. Flam and drag grace notes use the opposite hand from the main written stroke, so a right-hand flam sounds left-right and a left-hand drag sounds right-right-left. Keep this tied to the parsed sticking data instead of deriving it from rendered annotations, because rendering details can change.

The wiki stops Strudel, ABC, drum audio, and drum MIDI playback whenever the document becomes hidden or its window loses focus. Browsers throttle inactive timers aggressively, so attempting to keep the rolling schedulers alive produces slow or uneven playback and may queue a burst for the return to the tab. Returning to the page leaves playback stopped; the user starts it again explicitly. Async drum preparation must check both document visibility and the block's loading state before scheduling so a completed sample load cannot restart playback after the inactivity stop.

Full-staff drum notation renders begin/end repeat barlines by default, matching playback behavior: every drum sample loops until stopped. Simplified one-line rudimental engraving deliberately omits those repeat barlines: without a full staff, the paired repeat dots look like stray or incomplete symbols. Its playback still loops until stopped. Do not remove repeat signs from full-staff examples unless playback behavior is also changed or the source gains an explicit repeat directive.

Playback highlighting is bound through each main `StaveNote` object's `getSVGElement()` result. Do not reconstruct this mapping by querying every `.vf-stavenote`: grace notes used by flams and drags also have that class and will shift the timeline-to-element correspondence.

## Cube notation integration

`cube-notation.js` contains a dependency-free 3×3 facelet model and CMLL SVG renderer derived from the architecture of the sibling Brief Cubing project. `cube-cmll` source is ordinary Singmaster-style algorithm notation. The renderer reverses and inverts the move sequence, applies it to a solved cube, and displays the state from which the written algorithm solves the case.

Fence lines may include whitespace-separated `name=value` parameters. `renderMarkdown()` preserves the text after the language label, `parseFenceOptions()` validates its generic syntax, and `renderCubeBlocks()` validates renderer-specific keys. CMLL currently accepts `edges=show|hide`, `center=show|hide`, `auf=<move>`, and `rotation=<move>`. This split allows later fences such as `cube-eolr` to reuse the parameter mechanism while defining different view presets.

The CMLL default uses Brief Cubing's original 21-polygon last-layer SVG geometry and color palette. U-layer edges and the U center are masked, while the four corners and their adjacent side stickers remain colored. Supported moves include face turns, `M/E/S`, lowercase or `Rw`-style wide turns, and `x/y/z` rotations.

## Strudel integration

`index.html` loads the pinned `@strudel/web@1.0.3` browser bundle from unpkg before `app.js`. A `strudel` fence renders a single Play button and a collapsible copy of the raw source. When active, the button changes to Stop; if playback fails, the same button changes to an error/retry state.

The click handler on `#content` performs the following work:

1. Initializes Strudel once through `prepareStrudel()`.
2. Calls `hush()` so only one wiki sketch is active.
3. Decodes and evaluates the fenced source.
4. Requires the result to expose `.play()`.
5. Updates the button state or reports the thrown error through the retry button state.

`prepareStrudel()` must wait for both `initStrudel()` and the global Strudel DSL symbols used by fenced source. The CDN bundle can resolve initialization before globals such as `note` and `sine` are immediately evaluable; without the extra readiness check, the first Play after page load can fail and the retry can succeed.

Navigation also calls `hush()` so sound does not continue after leaving a page. Browser autoplay rules require playback to originate from a user gesture.

Strudel source is JavaScript and is evaluated globally. Therefore, Markdown files are trusted executable project content. This site must not fetch or render arbitrary user submissions. If untrusted authors are introduced, this architecture is insufficient; use a sandboxed iframe with a carefully designed message boundary.

The CDN dependency means first playback requires network access. Vendoring the pinned runtime is the likely future path for offline behavior. Strudel uses the AGPL-3.0 license; review its obligations before bundling, modifying, or distributing a derived deployment.

## Rhythm Explorer language architecture

The standalone Rhythm Explorer under `projects/rhythm-explorer/` has its own source/grid round-trip language. `rhythm-language.js` is a DOM-free ES module that owns parsing and shortest-period serialization; keep language semantics there rather than embedding them in the explorer's already-large `app.js`. The Edit view regenerates compact source from the selected section and applies valid edits back through the same pattern model used by the grid, notation, Web Audio, and MIDI. Invalid source must leave the last valid pattern untouched. `rhythm-language.test.mjs` provides dependency-free Node fixtures for round trips, pattern algebra, articulations, and errors; run it whenever the language changes. `RHYTHM-LANGUAGE.md` distinguishes the implemented subset from future design.

## Piano reading trainer

`projects/piano/` is a standalone static sight-reading trainer. It uses the pinned VexFlow browser bundle for notation and Web MIDI for note input. Bluetooth MIDI is paired at the operating-system level; once the device appears as a browser MIDI input, the trainer treats it exactly like a wired controller. The on-screen keyboard calls the same note-attempt path and also plays a short synthesized piano-like tone through Web Audio, whether or not a drill is running.

The minimum handheld layout target is an iPhone 14 in landscape orientation (approximately 844×390 CSS pixels). Preserve `viewport-fit=cover`, safe-area padding for the landscape notch, 44-pixel interactive targets, and 16-pixel select/number text that prevents Safari input zoom. At this width the transport becomes a compact five-column grid, the 25-key on-screen keyboard narrows to fit inside the safe area, and longer scores retain contained horizontal momentum scrolling with automatic cursor following rather than widening the page.

Each drill is normalized to timed events containing a set of MIDI pitches and a duration in quarter-note beats. Beginner content is grouped into progressive levels: two or three natural notes, a five-note C position, then full-octave treble and bass reading. Do not introduce sharps or flats into these natural-note levels; future accidental content should live in an explicitly separate group. A public-domain song group currently includes Mary Had a Little Lamb, Three Blind Mice, Twinkle Twinkle Little Star, and Ode to Joy. Preserve their quarter- and half-note timing when editing the event lists. Introductory chord drills use two- and three-pitch events engraved as VexFlow chords. Physical MIDI note-ons are collected over a short chord-entry window; the on-screen keyboard's Chord hold mode lets a user select pitches and explicitly submit them together. The physical on-screen keyboard still shows black keys because it represents the real keyboard, even when the selected drill never requests them.

The cursor follows the performance clock rather than note-entry timing. MIDI tracks both note-on and note-off state. A correct MIDI note or chord pressed slightly before the ordinary timing window—up to half a beat early, capped at 500 ms—becomes a pending held entry instead of immediately pausing the drill. If it remains depressed when the timing window opens, it is accepted then; releasing it first cancels the pending entry. The pending entry belongs only to the current score event, so holding a pitch cannot automatically satisfy a following repeated pitch. Notes pressed farther ahead, wrong pitch sets, and missed deadlines pause the exercise at the current event and highlight every expected on-screen key as a recovery hint. While paused, both MIDI and the on-screen keyboard remain active: one correct entry clears those hints, accepts the event, and restarts the clock toward the following event, while another wrong entry leaves the drill paused. Keep the pure timing, held-entry, and pitch-set helpers in `trainer-core.js` and run `node projects/piano/trainer-core.test.mjs` when changing those semantics. Microphone pitch detection is not implemented; if added later, keep its latency calibration and confidence filtering separate from the MIDI path before feeding accepted pitches into the shared attempt classifier.

## Piano flashcards

`projects/piano-flashcards/` is a separate endless note-identification trainer. Letter, staff, and ear are independent prompt channels rather than mutually exclusive modes; any combination may be active, but the UI must prevent disabling the final channel. The channel selection persists separately under `piano-flashcard-prompt-modes`. When ear is combined with a visual channel, play the question tone and show the letter and/or notation instead of also displaying the otherwise redundant ear graphic. One shared note pool controls all prompt combinations and persists under `piano-flashcard-settings`; switching prompts must never replace it. The Notes disclosure contains an 88-key A0–C8 miniature keyboard, and every white and black key can be selected independently. A pointer drag paints or erases only the key color on which the gesture began, so swiping across the upper black-key area does not inadvertently alter white keys. Presets remain quick ways to select natural-note staff and octave ranges from C1 through C7, while the full-piano preset selects all 88 chromatic notes. The picker distinguishes the remembered practice range from its active drill subset: inactive range notes remain gray and active notes are orange. `Random 4` chooses four well-spaced notes from that range, `−1` and `+1` remove or add random active notes, and `All` restores the whole range. The active set may never be empty: erasing stops at one note, persisted empty data repairs itself on load, and `Reset` restores the seven middle-C natural notes instead of clearing everything. Controls that cannot change the current state remain disabled. This supports gradually learning a large arbitrary selection without turning the selected span itself into a clue. Bass-only selections engrave a bass staff, treble-only selections engrave a treble staff, and selections spanning middle C engrave the complete grand staff. The default is the seven natural notes from middle C through B. Letter prompts include the octave number when the selection extends beyond that default octave. The answering keyboard also covers the complete 88-key A0–C8 range and labels only octave C keys.

Both an on-screen key and a Web MIDI note-on answer the active card. MIDI setup exposes separate input and output selectors. When an output is selected, ear questions are sent as channel-1 MIDI notes to that device; otherwise a short browser-synthesized piano-like tone is used. On-screen keys use press-and-release semantics for both output paths: note-on begins on pointer/keyboard down, sustains for as long as the key is held, and note-off (or a synthesized release) occurs on pointer/keyboard up. A short tap uses the same approximately 850 ms decaying envelope as an ear-question note; do not hold it at the sustain level for 850 ms and fade afterward. A longer press sustains until release, then fades over at least 160 ms rather than stopping abruptly. MIDI note-off relies on the connected instrument's own release envelope. Window blur, document hiding, rerendering the keyboard, and changing MIDI ports bypass the minimum tail and release every held note immediately so nothing can stick. Bluetooth pairing remains an operating-system responsibility. Correct answers hold their green prompt/key feedback for 650 ms before advancing; keep this pause long enough to read and to separate an ear-training answer from the following question tone. Wrong answers remain on the same card, turn the central prompt red, and highlight the expected key without playing an error sound. On a first visit the horizontally scrollable keyboard starts with middle C centered. Changing the remembered Notes range clears any manual positioning and recenters on that range's midpoint; changing only its active subset does not. Manual horizontal scrolling is persisted under `piano-flashcard-keyboard-scroll` and restored across reloads until a new range is chosen. Subsequent question following may minimally scroll farther when necessary to keep a target visible, but those automatic movements must not overwrite the user's stored manual position. Session statistics are intentionally ephemeral. Keep random selection and accuracy helpers in `flashcard-core.js`, avoid immediate note repetition, and run `node projects/piano-flashcards/flashcard-core.test.mjs` whenever its question-pool behavior changes.

MIDI-capable pages use independent input and output selectors, as applicable, with `None` as the first option and no separate enable checkbox or button. Opening a dedicated MIDI disclosure—or focusing an always-visible selector—requests Web MIDI. Persist explicitly selected port IDs per tool and restore them only when those ports are available; never auto-select the first discovered port. Input-only selection must leave browser audio active, while selecting an actual output suppresses browser audio only on tools where MIDI replaces playback. Choosing `None` detaches that direction without disabling the other direction.

VexFlow key strings use `b/4` for B natural as well as spellings such as `bb/4` for B-flat. Never detect flats with a broad `key.includes('b')` check; use `vexAccidentalForKey()` so natural B does not receive an erroneous flat glyph.

The flashcard app shares the existing theme storage key and VexFlow version but has its own UI and state machine. Its minimum handheld target is also an iPhone 14 in landscape orientation: preserve safe-area padding, the full keyboard at the bottom, compact controls, and a prompt region that can fit the complete grand staff without page scrolling. The landscape keyboard is intentionally shallow to reserve vertical space for both staves; test the reduced browser-content viewport as well as the device's nominal resolution.

## Triplet Vocabulary Trainer

Accuracy and the visible hit/miss totals extend only through the player's most recent actual tap or accepted MIDI input. Expected strokes that expire after that input remain provisional: if the player resumes before recovery, commit all provisional misses immediately before scoring the new attempt; if silence reaches recovery, discard them so merely stopping does not lower the completed run's score.

`projects/triplet-vocabulary-trainer/` is a standalone scored practice tool with six modes, ordered in the UI as Triplets, Basic Vocabulary, Extended Vocabulary, Kick 1, Kick 2, and Kick 1 + 2. Basic Vocabulary remains the default for a new browser profile and uses the nine core two-triplet melodies documented in `pages/music/triplet-vocabulary.md`; keep that page as the canonical list: `ABB ABB`, `ABA ABB`, `AAB ABB`, `ABB ABA`, `ABA ABA`, `AAB ABA`, `ABA BAB`, `ABB AAB`, and `AAB AAB`. Extended Vocabulary has three continuous 4/4 cards, each containing four triplets. Two selectors construct every card: its first two triplets choose among `ABB ABA`, `ABA ABA`, and `AAB ABA`, while its last two choose among `RAB ABB`, `RAB ABA`, `RAB AAB`, `RBA ABB`, `RBA BBA`, and `RBA ABA`, where the leading `R` is a true eighth-note rest and every `B` remains an audible hidden ghost. Compact UI labels print that rest as `–`. Extended pattern numbers are local to that mode and run 1–9 in the order just listed. Its filter must retain at least one enabled choice in both the 1–3 and 4–9 groups. Manual scrambling replaces all three cards; automatic scrambling replaces each completed card with a fresh valid pair. Triplets mode exposes all eight binary triplet cells from `000` through `111` as selectable miniature engravings, then independently draws twelve cells from the enabled set. Repeats are valid random results. Its three cards are complete 4/4 bars with four triplet cells apiece.

The three Kick modes reuse the nine Vocabulary filters but orchestrate every visible `A` as kick and every hidden `B` as a snare ghost under closed hi-hat quarter notes. Kick 1 places one selected two-triplet melody on beats 1–2, an accented snare on beat 3, and hi-hat alone on beat 4. Kick 2 fixes kick on beat 1 and hi-hat alone on beat 2, then treats the accented snare on beat 3 as the first stroke of one selected two-triplet melody and puts that melody's remaining five positions on kick. Kick 1 + 2 composes those variable halves: its first selector supplies the complete Kick 1 melody on beats 1–2, and its second selector supplies the Kick 2 melody beginning with the accented snare on beat 3. Each selection is independent, including during manual and automatic scrambling. All three use complete four-beat cards and the same full percussion-staff renderer. Hi-hat stays in the stems-up groove voice; kick and Kick 2's pattern-defining snare stay in the stems-down vocabulary voice. In every mode, the optional emphasized pattern receives exactly half of its eligible random range; the remaining half is distributed among the other enabled choices. Filter buttons use compact numbers while selectors retain full pattern labels. Vocabulary, Extended, and Triplets match the wiki's reduced engraving: only `A`/`1` strokes appear on the single line, while `B`/`0` remains an audible ghost stroke. Their score cards omit redundant clefs and time signatures; Kick cards show the full staff, with the percussion clef and 4/4 signature visible only on the first card while all three reserve identical notation width. Only the active card receives a state highlight.

The trainer must remain full viewport width on an iPhone, including portrait use with reduced vertical room for browser chrome. Keep every form control at a computed font size of at least 16 pixels at mobile widths so iOS does not auto-zoom after a mode selection. The page shell, main grid, phrase, and cards need explicit full-width/min-width-zero constraints; only the pattern-filter strip should scroll horizontally. The reduced single-line score SVG is deliberately 90 pixels tall: the stems-up engraving occupies its upper portion while the remaining lower room accommodates optional count annotations. Kick mode uses 148 pixels for its two-voice percussion staff and lower triplet brackets, expanding to 168 pixels only when Count needs a separate baseline beneath those brackets. Keep the three-card gap and outer section spacing compact. Render the notation on the animation frame after switching modes so widths are measured after the layout has settled. The ordinary page uses native touch scrolling without any custom locking or momentum. Non-control touches still count as practice input when they end without crossing the 18-CSS-pixel tap-versus-drag threshold, using their original touch-down time. Starting playback from the compact lower transport expands the score panel to roughly two-and-a-half times its resting height, reveals a dedicated `touch-action: none` tap surface beneath the statistics, and scrolls it into view. That dedicated surface is the only area where dragging must never scroll. Stopping collapses it. Do not apply practice gestures to buttons, inputs, selects, links, or labels.

The trainer's three velocity handles persist together under `triplet-vocabulary-velocities`. Restore only a complete, strictly ordered set of three integer MIDI velocities from 1–127; otherwise use the defaults `16`, `64`, and `111`. Persist continuously as a handle moves, while retaining the existing behavior of preparing and latching new sample layers only after the completed change event.

Scored playback has an automatic recovery state, but it remains dormant until the session receives its first eligible screen tap or MIDI hit. After that, four consecutive sounded scoring targets (`A` strokes, plus Kick mode's `S` landing) that expire unanswered start a rolling recovery transition without resetting the audio clock. Silent triplet positions and explicit rests are never recovery misses, so a sparse phrase may take longer to enter recovery than a dense one. The card currently under the cursor remains unchanged; the other two cards temporarily render and play only a quarter-note snare pulse (`A R R` per beat), and the preserved card becomes a recovery card only after playback crosses its boundary. Engraving in every trainer mode must derive from `selectedPattern()`, the same recovery-aware effective pattern used by scheduling; do not let Triplets mode read `tripletCards` directly or its display will remain stale while audio enters recovery. Entering recovery freezes the visible score so the player can still see the interrupted run's result; recovery guide strokes and attempts do not alter it. Re-entry requires two consecutive correctly timed recovery hits for Vocabulary's two-beat cards and four for the four-beat Extended, Triplets, and Kick cards. During recovery, three consecutive quarter-note attempts with tightly clustered raw timing offsets implicitly recalibrate latency: persist their median offset, credit those attempts toward the recovery streak, and continue from the newly aligned grid. Retain recovery targets long enough to observe Bluetooth-scale output latency, but do not learn from irregular or nonconsecutive attempts. Confirmation resets the visible score, leaves the current card as recovery material through its boundary, and immediately prepares normal material in the previous and next cards so the following card resumes the exercise without an additional full recovery bar. Normal scoring begins from zero after the current card crosses its boundary. A missed or extra recovery hit resets only the hidden recovery streak. Defer transition engraving until after the scheduler finishes its lookahead pass so VexFlow cannot stall scheduling and cause overdue hits to fire as a burst. Stopping playback clears recovery immediately and restores the selected material.

Play begins a fresh scored session. The optional Metronome control defaults off; when enabled, it adds a four-quarter count-in plus an invisible pedal-hi-hat quarter-note pulse whose 4/4 downbeat uses the stronger velocity. Kick mode already supplies its own visible closed-hi-hat pulse, so do not layer the ongoing metronome sound over those cards. Visible `A`/`1` strokes and Kick mode's beat-3 snare are scoring targets. Pointer/touch presses anywhere in the main non-control area—including the notation cards and score strip—Space key presses outside ordinary controls, and accepted MIDI note-ons from the selected input must all enter the same `registerPracticeHit()` path. The persistent Ignore feet and Ignore ghosts filters default on. Ignore feet rejects General MIDI acoustic/bass kick notes 35/36 and pedal hi-hat note 44, but it is temporarily disabled and unchecked in Kick mode so the exercise can receive kick input. Kick mode silently filters incoming closed, pedal, and open hi-hat notes 42/44/46 because its visible hat is timekeeping rather than a separate scoring target. Ignore ghosts rejects velocities below the midpoint between the current Ghost and Normal slider handles, without restricting accepted strokes to a particular non-foot instrument. A tiny activity dot beside MIDI In flashes only for note-ons that pass both filters, even when playback is stopped, so routing can be checked without affecting the score. Buttons, inputs, selects, links, and their labels must never count as performance taps. The score strip includes a compact icon-only secondary transport for mobile use; it and the labeled top transport must call the same start/stop path and always display the same state. MIDI output remains independently selectable for Superior Drummer. A tempo-scaled timing window assigns a tap to the nearest still-unclaimed target; it is modestly wider than the original window and allocates two-thirds of its span after the beat to accommodate delayed monitoring such as Apple TV audio. Unmatched taps and targets that pass beyond the late edge count as misses. The score strip updates numbers only: Accuracy, current Streak since the last miss, session Best streak, total Hits, and total Misses. Do not flash, recolor, animate, or print per-hit instructions because those changes distract from sight-reading. Starting playback after a stop resets every statistic. Keep pure filtering, scoring, and triplet-generation rules in `trainer-core.js` and run `node --test projects/triplet-vocabulary-trainer/trainer-core.test.mjs` after changing them.

Do not copy reduced-triplet engraving, single-line geometry, or SVG stem-mapping logic into this project. `projects/rhythm-explorer/drum-notation-core.js` owns the single-instrument eligibility rule, one-line stave/note positions, reduced rhythmic spellings, and detached VexFlow stem discovery. `projects/rhythm-explorer/reduced-triplet-renderer.js` owns the fixed three-column layout, beam construction, and tuplet bracket placement used by both the wiki's eight-combination engraving example and this trainer. Those two consumers must stay on this shared renderer so spacing, single-line layout, and dark-mode fixes propagate together. The trainer also loads the wiki's root `styles.css` and uses its `drum-*` control and notation classes; its local stylesheet should contain only standalone page layout. Run `node --test projects/rhythm-explorer/drum-notation-core.test.mjs projects/rhythm-explorer/reduced-triplet-renderer.test.mjs` when changing the shared rules or renderer.

The compact `Auto` control is a three-slot rolling shuffle and defaults on for a first-time visitor. On each card boundary, the slot just completed becomes the far-future slot and may be shuffled; the active slot and the immediately following slot must never change underneath the player. Each shuffle samples uniformly from the current mode's enabled set, including the value already in that slot—natural random repetitions are allowed. A manual Shuffle request made during playback waits for the end of the complete three-card loop. The always-visible filter row defines the available vocabulary for every selector and shuffle path, persists locally, and must never allow an empty set. Vocabulary cards count `1 & a 2 & a`; Kick cards add `3 & a`; complete Triplets-mode bars count `1 & a 2 & a 3 & a 4 & a`. Hidden B/0 events do not print count labels. The persistent Count checkbox controls those annotations and defaults off. The persistent Follow checkbox controls only the moving note/rest cursor and must use the same shared stem discovery and root `.drum-current-note` styling as wiki drum blocks, including dark-mode behavior; disabling it clears any current cursor immediately. Built-in playback populates its Sound selector from the shared drum-sample manifest and shares the wiki's `personal-wiki-drum-snare-kit` preference; Ludwig Black Beauty is only the fallback default. MIDI output uses percussion channel 10. Existing modes use center snare note 38 and pedal hi-hat note 44; Kick mode adds bass drum note 36 and closed hi-hat note 42.

The persistent Order menu switches that rolling replacement between `Random` and `Systematic`. Systematic order is unavailable and visibly disabled in Triplets mode. Basic Vocabulary, Kick 1, and Kick 2 enumerate their enabled melodies by number; Extended Vocabulary enumerates the Cartesian product of enabled patterns 1–3 with enabled patterns 4–9; Kick 1 + 2 enumerates the Cartesian product of its two independently selected enabled melodies, with the second selector changing fastest. After the last combination, the sequence wraps to the first. Switching modes, changing the enabled filter, changing Order, or pressing Restart resets the systematic cursor and fills the three cards from the beginning. Emphasis is disabled in Systematic order because weighting and exhaustive enumeration conflict. Auto advances the completed card to the next combination without changing the active or look-ahead card; with Auto off, the visible cards remain fixed. Keep combination generation and wrap behavior in `trainer-core.js`.

The persistent Repeat menu defaults to 1 and allows 1–16 performances of every card before the rolling cursor advances, recovery transitions, queued scrambling, or automatic scrambling treats that card as complete. Later passes highlight the same engraved notes again rather than duplicating the notation. Every card shows a compact end-repeat barline whenever the count is greater than 1, including both the shared reduced-triplet renderer and the full-staff Kick renderer. Counts of three or more initially use the conventional static `×N` play-count label above the repeat barline. At each playback jump, the repeat barline flashes and the count changes to the remaining number of playthroughs (`×2`, then `×1`, for an initial `×3`); that countdown stays highlighted while the notes continue highlighting. On advancing to the next card, the completed card's label returns to its unhighlighted original total. A count of 2 keeps the conventional unlabeled repeat barline at rest, but reveals the highlighted `×1` countdown during its second pass. Single-card audition playback follows the same repeat-count rule.

When Repeat is greater than 1, generated cards must not duplicate either adjacent card whenever the enabled pattern pool contains a valid alternative. Apply this to initial/manual scrambling, automatic card replacement, and recovery replacement in every mode. Pattern identity means the complete displayed card: four masks in Triplets, the complete pair in Extended and Kick 1 + 2, and the melody number in the single-pattern modes. Preserve the selected emphasis behavior for the first draw, then fall back to any permitted candidate if that draw duplicates a neighbor. If the enabled pool cannot satisfy both sides of the three-card loop, an adjacent duplicate remains valid rather than inventing or enabling an unselected pattern.

## Euclidean Rhythm Explorer architecture

`projects/euclidean-rhythm-explorer/` is a smaller standalone instrument for combining Euclidean patterns. `euclidean-core.js` is the DOM-free model: it generates rotated `E(k,n)` patterns, evaluates left-to-right Boolean clauses, calculates least-common-multiple periods, and renders finite track sequences. Keep these semantics separate from `app.js`, which owns the nested track editor, cumulative previews, persistence, shared playhead, and Web Audio scheduler.

The page starts with no tracks. Add Track creates an unassigned track with a neutral `E(3,8)` pattern; the instrument selector belongs permanently to the track header and may be changed without rewriting its rhythm. Unassigned tracks retain their editing and preview state but are skipped by audio and MIDI playback. Each track has a Level control that drives both built-in playback strength and outgoing MIDI velocity. It remains in the header at wide desktop sizes; below the compact-layout breakpoint it moves onto its own row and is hidden while the track is collapsed. Each track owns its own Euclidean clauses rather than referring to shared named generators. A track starts with one pattern and may apply union, difference, intersection, or XOR operations in visible left-to-right order. The initial expanded clause shows only its editable Pattern because its result would be identical. Each later expanded clause reads top-to-bottom as operation, editable Pattern, then cumulative Result; its collapsed header retains only that cumulative result, and the collapsed track retains the final result. Cumulative operation previews compare against the preceding stage: retained hits use the normal hit color, added hits are solid accent cells, and removed hits remain visible as hollow accent cells. The final track preview is not a comparison: it shows only surviving hits in the normal hit color and never carries added or removed styling from the last operation. Different cycle lengths repeat on the common slot grid; the adjustable bar length is the audible/displayed loop boundary and may be shorter than a track's natural least-common-multiple period.

All tracks share the transport's uniform master slot grid. The global Swing Unit independently chooses eighth- or sixteenth-note offbeats, so it is not coupled to either the meter or the grid resolution. Swing leaves numbered beat anchors fixed and delays only hits that land on alternating offbeats of that unit; 50% is straight, 66⅔% is triplet swing, and 83⅓% is the maximum, placing triplet swing at the physical midpoint. For example, eighth-note swing on a four-slot-per-quarter grid delays slots 2, 6, 10, and 14 rather than swinging adjacent sixteenth-note slots. Each track exposes a Swing override checkbox: unchecked stores `null`, follows the global value, and disables the track slider; checked stores and enables a numeric per-track value. Track Timing adds a constant microtiming displacement from −80 ms (ahead) through 0 ms (on beat) to +80 ms (behind). Swing ranges show a midpoint mark at 66⅔%, while Timing shows one at 0 ms. Pointer and touch drags have a narrow magnetic snap zone around those marks; keyboard input remains unsnapped for precise adjustment. Web Audio, outgoing MIDI notes, and that track's preview playhead use the same combined offset. MIDI clock remains an unswung 24-PPQN tempo reference: swing and microtiming affect notes, not transport clock pulses. Future-scheduled Web Audio nodes are tracked and stopped with the transport so large swing delays cannot leak hits after Stop.

`instrument-catalog.js` owns the explorer's instrument and MIDI-note definitions. Most entries use General MIDI percussion notes so a default Superior Drummer mapping can receive them; explicitly Toontrack-oriented extensions must be labeled as such because library mappings vary. The current brush additions follow the user's Superior Drummer mapping: backward swirl on note 66 and forward swirl on note 67. Those numbers overlap General MIDI percussion assignments, so they are intentionally labeled Toontrack rather than presented as portable mappings. Hi-hat entries may share a note while differing through pedal CC4 openness. Selecting a MIDI output suppresses built-in synthesis, but track mute, velocity, Boolean timing, highlighting, and the short rolling scheduler remain shared. Stop clears future MIDI events, sends Stop when clock is active, and sends All Sound Off plus All Notes Off. Run both `euclidean-core.test.mjs` and `instrument-catalog.test.mjs` whenever generation, algebra, instruments, or MIDI mappings change.

## Presentation architecture

`styles.css` owns the complete visual system. Important characteristics:

- CSS custom properties define the paper, ink, accent, code, and notation panel colors.
- Theme selection uses `data-theme="dark|light"` on `<html>`, defaults to dark, and persists the user's choice in `localStorage` under `personal-wiki-theme`.
- Desktop layout is a three-column grid with the article in the center and a sticky sidebar.
- Below 720 px, the layout becomes single-column and navigation is toggled by the Menu button.
- Article typography and extension components are scoped under `.content` or language-specific classes.
- The persistent shell is not recreated during navigation.

Maintain keyboard access, visible focus behavior, semantic controls, and status announcements. Dynamic content is inserted into a focusable `main` with `aria-live="polite"`; after navigation, focus moves there without forcing an additional scroll.

## Content authoring conventions

- Place top-level pages in `pages/<slug>.md` and section pages in `pages/<section>/<slug>.md`; section landing pages use `pages/<section>/index.md`.
- Use lowercase kebab-case slugs only.
- Link between wiki pages with `[label](#/slug)`.
- Add important pages to the static sidebar in `index.html`.
- Put a standalone static experiment in `projects/<slug>/`, link it with `[label](projects/<slug>/)`, and do not assume that it shares the wiki shell.
- Keep each page understandable as raw Markdown.
- Put sub-language source in a labeled fence; do not hide canonical content in generated HTML.
- Treat every Strudel fence as executable code during review.

The sidebar is currently curated manually. Do not imply that all files under `pages/` are automatically discovered.

## Local development and deployment

Do not open `index.html` directly with `file://` for normal testing. Browser security commonly blocks `fetch()` of the Markdown files and may restrict external scripts. Serve the repository over HTTP:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000/#/home`.

Production deployment consists of publishing the repository root through GitHub Pages. Relative references such as `styles.css`, `app.js`, and `pages/home.md` are intentional; root-relative references such as `/styles.css` would break when hosted at `https://example.github.io/project-name/`.

## Verification expectations

There is no automated test suite yet. For every behavioral change:

1. Run `node --check app.js`.
2. Serve the repository over HTTP rather than using `file://`.
3. Load `#/home` and confirm Markdown rendering.
4. Navigate home → music → cubing → home and verify the URL, active sidebar item, title, scroll reset, and content replacement.
5. Visit a missing slug and verify the not-found state.
6. At a narrow viewport, verify the Menu control and article layout.
7. For Strudel changes, verify the Play/Stop toggle, playback replacement, navigation cleanup, and retry state when the runtime or pattern fails.
8. For ABC changes, verify an `abc` fence renders staff notation and the Source section still shows readable text if the library fails.
9. For math changes, verify a `math` fence renders in both themes and its escaped Source section opens automatically when KaTeX is unavailable or the expression is invalid.
10. For drum sample changes, run `node projects/rhythm-explorer/drum-sample-kit.test.mjs`, verify only required velocity layers load, and confirm Play/Stop plus MIDI bypass still work.
11. Check the browser console for unexpected errors.

If parser behavior grows, add isolated automated fixtures before expanding syntax further. Important fixtures should cover HTML escaping, rejected link protocols, unclosed fences, list transitions, and extension dispatch.

## Engineering guidance

- Preserve the static-hosting constraint and plain-text source model.
- Keep content, presentation, parsing, routing, and extension behavior conceptually separate even while the codebase is small.
- Do not duplicate route state outside the URL hash.
- Do not add page-specific conditionals to the parser when a fence renderer is the appropriate abstraction.
- Do not attach event listeners directly to rendered child nodes unless they are reattached after every navigation; delegated events are preferred.
- Stop active media when replacing a page.
- Pin external runtime versions. Avoid `@latest` in production HTML.
- Document new executable-content and licensing implications.
- Keep `README.md` concise for authors and operators; keep detailed architectural rationale here.

## Known limitations and likely next steps

Ride playback is sample-backed: wiki `rd:` rows and the Triplet Vocabulary Trainer's Ride Comping mode use the fixed `ride-tip` kit (MIDI note 51) from `FIXED_DRUM_SAMPLE_KIT_IDS`. The trainer's synthesized ride remains only as a load-failure fallback. Ride Comping deliberately mixes the melody above its timekeeper: ride velocity is three quarters of the way from normal to accent, its pedal chick stays at normal velocity, and its feathered quarter-note kick uses three eighths of the ghost velocity. Fat Beats similarly keeps its kick melody at normal velocity but places the halftime snare halfway from normal to accent rather than at the full accent value. Apply these profiles to browser samples and MIDI output, and prepare the exact adjusted sample velocities rather than only the raw slider values.

Ride Comping's persisted, mode-only `Intro` menu defaults to `None` and also offers `Quarter notes` and `Spang-a-lang`. Quarter notes strike the ride on all four beats; spang-a-lang uses `100 101 100 101`, adding the last triplet partial after beats 2 and 4. Either intro prepends one measure to the two independently selected Basic Vocabulary melodies. Feathered kick continues on every quarter note and pedal chick continues on beats 2 and 4 in both measures, but both are playback-only: Ride Comping retains reduced single-line, ride-only engraving, and hidden vocabulary ghost notes also remain absent. With an intro enabled, notation uses two stacked reduced measures, and playback, highlighting, repetition, scoring, pausing, and card audition treat the resulting 24 slots as one card.

The Triplet Vocabulary Trainer's Fat Beats mode uses the Extended Vocabulary pattern on kick under a halftime groove. Its Fat Beats-only `Groove first` checkbox sits beside the mode selector, defaults on, and persists: when enabled, each card has one plain halftime measure with kick on beat 1 followed by the selected pattern measure; when disabled, the card contains only the pattern measure. Every measure keeps quarter-note hi-hat and an accented snare on beat 3. Non-melody kick subdivisions remain silent, and kick-voice rests remain unengraved while retaining their rhythmic spacing. Full-staff kick renderings reserve enough SVG height below the staff for bottom tuplets; keep the CSS card height synchronized with the renderer height so brackets and their `3` labels are never clipped. The mode shares the Extended Vocabulary filter and its 3-by-6 systematic combination order.

Current limitations are intentional or accepted, not accidental:

- The Markdown parser covers only the documented subset.
- Navigation and the sidebar are not generated from page metadata.
- There is no search, backlinks, page index, or front matter.
- ABC notation depends on a CDN unless the pinned renderer is vendored locally.
- Strudel depends on a CDN and executes trusted source with global `eval`.
- There are no automated parser or browser tests.
- There is no offline service worker or asset cache.

Likely future work includes extracting parser and renderer modules, adding test fixtures, introducing optional front matter for titles/navigation, vendoring interactive runtimes, and adding new fenced-language plugins. Any such change should strengthen the central premise: durable human-readable notes, progressively rendered into a useful static wiki.


Kick 1 + 2 has a persistent, mode-only `Break every 4 bars` checkbox (default off). It substitutes Kick 1 using that card's first melody on every fourth sounded bar, retaining the beat-3 backbeat and hidden snare ghosts while omitting subsequent kicks. Count actual bars across the three-card loop, including Repeat passes; restarting begins a fresh four-bar phrase. Playback, MIDI scoring targets, and engraving must use the same effective roles. Other modes are unaffected.


Kick Polyrhythm (`kickpoly`) follows Kick 1 + 2 in the mode menu. It repeats a fixed 3:2 rhythm: kick on triplet slots 0, 2, and 4 of every two beats, with a normal-velocity snare on every quarter-note beat replacing hi-hat timekeeping. Silent subdivisions have no ghost strokes. The kick grid supplies scoring targets; snare is the timekeeper. Reuse `renderKickCard` for full percussion notation and the shared scheduler/sample preparation for both browser and MIDI playback. Pattern selectors, filters, scrambling, and ordering are hidden because the pattern is fixed; recovery and repeats remain available.
