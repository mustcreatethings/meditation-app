# Meditation app

A personal meditation app for iPhone, published with GitHub Pages from `main`.

- [Be Well](https://mustcreatethings.github.io/meditation-app/): the app. Open it in Safari, then Share, Add to Home Screen. Code is in `app/`, and `sw.js` keeps it on the phone for offline use.
- [Audio test](https://mustcreatethings.github.io/meditation-app/audio-test/): checks whether sound keeps playing with the phone locked. Steps are in [audio-test/README.md](audio-test/README.md).
- [Sounds](https://mustcreatethings.github.io/meditation-app/sounds/): ten background tracks to compare, five of them real recordings, with binaural tones that slowly rise and fall, and two readings of each of the four chosen voices. Sources are in [sounds/CREDITS.md](sounds/CREDITS.md).

## Changing the app

- Sounds, voices, tones, lengths and themes are lists in `app/config.js`.
- To publish a change, raise `VERSION` in both `app/config.js` and `sw.js`. If a sound or voice file changed, raise `AUDIO` in `sw.js` too. List any new file in `sw.js`.
- Records are kept only on the phone. The rules for changing their format without losing any are at the top of `app/store.js`.
