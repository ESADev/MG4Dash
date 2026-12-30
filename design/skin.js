// The look of the whole launcher, chosen in the settings. A change reloads the page: each look has its own clips and player.
export const PIXEL = localStorage.getItem('skin') === 'Piksel';
export const SKINS = ['Normal', 'Piksel'];
export function setSkin(name) {
  if ((name === 'Piksel') === PIXEL) return;
  localStorage.setItem('skin', name); location.reload();
}
if (PIXEL) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'pixel.css' }));
