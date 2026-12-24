# Memory Palace Engine

**[Start here](https://amogh-code.github.io/memory-palace-engine/)**. [What it does](https://amogh-code.github.io/memory-palace-engine/product.html), [why it exists and what it cannot do](https://amogh-code.github.io/memory-palace-engine/about.html), [how it is made](https://amogh-code.github.io/memory-palace-engine/made.html)

![A palace on a lake, seen from the foot of its front steps](pictures/doors.jpg)

Drop in a textbook chapter and walk through it. Every key idea becomes a statue, and the shape of each room is the shape of the idea: steps become a stepwell, a cycle becomes a round hall, dates become a long gallery. Then pull the sun down and name each statue under its dust sheet. Every one you remember lights a lamp.

It runs in your browser. There is no language model, no server and no account. Your file never leaves your device.

![The same garden statue by night, its lamp lit](pictures/lamp.jpg)

## Try it

1. Drag or tap the doors.
2. Phone: swipe the card, tap a statue or tap the floor. Laptop: Enter for the next statue, W A S D or the wheel to walk, 1 to 4 to pick a name tag. Drag to look. Sound is off until you turn it on.
3. Pull the sun down when you are ready.
4. "Your chapter" takes a PDF, EPUB, Word file, web page or pasted text. **Bold** words always become statues.

## How well does it read?

Scored on the terms that seven OpenStax textbooks mark as key. The engine never trained on these books.

| Book | Share of the authors' terms found | Counting words (tf-idf) |
|---|---|---|
| Biology | 44% | 20% |
| Psychology | 43% | 25% |
| Sociology | 42% | 21% |
| Microbiology | 38% | 21% |
| World history | 35% | 30% |
| Astronomy | 33% | 19% |
| Chemistry | 32% | 17% |

Each score takes as many guesses as the section has marked terms. The part-of-speech tagger gets 94.2% of words right on the English Web Treebank test set and 93.4% on GUM, which it never saw.

From the body text alone, with headings hidden, the engine picked the room its heading calls for in 81 of 196 sections (41%). When it is unsure it builds a plain hall. In the app it reads the headings too.

It has not been tested on learners. The research behind memory palaces is linked inside the app, under the question mark.

## Build it

```sh
npm install
npm run dev      # http://localhost:5199
npm test
npm run build    # writes docs/
npm run bake     # retraces the light for the three demo chapters (needs npm run dev and Chrome)
node tools/pictures.mjs   # retakes the screenshots by playing the palace
node tools/pages.mjs      # walks every page at six sizes and plays every toy
```

`tools/train` holds the scripts that made the two small data files in `public/data`. Run them from the root of the repo with the datasets in `data-src/`. See [DESIGN.md](DESIGN.md) for how the parts fit.

## Data and licences

The code is MIT. The three demo chapters were written for this project.

- `public/data/tagger.bin` is trained on [UD English EWT](https://github.com/UniversalDependencies/UD_English-EWT) and shared under the same licence, CC BY-SA 4.0.
- `public/data/lexicon.bin` is made from [GloVe](https://nlp.stanford.edu/projects/glove/) (public domain), [WordNet 3.1](https://wordnet.princeton.edu/) and the [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict).
- Term weights were trained on three OpenStax books licensed CC BY 4.0: *Physics*, *Introduction to Business*, and *Life, Liberty, and the Pursuit of Happiness*. No text from them is included.
- [Eczar](https://github.com/rosettatype/eczar) and [Anek](https://github.com/EkType/Anek) are under the SIL Open Font License. [PDF.js](https://mozilla.github.io/pdf.js/) is Apache 2.0.
