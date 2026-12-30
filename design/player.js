// The look chosen in the settings decides what plays: the rendered videos, or their pixel strips.
import { PIXEL } from './skin.js';
export const { createPlayer } = await import(PIXEL ? './player-pixel.js' : './player-video.js');
