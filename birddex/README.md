# BirdAR

A bird identifier and collection for the **Meta Ray-Ban Display** glasses (called Birddex at first, which is why the folder and saved data still use that name). It is a separate app from Quest Log and shares no code with it.

- **Glasses:** `index.html` (600x600). Pinch to listen: the glasses' own microphone, bird recognition and collection all run in this page, with no phone app. Add `?demo` to see sample birds.
- **Phone (optional):** `listen.html` listens with the phone's microphone instead, saves recordings and keeps its own collection. It can send bird names to the glasses through ntfy.sh, encrypted on the phone.

Sound never leaves the device that hears it.

**The glasses' microphone** needs glasses software v131 or later and Developer Mode with a verified developer account. Meta tunes it for voices, so it may miss birds; the Sound check screen (swipe left) shows what gets through. It is only on while the display is on.

**Models:** both use [BirdNET+ V3.0](https://birdnet.cornell.edu/) in the browser. The phone downloads the full one (about 75 MB) from BirdNET's site. The glasses use the smaller copies in `models/` (24 MB plus a 5 MB location model), limited to birds of the US and Canada. `tools/shrink_models.py` makes them.

No build step. The listening code uses ES modules, so serve the folder over HTTPS (or localhost) instead of opening the file.

## Credits
- `js/birdnet/`: from [BirdNET-Team's web app](https://github.com/birdnet-team/real-time-pwa), MIT, trimmed for this app. The models are Apache 2.0 with an acceptable use policy; the changed copies here are described in `models/NOTICE.md`.
- Bird photos load from BirdNET's species service, each credited in the app. Descriptions come from Wikipedia (CC BY-SA).
- Fonts: Chakra Petch and Figtree, SIL Open Font License.

BirdAR is not Merlin and is not made by the Cornell Lab.
