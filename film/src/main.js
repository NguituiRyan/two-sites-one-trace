// Loads the two fonts first: the words on the blocks are painted while the room is built.
const fonts = Promise.all([document.fonts.load("700 40px Barlow"), document.fonts.load('400 40px "Archivo Black"')]);
const ready = fonts.then(() => import("./world.js")).then(async (w) => { await w.ready; window.film = w; w.draw(0, 1); });
// HyperFrames waits for this promise, then asks for one moment after another.
(window.__hf ||= {}).buildReady = { ...window.__hf.buildReady, film: ready };
const samples = () => Number(window.__hyperframes?.getVariables?.().samples) || window.SAMPLES || 24;
window.addEventListener("hf-seek", (e) => window.film?.draw(e.detail.time, samples()));
