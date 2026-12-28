# Birddex

A bird identifier and collection for the **Meta Ray-Ban Display** glasses. It is a separate app from Quest Log and shares no code with it.

- **Phone:** `listen.html` listens, names birds by sound, saves recordings and keeps the collection. Everything stays in the phone's browser.
- **Glasses:** `index.html` shows the birds (600x600). Add `?demo` to see sample birds.

The phone runs [BirdNET+ V3.0](https://birdnet.cornell.edu/) in the browser. About 75 MB of models download once from BirdNET's own site (`js/birdnet/config.js` sets where from). Bird names reach the glasses through ntfy.sh, encrypted on the phone. Sound never leaves the phone.

No build step. The phone page uses ES modules, so serve the folder over HTTPS (or localhost) instead of opening the file.

## Credits
- `js/birdnet/`: from [BirdNET-Team's web app](https://github.com/birdnet-team/real-time-pwa), MIT, trimmed for this app. The models are Apache 2.0 with an acceptable use policy and are not stored here.
- Bird photos load from BirdNET's species service, each credited in the app. Descriptions come from Wikipedia (CC BY-SA).
- Fonts: Chakra Petch and Figtree, SIL Open Font License.

Birddex is not Merlin and is not made by the Cornell Lab.
