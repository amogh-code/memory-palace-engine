import"./modulepreload-polyfill-BonPLR5H.js";import{a as e,i as t,o as n,r,t as i}from"./site-LQUOpBgV.js";var a=i(`.text`);for(let e of`# Volcanoes

## What a volcano is

A volcano is an opening in the Earth's crust where molten rock, ash and gas escape. Most volcanoes sit along the edges of tectonic plates.

## How an eruption builds

First, rock deep in the mantle melts and becomes **magma**. Next, the magma rises and gathers in a **magma chamber**. Then **gas bubbles** swell inside it and the pressure climbs. Finally, the rock above cracks and the **vent** bursts open.

## Four types of volcano

There are four main types of volcano. A **shield volcano** is wide and gentle, built by runny lava. A **stratovolcano** is a tall cone made of layers of lava and ash. A **cinder cone** is a small, steep hill of loose fragments. A **lava dome** is a mound of lava too thick to flow away.

## Effusive and explosive eruptions compared

An **effusive eruption** pours out quietly, like honey from a jar. An **explosive eruption**, in contrast, blasts ash high into the sky. **Basalt** is runny, so its gas escapes easily. **Rhyolite** is sticky, whereas basalt is not, so its gas stays trapped until it explodes.

## The rock cycle

Lava cools and hardens into **igneous rock**. Wind and rain wear it down into **sediment**. Buried sediment is squeezed into **sedimentary rock**. Heat and pressure bake that into **metamorphic rock**. If it sinks deep enough it melts, and the cycle begins again.

## How Tambora changed the weather

Tambora threw so much **sulfur dioxide** into the sky that a haze spread around the world. The **haze** reflected sunlight, which caused temperatures to drop. The cold led to **failed crops** across Europe and North America. As a result, **famine** and disease spread the next year.

## A history of great eruptions

In AD 79, Vesuvius buried the Roman town of **Pompeii** in ash. In 1783, the **Laki** fissure in Iceland opened and poured out lava for eight months. In 1883, the blast of **Krakatoa** was heard almost 5,000 kilometres away. In 1980, Mount **St. Helens** lost its top in a sideways explosion. In 1991, **Pinatubo** cooled the whole planet by about half a degree.

## Living beside a volcano

Volcanic ash breaks down into fertile soil. Hot groundwater drives geothermal power stations. Pumice is a rock so full of bubbles that it floats on water. Obsidian is volcanic glass with an edge sharper than steel.
`.split(`
`).filter(e=>e.trim())){let t=/^#+ (.*)/.exec(e),n=document.createElement(t?`h3`:`p`);(t?t[1]:e).split(`**`).forEach((e,t)=>{if(t%2){let t=document.createElement(`b`);t.textContent=e,n.append(t)}else n.append(e)}),a.append(n)}var o=i(`.both`),s=i(`.edge`),c=n(50,e=>{o.style.setProperty(`--e`,e.toFixed(2)+`%`),s.setAttribute(`aria-valuenow`,String(Math.round(100-e)))},150,16),l=0,u=!0;e(s,{down:()=>{u=!0},move:e=>{let n=o.clientWidth;u&&=(l=e-c.x/100*n,!1),c.set(t((e-l)/n*100,4,96))}}),s.addEventListener(`keydown`,e=>{let n={ArrowLeft:-8,ArrowRight:8,ArrowUp:-8,ArrowDown:8,Home:-100,End:100}[e.key];n&&(e.preventDefault(),c.to(t(c.goal+n,4,96)))}),r||(c.set(96),setTimeout(()=>{s.classList.contains(`held`)||c.to(innerWidth<720?42:46)},500));