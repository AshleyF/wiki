# Triplet Trainer for iPhone

Open `TripletTrainer.xcodeproj` in Xcode and run **TripletTrainer** on an iPhone simulator. To run on a physical iPhone (iOS 17 or later), sign in to Xcode with an account on the same development team as RetroRPN and Didahdit, select your iPhone, and press Run. Automatic signing is configured for that team; if you're using another team, change the team and bundle identifier for your local build.

The app uses the wiki trainer's UI, notation, scheduling, and practice logic in a local web view. The Xcode build copies the current web sources, pinned VexFlow 4.2.2, and the generated AAC runtime samples into the app. No server or Internet connection is required, and settings are saved separately from the Safari version. The build excludes the library's reference auditions, which the trainer never loads.

The iOS shell provides native screen wake and a CoreMIDI input/output bridge for the existing MIDI selectors. The app configures both the native and WebKit audio sessions for media playback, so practice audio can play even when the ringer is silent. The web trainer is unchanged. Test real-device MIDI, audio routing, and latency before distribution; App Store and TestFlight signing and publication are not part of this project setup. Confirm that the sample license permits redistribution before sharing a build outside your devices.

For a simulator smoke test, launch a Debug build with the argument `--trainer-smoke-test`. It checks the rendered notation, renders a bundled AAC snare hit in an offline audio context, starts and stops the trainer, and writes a `TripletTrainer smoke` result to the simulator log.
