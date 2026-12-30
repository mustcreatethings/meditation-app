// The lists that are meant to change: sounds, voices, lengths and themes.
// To add a sound or a voice, put its files in audio/, add a line here, and add the files to ../sw.js.
export const VERSION = '25';

export const TIMES = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 75, 90];
export const START_MINUTES = 10;

// level turns a background down. real: a recording whose file runs on into its own start. beat: a binaural track on its own, from audio/beats. group: its heading in the Sound panel.
// Removing a sound or a beat? Move a saved pick of it in upgrade(), in store.js. A sound that isn't listed here plays as No sound.
export const SOUNDS = [
  { id: 'none', name: 'No sound', group: 'Other' },
  { id: 'forest', name: 'Forest', group: 'Nature', bed: 'forest', real: true, level: 0.6 },
  { id: 'trees', name: 'Wind in the trees', group: 'Nature', bed: 'trees', real: true, level: 0.91 },
  { id: 'soft-rain', name: 'Rain', group: 'Nature', bed: 'soft-rain', real: true, level: 0.76 },
  { id: 'fire', name: 'Fire', group: 'Nature', bed: 'fire', real: true },
  { id: 'low-chords', name: 'Low chords', group: 'Binaural, for earbuds', beat: 'low-chords' },
  { id: 'ringing-bowls', name: 'Ringing bowls', group: 'Binaural, for earbuds', beat: 'ringing-bowls' },
  { id: 'mine', name: 'My music', group: 'Other' },
];
// The binaural track that can play softly under nature sounds and My music. Its file is 180 seconds and runs on into its own start. Its ears are 2 hertz apart.
export const HUM = { beat: 'steady-hum', level: 0.5 };
export const PAUSE = 8;  // seconds between the parts of the opening

// A voice is a folder in audio/voices with hello (heard when it's picked), 1 to 5 (the opening), checkin and close. The bell is made on the phone.
// Change only the name to rename a voice: the id is its folder and is saved on the phone as the last pick.
export const VOICES = [
  { id: 'none', name: 'No voice' },
  { id: 'gacrux', name: 'Gacrux', who: 'Woman' },
  { id: 'umbriel', name: 'Umbriel', who: 'Man' },
  { id: 'monique', name: 'Monique (11.ai)', who: 'Woman' },  // ElevenLabs' free plan asks for "11.ai" or "elevenlabs.io" in the title. The full credit is in audio/CREDITS.md.
  { id: 'bell', name: 'Bell only' },
];

export const THEMES = ['Sand', 'Lagoon', 'Plum', 'Fern', 'Cocoa'];  // their colors are in themes.css, and index.html names them too
export const MAX_PRACTICES = 4;
export const MAX_TRACK_MINUTES = 20;
