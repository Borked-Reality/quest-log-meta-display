# Models

`birds.onnx` and `geo.onnx` (cut in parts) are changed copies of BirdNET+ V3.0 and BirdNET+ Geomodel V4.0 by the BirdNET-Team, Apache License 2.0 (see `LICENSE`). `labels.json` and `credits.json` are shortened from the same source.

Changes: only birds expected in the US and Canada and the non-bird sounds are kept, and the bird model's weights are stored as 8-bit numbers. `../tools/shrink_models.py` makes them. `manifest.json` names the exact originals.

Please also follow BirdNET's [acceptable use policy](https://github.com/birdnet-team/birdnet-live-app/blob/main/ACCEPTABLE_USE.md). The BirdNET-Team doesn't endorse this app.
