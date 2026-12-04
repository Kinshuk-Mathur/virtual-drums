# Air Drums

A local browser instrument that tracks two matching coloured stick tips against a perspective-calibrated playing surface. The original prototype is preserved in `reference/air-drums.html`.

## Status and important limitations

This is an **initial implementation**, not a verified production-ready camera instrument. Its interface, camera-free controls, build, and synthetic core tests are implemented, but real cameras and physical sticks were not available for this development session. Accuracy, perceived latency, fast rolls, crossing/merging recovery, endpoint inference, lighting changes, camera movement, and Safari compatibility require physical testing before relying on it as an instrument. A single camera estimates a strike from 2D motion; it does not measure physical contact.

The default kit uses CC0 acoustic recordings from Virtuosity Drums by Versilian Studios and Karoryfer Samples, with velocity layers, round-robin variations and hi-hat choking. The mid tom is the high tom played three semitones lower. Synthesized voices are used only if an associated recording cannot load or decode; the interface identifies fallback use. See `public/samples/virtuosity/CREDITS.md` and `LICENSE.txt`. The metronome is 4/4. Automatic paper-circle scanning, printed templates, an explicit personalized strike-calibration wizard, camera-shake detection, recording/export, practice exercises, and benchmark-labelled video datasets are not implemented. Playing-mode selection is descriptive; all modes currently share the manual pad editor and detection pipeline. The shared-colour tracker uses a single full-frame segmentation pass rather than adaptive region-of-interest processing. There is no guarantee of robust tracking under all occlusions or crossings.

## Run locally

Requirements: Node.js 20 or later and npm.

```sh
npm install
npm run dev
```

Open the local address printed by Vite. Camera access requires localhost or HTTPS and explicit browser permission. No microphone permission is requested. The computer used to create this project had no registry access; the build was verified using dependencies already present in a neighbouring local project. For a portable setup, run `npm install` normally rather than relying on those local dependencies.

```sh
npm test       # deterministic geometry, tracking, roll and audio tests
npm test -- src/tests/performance.test.ts # synthetic tracker CPU timing only
npm run build  # type-check and generate dist/
npm run preview
```

For static hosting, publish the contents of `dist/` to an HTTPS host. The Vite build uses relative asset paths. A service worker caches locally visited app assets after the first successful visit. Offline availability depends on the browser completing that first load and retaining its cache.

## Play

1. Choose **Start playing**, allow the camera, and aim it at a well-lit table. By default the app requests a smaller camera image to give the camera a better chance of reaching 60 FPS; see the actual negotiated rate in the toolbar. You can switch to higher resolution in Settings, which reconnects the camera and requires recalibration. Choose four corners in clockwise order, starting at the top left. Recalibrate if the camera moves or mirror mode changes.
2. Put the same distinctive, saturated colour on both stick tips. Hold one tip in the centre of the target and capture it, keeping your skin and other saturated colours out of the target. Red hue wraparound is handled. Adjust colour tolerance in Settings if needed. Background objects in the same colour can still cause errors.
3. Use **Edit layout** to drag pads, add new ones, change their instrument, size and volume. Align them with your table or paper circles. Changes are stored locally in the browser.
4. The default **Quick touch** response sounds a pad when an observed moving tip enters it, including a fast crossing. Leave and return to play again, or make a visible rebound and new approach on the same pad; a stationary tip does not repeat. Quick touch learns an estimated contact line from observed rebounds for repeated strokes. The line is a 2D estimate, so it may trigger early or miss when perspective, hand movement or lighting changes. This is a 2D proximity estimate, so moving across a pad can also trigger it. In Settings, choose **Strike and rebound** to require a directional approach and slowdown; it is more selective but can add a frame of delay. Set the approximate projected approach direction for that mode. If the estimated tip appears at the wrong end of an elongated marker, try **Reverse estimated tip**. When the shaft is visually ambiguous the tracker uses the blob centre, reducing endpoint accuracy.
5. Or choose **Try without camera** and use the on-screen pads, keys 1–8, or space for kick. Wired headphones or speakers usually avoid Bluetooth's extra latency.

Colour capture and surface calibration should be repeated when lighting, camera, camera position, or physical layout changes. Detection is disabled while calibrating, editing, paused, or when a marker observation is lost. Predictions are used to associate candidates; they never directly trigger hits.

## Architecture

- `src/engines/geometry.ts`: four-point homography, quadrilateral validation and circular screen-space overlays and matching hitboxes.
- `src/engines/vision.ts`: HSV segmentation with circular red handling, connected components and shape moments, heuristic endpoint selection, two independent constant-velocity Kalman filters, globally scored two-track association, and merge suppression.
- `src/engines/contact.ts` and `strike.ts`: independent contact-entry and approach/deceleration/rebound detectors for each stick, with swept pad lookup.
- `src/engines/audio.ts` and `sample-kit.ts`: predecoded acoustic sample layers, polyphonic Web Audio playback, onset alignment, compressor, hi-hat choke, metronome and synthesized fallback.
- `src/App.tsx`: camera acquisition, calibration, frame acquisition, surface rendering and UI.

The tracker uses measured observations for hit detection and uses prediction only for association. When one marker disappears, its motion state resets. A learned contact line may be retained briefly, but reacquisition must include a newly observed rebound before it can trigger a repeated stroke. Pad centres are transformed through a homography; their on-screen outlines and hit areas are circles, so a physical circle viewed obliquely may not match the overlay exactly. Colour and surface profiles are stored in localStorage, not uploaded.

The camera processes each frame and schedules audio in `requestVideoFrameCallback` where available; a `video.currentTime` check inside the render loop is the fallback. Rendering runs separately, with the browser compositing the video element rather than copying the full camera frame into the visual canvas on every repaint. Tracking runs at 480×270; the settings panel reports observed frame rate, last processing duration, camera settings, candidate count, track confidence, strike state, hit count, lighting estimate and browser-reported audio base latency. These are diagnostics, not an end-to-end latency measurement. The current frame timing includes capture and pixel readback as well as tracking. It is not a physical strike-to-sound measurement.

## Physical validation plan

Use both 30 FPS and 60 FPS cameras where available. Record the actual negotiated settings shown in the app. In a well-lit room, calibrate matching red tips and a stable surface, then perform labelled sets of single strokes, alternating strokes, same-pad doubles, rolls, simultaneous strikes, crossings, temporary occlusions, slow repositioning, stationary sticks, and moving backgrounds. Log the expected hit time and pad, accepted hit time and pad, duplicate/missed/incorrect hits, light level, and camera position. Repeat with other colours, low light, different camera angles, resize/mirror changes, and disconnection/reconnection. Compute precision, recall, duplicate-hit rate and wrong-pad rate only from those labelled recordings. Synthetic unit tests cannot establish those metrics.

Measure physical end-to-end latency using a high-frame-rate external recording containing both visible physical contact and the speaker output (or suitable audio instrumentation). Separate camera exposure/frame time, processing time, audio scheduling, output buffering and speaker/headphone latency. Do not infer total latency from the audio context's base latency.

## Privacy and dependencies

Camera frames and tracking stay in the browser. There is no backend, telemetry, cloud inference, microphone capture, or uploaded footage. Layout and calibration data are stored in the browser's localStorage. The application uses React, Vite, TypeScript and lucide-react; see `package.json` for versions. Native browser APIs provide media capture and audio. Third-party sample recordings and their CC0 licence are included under `public/samples/virtuosity`.
