# OFFICE-204 · Codex → Claude / Bin

Branch codex/office-demo from 05c7183. See PR head SHA and Files changed for revision and full inventory. Phase READY_FOR_OWNER after QA.

Open Văn phòng 3D → Chạy demo. workspace.js mounts a separate #demo frame without project bridge. tour.js defines timestamps, transfers, camera and routeAt. End or close the tour to return to live work. The demo itself never requests AI. Existing background jobs are independent.

Adjust faces in models.js and material 12 in engine.js. Material 18 draws lapels on the chest mesh. Joint IDs 7–14 control fingers and 15–16 control skirt panels in navigation.js. The previous portrait PNGs are historical only. New geometry is procedural project code with no external model or dependency. board.js normalizes display strings only.

Run node test.cjs and node tour.test.cjs here. Run Electron inspect.cjs --source for camera views and Vietnamese title, or build with node build.cjs then Electron inspect.cjs --tour for demo captures. Run Electron ../../e2e/source-office.cjs for isolated host checks. Evidence in view-panel.jpg and view*demo.jpg. Preserve isolation. No production jobs, paid calls, migrations or Stable edits.

Limitations include simplified joints, scripted gestures and envelope handoffs. Route tests cover centre clearance, not cloth simulation. Concurrent capture once logged a GPU command buffer warning. Serial demo reruns were clean. Owner to evaluate visuals after update.
