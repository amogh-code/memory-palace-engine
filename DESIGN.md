# How the Memory Palace Engine is made

**The idea.** The shape of the room is the shape of the idea.

| The section says | You walk into |
|---|---|
| steps in order | a stepwell, one landing for each step |
| a cycle | a round hall about a pool |
| a comparison | a hall of mirrors, one pigment for each side |
| kinds or parts | a four-part garden court |
| cause and effect | a court where each level spills into the next |
| dates | a long gallery, where distance is time |
| one definition | a domed kiosk |
| several facts | a pillared hall |

**The visit.** Push the doors open. Walk by day and every key term is a statue. Pull the sun down. Now the statues are under dust sheets, their names are gone from the plaques, and each one asks to be named. Get it right and the sheet flies off and its lamp is lit. At the end every lamp you lit floats on the lake.

## The parts

- `src/reader` cuts a chapter into sections, tags each word with an averaged perceptron, ranks key terms with a 17-feature logistic model, scores cue words to choose a room, and picks what each statue should be.
- `src/arch` lays rooms out along one route on an island (5,000 random foldings, the most compact wins), then builds walls, niches, domes, stairs, pools and the outside, all from code.
- `src/sculpt` holds 223 objects written as signed distance functions and turned into meshes with surface nets.
- `src/light` traces sun, sky, lamps and bounced light into light maps on the processor, in workers.
- `src/render` is a WebGL 2 renderer: high dynamic range, reflections in water and floors, light shafts, glow, and eyes that adjust to each room.
- `src/app` is the visit: walking (A* round pools and pillars), cloth, recall, sound, and opening PDF, EPUB, Word, web and text files.

There is no 3D library and no language model. PDF.js decodes PDF files. Nothing else is borrowed at run time.

## The pages

Each page is a room with its own pigment, and an arcade of arches at the top joins them: Home (indigo), Product (turquoise), About (night) and How it's made (bare lime plaster). The arch you are in has its lamp lit. Every picture on them was taken by `tools/pictures.mjs` playing the real palace. On How it's made, the reader, the folding and the statues are the palace's own code from `src/reader`, `src/arch` and `src/sculpt`, not copies.

## The look

Taken from the lake palaces, stepwells and mirror halls of Rajasthan and Gujarat. Each room has one pigment: indigo, rose, turmeric, turquoise, madder, emerald, aubergine, pearl or saffron. Lime white and indigo ink for words by day, indigo and lamp yellow by night, rani pink for the one thing to press. Type is Eczar and Anek Latin, both drawn in India.
