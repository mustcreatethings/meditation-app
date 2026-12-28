// The lists that are meant to change: sounds, voices, lengths and themes.
// To add a sound or a voice, put its files in audio/, add a line here, and add the files to ../sw.js.
export const VERSION = '1';

export const TIMES = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 75, 90];
export const START_MINUTES = 10;

// level turns a background down. pairs: the tone for the left and the right ear, in whole hertz so that it loops without a join.
export const SOUNDS = [
  { id: 'none', name: 'No sound', bed: null, pairs: [] },
  { id: 'rain', name: 'Rain', bed: 'rain', level: 0.6, pairs: [[90, 93]] },
  { id: 'heavy-rain', name: 'Heavy rain', bed: 'heavy-rain', pairs: [[90, 93]] },
  { id: 'drone', name: 'Low drone', bed: 'drone', pairs: [[123, 127]] },
  { id: 'pad', name: 'Warm pad', bed: 'pad', pairs: [[135, 139]] },
  { id: 'bowls', name: 'Bowls', bed: 'bowls', pairs: [[98, 102]] },
  { id: 'tones', name: 'Tones only', bed: null, pairs: [[90, 94], [135, 139], [180, 184]] },
  { id: 'mine', name: 'My music', bed: null, pairs: [[90, 94], [135, 139], [180, 184]] },
];

// The other tones Mike can put under any sound, from the sounds page.
export const PITCHES = [
  { id: 'own', name: 'As made' },
  { id: 'low', name: 'Low', pairs: [[120, 126]] },
  { id: 'deep', name: 'Deep and slow', pairs: [[90, 93]] },
  { id: 'layered', name: 'Layered', pairs: [[90, 94], [135, 139], [180, 184]] },
];

// A voice is a folder in audio/voices with hello (heard when it's picked), 1 to 5 (the opening), checkin and close. The bell is made on the phone.
export const VOICES = [
  { id: 'none', name: 'No voice' },
  { id: 'onyx', name: 'Onyx' },
  { id: 'heart', name: 'Heart' },
  { id: 'bell', name: 'Bell only' },
];

export const THEMES = ['Moss', 'Shell', 'Dusk', 'Desert', 'Reef', 'Tide'];
export const MAX_PRACTICES = 4;
export const MAX_TRACK_MINUTES = 20;
