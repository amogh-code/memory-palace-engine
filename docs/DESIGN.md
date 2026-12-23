# Design

A chapter goes in. A palace on a lake comes out, and you can walk through it.

## The one idea

**The shape of the room is the shape of the idea.** Most memory palace apps put
facts in boxes. Here the reader works out how a section is organised, and the
architect builds the room that matches, using rooms real Indian palaces have.

| The section is…            | The room is…            | What your feet learn                     |
|----------------------------|-------------------------|------------------------------------------|
| steps in order             | stepwell (baori)        | each step is one landing further down    |
| a cycle                    | rotunda round a pool    | the last stage stands next to the first  |
| a comparison               | mirror hall             | rivals face each other across the aisle  |
| kinds of a thing, or parts | four-fold garden court  | the parent is the fountain, kinds are beds |
| cause and effect           | cascade court           | water runs from cause to effect          |
| dates                      | long gallery            | distance along the wall is time          |
| one big definition         | domed kiosk (chhatri)   | one thing, alone, under a dome           |
| several facts              | pillared hall (diwan)   | one fact to a bay                        |

**Every fact you remember is a lamp.** You learn by day, in sunlight, with
everything labelled. You recall by night: the statues are under dust sheets and
each thing you remember lights its lamp. Lamps burn down on a forgetting curve,
so the palace itself shows what needs a visit.

## Rules

1. No LLM and no network calls. Everything runs in the browser tab.
2. Nothing is made up. Every plaque is a sentence from the chapter, and one tap
   shows it in place.
3. The engine explains itself: every room says why it has its shape, every
   sculpture says why it was chosen, and both can be changed.
4. Interaction beats strangeness. Images interact, because that is what the
   evidence supports.

## Pipeline

    chapter ─ ingest ─ reader ─ mnemonic ─ architect ─ sculptor ─ light ─ render
      PDF     text +   terms,   picture    floor plan  meshes     baked   WebGL2
      EPUB    headings facts,   for each   + rooms     from SDFs  by path
      DOCX             shapes   fact                              tracing

- **ingest**: PDF (pdf.js decodes glyphs, own layout analysis), EPUB, DOCX, HTML,
  Markdown, plain text.
- **reader**: own tokenizer, averaged-perceptron tagger and dependency parser
  trained on Universal Dependencies, a key-term ranker trained on open
  textbooks' own glossaries, rhetorical cues, shape classifier.
- **mnemonic**: a word-to-sculpture lexicon built from WordNet and GloVe, a
  sound-alike engine over CMUdict phonemes, molecules, and a small grammar that
  turns subject-verb-object into a composed sculpture.
- **architect**: seeded search for a floor plan that keeps the route in order,
  then parametric rooms.
- **sculptor**: signed distance functions, surface nets, dust-sheet cloth.
- **light**: BVH + progressive lightmaps in web workers, SH probes, sun shadow map.
- **render**: own WebGL2 renderer. HDR, bloom, planar and box-projected
  reflections, light shafts, water, sky.
- **recall**: FSRS-6 scheduling, typed answers with fuzzy grading, "where is it",
  "what comes next".

## Look

Lime-washed pigment rooms, white cusped arches, carved screens throwing
patterned sun, dark polished floors. One pigment per room, so "the indigo
stepwell" is a place you can name.

Interface: solid panels at the edges, never over the subject. By day lime white
with indigo ink; by night indigo with lamp yellow. Rani pink for the one main
action. Eczar for names and inscriptions, Anek Latin for everything else.
