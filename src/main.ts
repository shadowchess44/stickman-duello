import './style.css';
import { Game } from './render/Game';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const game = new Game(canvas);

// expose for debugging (optional)
(window as any).__game = game;
