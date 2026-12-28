# Audio test

This page finds out whether sound keeps playing on your iPhone with the screen locked, and whether you can hear the loop repeat. Everything is made or stored on the phone. The site itself is under 1 MB.

## Where it lives

The page is published with GitHub Pages from the public repository `mustcreatethings/meditation-app`: https://mustcreatethings.github.io/meditation-app/audio-test/

## Run the test

1. Open that address in Safari on your iPhone.
2. Tap Share, then Add to Home Screen. Open the new icon.
3. Wait for "Ready", put in earbuds and tap **Play the join**. Listen for a click or gap at 10 seconds.
4. Tap **Start test A**, lock the phone and leave it for 7 minutes. Voices play at the start, at 3:30 and at 6:30.
5. Do the same with **Start test B**.
6. Tap **Copy report** and paste it to Claude. Say which voice you preferred.

The voices are Heart at the start, Michael in the middle and Emma at the end. All three are generated with Kokoro.

## What the result decides

- **A works:** cues can stay separate from the sound, so a session can run past its set length.
- **Only B works:** each session is mixed into one track before it starts, so its length is fixed.
- **Either way:** you set the volumes before a session. iPhone web pages can't change the volume of a playing track directly, and this test doesn't cover the workaround.
- **Neither works:** choose between keeping the screen on and building a native app.
