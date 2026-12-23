import { icon, SHAPES } from '../app/shapes';
document.querySelector('.shapes')!.innerHTML = Object.values(SHAPES).map(([t, c, i]) => `<figure style="--c:${c}">${icon(i)}<figcaption>${t}</figcaption></figure>`).join('');
