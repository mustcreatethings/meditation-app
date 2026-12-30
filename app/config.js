// The lists that are meant to change: sounds, voices, lengths and themes.
// To add a sound or a voice, put its files in audio/, add a line here, and add the files to ../sw.js.
export const VERSION = '12';

export const TIMES = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 75, 90];
export const START_MINUTES = 10;

// level turns a background down. tones: the center of the binaural tone in hertz at the Deep, Low and Higher pitch, tuned
// to sit away from the notes in that background. More than one row plays that many tones together.
const LAYERS = [[92, 122, 163], [137, 183, 244], [182, 243, 324]];
export const SOUNDS = [
  { id: 'none', name: 'No sound', bed: null, tones: [] },
  { id: 'rain', name: 'Rain', bed: 'rain', level: 0.6, tones: [[102, 136, 181]] },
  { id: 'heavy-rain', name: 'Heavy rain', bed: 'heavy-rain', tones: [[91, 122, 162]] },
  { id: 'drone', name: 'Low drone', bed: 'drone', tones: [[125, 175, 225]] },
  { id: 'pad', name: 'Warm pad', bed: 'pad', tones: [[137, 192, 302]] },
  { id: 'bowls', name: 'Bowls', bed: 'bowls', tones: [[100, 140, 210]] },
  { id: 'tones', name: 'Tones only', bed: null, tones: LAYERS },
  { id: 'mine', name: 'My music', bed: null, tones: LAYERS },
];
export const PITCHES = ['Deep', 'Low', 'Higher'];
export const BEATS = [[3, 'Slow'], [4.5, 'Medium'], [6, 'Quick']];  // cycles a second, in steps of a half

// A voice is a folder in audio/voices with hello (heard when it's picked), 1 to 5 (the opening), checkin and close. The bell is made on the phone.
// Change only the name to rename a voice: the id is its folder and is saved on the phone as the last pick.
export const VOICES = [
  { id: 'none', name: 'No voice' },
  { id: 'heart', name: 'Heart' },
  { id: 'onyx', name: 'Onyx' },
  { id: 'flint', name: 'Flint' },
  { id: 'marigold', name: 'Marigold' },
  { id: 'gacrux', name: 'Gacrux' },
  { id: 'bell', name: 'Bell only' },
];

export const THEMES = ['Fern', 'Sage', 'Dawn', 'Moss', 'Shell', 'Dusk', 'Desert', 'Reef', 'Tide'];
export const MAX_PRACTICES = 4;
export const MAX_TRACK_MINUTES = 20;
