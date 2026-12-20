# Visual design for educational animation

## Start with a reference

Run `W library`. Read the course's optional `assets/visual-design.md` if listed. Inspect the strongest comparable scene and its source alongside the approved palette, fonts and opening. Use the creator’s selected components and motion as references for matching mechanisms. Approval of one element is specific to that element. Keep a consistent visual identity. Borrow an object's construction only within its own course. Note the reference and any intentional departure in the lesson review.

Choose the scale of the shot first. In a wide topology, compact silhouettes and clear paths matter most. At normal scale, give each device recognizable features and an anchor for a cable, slot or layer. In close-up, expose the component that explains the mechanism. A rack might show its bays, vents and power state. A virtual workload might show a translucent face, workload icon and running state. A plain rounded label is usually a poor substitute for either.

## Compose the scene

- Build a readable silhouette, then add volume. Use a consistent oblique projection with a lighter upper plane, a front face for text, a darker side and a contact shadow beneath supported objects. Light from above left is a useful default. Keep labels level and unobstructed.
- Give materials a purpose. Use opaque hardware, translucent abstraction layers and a distinct payload. Keep quantities and comparison bars in a flat, undistorted plane. Pair color changes with text or shape. Reserve glow for local activity. Avoid fabricated ports, counts or telemetry that could teach a false fact.
- Lay out the background, fixed infrastructure, changing objects and labels in that order. Route cables around labels. Leave the course header and caption area clear. Choose a perspective that preserves stable landmarks. Prefer a fixed camera for comparisons. For an inspection, move only the diagram group. A restrained push or pan can expose a detail. Keep captions and titles still.
- Use one dominant action at a time. A transfer needs a visible origin, journey, reception and settled result. Synchronize the first meaningful change to the spoken word. Allow about 0.15–0.30 s for a state indicator, 0.4–0.7 s for an entry, 0.6–1.2 s for assembly, 1.2–2.5 s for a transfer and 0.8–1.6 s for a camera move as starting points. Adapt to event spacing. Hold the result long enough to understand it. Avoid activity loops unrelated to the explanation.
- Keep code, recall and reading scenes quiet. A layer diagram can remain still during a comparison. Decorative details should disappear before a critical label or trajectory does.

## Optional global SVG helpers

Use the animation catalog fields `"objects": ["host"], "visual": "studio-v1"` to inject `visual` alongside `motion`, `palette` and `objects`. Use an empty objects array for helpers alone. The selector belongs to the animation. List every object it calls, including any objects called by other objects. The loader includes only listed dependencies. Insert `visual.materials()` inside a single SVG defs element before using shared fills, shadows or glows. Use unique identifiers for any custom gradients and clip paths. Keep geometry and colors trusted, and use `text` for variable labels.

The [versioned factory](../animations/visual-v1.mjs) exposes functions in diagram units. Try these examples with the course palette. Copy only the sources you need and register each in the private catalog. For scenes with several cues, leave enough time after each event for the motion to settle.

| Animation | Objects | Narrated events |
| --- | --- | --- |
| [Virtualization layers](../animations/examples/layers.js) | [host](../animations/examples/host.js) | Introduce the hypervisor, then each of two virtual machines. Leave 1.1 s per entrance. |
| [Compute migration](../animations/examples/compute.js) | [host](../animations/examples/host.js) | With one cue, move the VM. With two, stream memory blocks from the first cue until the second, then move the VM over 1.65 s. Keep the disk stack fixed. |
| [Download](../animations/examples/download.js) | Empty array | Start and finish the transfer. Keep the source, follow the blocks, build the receiving file as they arrive and leave it whole. |
| [Write and read back](../animations/examples/write-read.js) | Empty array | Use two ordered motion cues for write and read. Allow at least 2.6 seconds after write and 1.4 after read. Retain the stored file as the payload returns. |

Use a new ID when adapting an existing course example.

| Helpers | Use |
| --- | --- |
| group(x,y,svg,scale,opacity), rect, ellipse, path, text, repeat, escape | Compose SVG strings. Text escapes its label. |
| project([x,y],depth,slope), box(x,y,w,h,depth,style), cylinder(x,y,w,h,ry,front,top,edge) | Oblique extrusion and storage tiers. Box style accepts face, top, side, edge and slope. |
| materials(), gradient(id,colors,axis), shadow(x,y,w,h,opacity), glow(x,y,r,level) | Reusable metal, glass, light and shadow gradients. Axis can be x, y or radial. |
| clip(id,x,y,w,h,body) | Reveal a bounded region of an intact object. |
| clamp, mix, easeIn, easeOut, easeInOut, stagger(u,i,count,overlap) | Shape normalized time. Use a linear clock before easing to avoid double easing. |
| arc(from,to,lift,u), bezier(a,b,c,d,u), packets(curve,u,count,overlap) | Follow a path. Packets return point, opacity and t. Use a persistent destination object to show receipt. |
| pan([dx,dy],zoom,u,depth), motion.camera | SVG transforms for different layer offsets or zoom around a fixed anchor. |

Use scene-local seconds. Every seek must reproduce the complete frame in either direction. Verify render cost with representative samples. Prefer shapes and gradients over large per-frame blur filters. Version new course objects and animations and keep previously delivered sources intact.

## Review

Inspect beginning, busiest intermediate frame, handoff and settled state at full and phone scale. Play the action muted. Check whether the viewer can identify the object, its material or logical role, the direction of travel, what changed, what stayed put and the system's response. Inspect labels, edges, clipping and caption clearance during movement. Compare with the reference for a consistent visual language. Record concrete findings and unchecked intervals in content-review.md. Pixel activity only flags places to inspect.
