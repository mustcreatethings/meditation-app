// The lists that are meant to change: sounds, voices, lengths and themes.
// To add a sound or a voice, put its files in audio/, add a line here, and add the files to ../sw.js.
export const VERSION = '16';

export const TIMES = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 75, 90];
export const START_MINUTES = 10;

// level turns a background down. real: a recording whose file runs on into its own start. beat: a binaural track on its own, from BEATS.
// Removing a sound or a beat? Move a saved pick of it in upgrade(), in store.js. A sound that isn't listed here plays as No sound.
export const SOUNDS = [
  { id: 'none', name: 'No sound' },
  { id: 'forest', name: 'Forest', bed: 'forest', real: true, level: 0.6 },
  { id: 'trees', name: 'Wind in the trees', bed: 'trees', real: true, level: 0.91 },
  { id: 'soft-rain', name: 'Rain', bed: 'soft-rain', real: true, level: 0.76 },
  { id: 'fire', name: 'Fire', bed: 'fire', real: true },
  { id: 'low-chords', name: 'Low chords', beat: 'low-chords' },
  { id: 'ringing-bowls', name: 'Ringing bowls', beat: 'ringing-bowls' },
  { id: 'mine', name: 'My music' },
];
// Binaural tracks that can play under a sound. Each file is 180 seconds and runs on into its own start. hz: how far apart the ears are.
export const BEATS = [
  { id: 'none', name: 'None' },
  { id: 'steady-hum', name: 'Steady hum', hz: 2 },
  { id: 'low-chords', name: 'Low chords', hz: 3 },
  { id: 'ringing-bowls', name: 'Ringing bowls', hz: 6 },
];
export const BEAT_LEVELS = [[0.5, 'Soft'], [1, 'Medium'], [1.7, 'Strong']];

// A voice is a folder in audio/voices with hello (heard when it's picked), 1 to 5 (the opening), checkin and close. The bell is made on the phone.
// Change only the name to rename a voice: the id is its folder and is saved on the phone as the last pick.
export const VOICES = [
  { id: 'none', name: 'No voice' },
  { id: 'gacrux', name: 'Gacrux' },
  { id: 'umbriel', name: 'Umbriel' },
  { id: 'monique', name: 'Monique (elevenlabs.io)' },  // ElevenLabs' free plan asks for its address in the title. A part in brackets goes on a second line.
  { id: 'bell', name: 'Bell only' },
];

export const THEMES = ['Fern', 'Sage', 'Dawn', 'Moss', 'Shell', 'Dusk', 'Desert', 'Reef', 'Tide'];
export const MAX_PRACTICES = 4;
export const MAX_TRACK_MINUTES = 20;
