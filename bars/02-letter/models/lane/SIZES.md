# The lane's end: one real scale, and the sizes behind the kit build

This file holds the measured numbers of the code lane (bar 02 at 20 s) and the real sizes the kit
build uses. Every town number was read from the built code in `dist/` with Node, not by eye.

## 1. The scale

The door on the brick front at the right of the 20 s frame belongs to **lane house 125** (`houses.ts` `townLayout`, index 125). Its street face stands at x -1.8760 and
its door bay (kind 0) at z -31.8671. The door opening is `GROUND_OPENINGS.door[1]` = 0.27 local
units tall, times the house's scale up the face (`w * sy` = 1.7516197). So the door is
**0.472937 town units** tall, from its step top (y -8.7762) to its head (y -8.3033).

Checked against the picture: projected with the take's 20 s camera (fov 38, aspect 1.6) into the
1100 x 689 frame, the door's corners land at x 825 to 857 and y 104 to 304. The door in
the 20 s frame sits there.

The door is set to 2.0 m. So:

- **units_per_metre = 0.2364687** (town units per metre)
- one town unit = **4.2289 m**

The kit scene is built in town units at this scale. Its piece frame has its origin at
(LANE_X, STREET_LEVEL, END_Z) = (-2.6, -8.82, -34): x 0 the channel's middle, y 0 the pavement's
level, z 0 the end wall's face, +z toward the camera. The page places the piece there
(translation only), so the camera, the boat's path, the water and the lane's width are unchanged.

## 2. The code lane, measured

Town units from `route.ts`, `street.ts` and `houses.ts`; metres at the scale above. Local metres
are in the piece frame (origin as above).

| What | Town units | Metres |
|---|---|---|
| Door on house 125 (height) | 0.4729 | 2.000 |
| Door on house 125 (width, 0.12 local x w 1.7857) | 0.2143 | 0.906 |
| Channel (`LANE_PLAN.gutter`), x -2.95 to -2.25 | 0.70 wide | 2.960 wide (local x -1.480 to +1.480) |
| Water level `WATER_Y` -8.90 | 0.08 below the pavement | local y -0.338 |
| Channel bed (gutter bed top, `STREET_Y` - 0.02 = -8.97) | 0.15 below the pavement | local y -0.634 |
| Channel depth, pavement to water / to bed | 0.08 / 0.15 | 0.338 / 0.634 |
| Pavement top `STREET_LEVEL` -8.82 | 0 | local y 0 |
| Road (setts) top `SETT_LEVEL` -8.86 | 0.04 below the pavement | local y -0.169 |
| Kerb heights in code: pavement edge over water / road edge over water | 0.08 / 0.04 | 0.338 / 0.169 |
| Road, x -4.45 (`LANE_PLAN.road`) to -2.95 | 1.50 wide | 6.343 (local x -7.823 to -1.480) |
| Pavement, x -2.25 to the landing house wall -1.90 (`kerb`) | 0.35 | 1.480 (local x 1.480 to 2.960) |
| Pavement on to `houseBack` -1.50 | 0.75 | 3.172 (to local x 4.652) |
| House 125's face, x -1.876 | | local x 3.060 |
| House 137's face, x -1.593 (it stands across the end wall's line) | | local x 4.258 |
| House 135's face (left, at the wall), x -4.325 | | local x -7.294 |
| End wall face `END_Z` -34 | | local z 0 |
| End wall in code: x -4.85 to -1.30, y -9.20 to -7.47, 0.6 deep | 3.55 x 1.73 x 0.6 | local x -9.515 to 5.497, y -1.607 to 5.709, z -2.537 to 0 |
| End wall height over the pavement (to the coping's foot `COPE_Y` -7.47) | 1.35 | 5.709 |
| Coping in code: y -7.47 to -7.38, z -34.65 to -33.94, x -4.95 to -1.20 | 0.09 thick, 0.06 proud | 0.381 thick, 0.254 proud, local x -9.938 to 5.920 |
| Culvert centre `MOUTH` (-2.6, -8.47, -34) | 0.35 over the pavement | local y 1.480 |
| Culvert radius `PIPE_R` / the wall's hole (`PIPE_R` + 0.02) | 0.55 / 0.57 | 2.326 / 2.410 |
| Culvert floor (centre - `PIPE_R`) | -9.02 | local y -0.846 |
| The pipe's middle line at z -34.6 (the wall's back), Catmull-Rom of `PIPE` | y -8.454 | 0.068 above the mouth's centre |

### The camera (take.ts: `lateCamera`; set.ts: `FOV` 38 vertical, aspect 1.6)

At 19 to 21 s the flight's camera has handed over (`LATE_CAM` 13.4 + 1 s) and the bank is 0
(`land` is 1), so the camera is `lateCamera(t)` exactly. Near 0.05, far 140 (town units).

| t | Eye (town) | Target (town) | Eye (local m) | Target (local m) | Frame bottom meets the road at |
|---|---|---|---|---|---|
| 19 s | (-2.5674, -8.5159, -27.9364) | (-2.5984, -8.8453, -29.9997) | (0.138, 1.286, 25.642) | (0.007, -0.107, 16.917) | z 22.9 m |
| 20 s | (-2.6037, -8.5683, -29.3503) | (-2.6000, -8.8558, -31.6089) | (-0.016, 1.064, 19.663) | (0.000, -0.151, 10.112) | z 17.2 m |
| 21 s | (-2.6000, -8.6213, -31.0308) | (-2.6000, -8.8622, -33.5201) | (0.000, 0.840, 12.556) | (0.000, -0.178, 2.029) | z 10.3 m |

Field of view: 38 degrees vertical, 57.8 degrees horizontal (aspect 1.6), at all three times.

So the kit build runs from the wall (z 0) to z 24.0 m: the frame's bottom at 19 s meets the road at
22.9 m, plus about a metre of margin. The nearest any eye comes to the build is the right kerb's
top edge at 21 s: 1.48 m aside and 0.84 m below the eye, about 1.7 m. The farthest is the
coping's far left corner from the 19 s eye, 31.2 m.

## 3. What the scale means

At 2.0 m a door, the channel is 2.96 m wide and its water 0.34 m under the pavement, and the
culvert is 4.65 m across. That is a stone-lined town lade running into a large round culvert in a
5.7 m retaining wall, not a kerb gutter. The boat (0.5 units) is 2.1 m long.

## 4. Real parts, looked up (sources)

The links come from web search summaries; not every page was opened in full. "Choice" means no
source: a modelling choice.

| Part | Real size | Used | Source |
|---|---|---|---|
| Stone road kerb | 150 x 300 mm section, natural stone (Edinburgh standard detail) | Pavement side: 200 wide x 300 deep on edge, its face flush with the lip's. Road side: 200 x 156 laid flat. Lengths 0.45 to 1.05 m, each settled and worn on its own | [Edinburgh detail 11002, natural stone road kerb 150 x 300](https://www.edinburgh.gov.uk/downloads/file/24422/11002-natural-stone-road-kerb-150-x-300mm); [granite kerbs 300 x 150 x 600 to 1200](https://www.cedstone.co.uk/landscape/product-range/natural-stone/steps-edging-kerbs-and-tactile/kerbs) |
| Granite setts | 100 x 100 x 100, 200 x 100 x 100 mm; BS EN 1342 tolerance +-15 mm on plan | One row along the road-side kerb, 140 wide x 131 deep x 200 to 250 long (old Scottish setts are larger than the modern cube) | [CED cropped setts](https://www.cedstone.co.uk/landscape/product-range/cropped-setts-medium-grey-granite); [London Stone setts](https://londonstone.co.uk/stone-paving/silver-grey-handcut) |
| Sandstone / Caithness flags | 900 x 600, 750 x 600, 600 x 600 mm at 63 mm; natural flags 20 to 80 mm | The pavement is one slab; its flags are the paint-kit picture (slot Flags) | [Aggregate Industries Courtstone](https://www.aggregate.com/products-and-services/commercial-landscaping/flag-paving/courtstone); [CED Caithness paving](https://cedstone.co.uk/landscape/product-range/natural-stone/paving/british-isles/caithness-paving) |
| Arch ring (voussoirs) | span / ring thickness under about 20 for a semicircle; ring stones 1 to 2 ft wide, 1 to 3 ft into the wall | Ring 0.55 m deep (span 4.65 / 0.55 = 8.5), 33 voussoirs 0.44 m wide at the soffit, 0.6 m into the wall; keystone 1.5 times as wide, 60 mm proud | [APTI Practice Point 22](https://www.apti.org/assets/Publications/PracticePoints/Practice%20Point%2022.pdf); [Building Construction, Construction of Arches](https://chestofbooks.com/architecture/Building-Construction-V2/Construction-Of-Arches.html) |
| Culvert barrel | (no source read) | Three rings of 33 stones, 0.55 m thick, each ring 0.64 m long, joints staggered half a stone | Choice |
| Channel walls and lip | (no source read) | One course of 0.31 m stones, 0.4 m deep, 0.9 to 1.4 m long; a 150 mm lip stone on it, 25 mm over the water | Choice |
| Coping | (no source read) | 0.381 m thick (the code's), 0.9 m deep, 0.254 m proud (the code's), stones 0.8 to 1.2 m long | Code sizes; lengths a choice |
| Plinth course | (no source read) | 0.45 m over the ground, 60 mm proud, stones 0.8 to 1.3 m | Choice |
| Road camber | (no source read) | Parabolic crown, 50 mm over the edges | Choice |
| Pavement crossfall | (no source read) | Rises 1 in 80 from the kerb to the houses | Choice |
| Joints | (no source read) | 5 to 8 mm between stones; stones vary by up to 2 to 3 mm in height and line (seed 2026) | Choice |

### Part 2: the house fronts (pack `lane_fronts`)

Measured from the code (`houses.ts` `laneFaces`, `props.ts` `propPlan`, read with Node from `dist/`),
in local metres:

| What | Code | Local metres |
|---|---|---|
| House 125 (right, brick): street face x -1.8760, ends z -30.581 to -32.367 | | face x 3.060, z 6.906 to 14.458 |
| House 125: door bay (kind 0), window bay (kind 4), downpipe | z -31.867, -31.081, -31.474 | z 9.020, 12.343, 10.681 |
| House 125: string course top | y -8.0493 | 3.26 over the pavement |
| House 125: ground window (`GROUND_OPENINGS.window` 0.14 x 0.2 local, sill 0.13 local over the datum) | | 1.04 x 1.48 m, sill at 0.963 m |
| House 125: name plate (`plan.plate`) | datum + 0.47, z0 - 0.12 | 2.0 m up, z 13.951 |
| House 135 (left, stone): lane face x -4.3249, near end z -33.4155 | | face x -7.294, near end z 2.472, 6.8 m deep |
| House 135: door bay, string course top, lantern L3 (`course + 0.045`) | z -33.866, y -8.137, y -8.092 | z 0.567 (built at 0.85, a pier off the end wall), 2.89 m, 3.08 m |
| Bin B3 (`binAgainst(h135, 0.27)`) | z -33.596 | z 1.708 (built at 1.85, clear of the step) |
| The 20 s frame's top on the faces (worked out with three.js) | | house 125: 3.7 m at its far end, 4.56 m at 19 s; house 135: 5.15 m, 5.79 m at 19 s |

Real parts, looked up (web search summaries; not every page opened in full):

| Part | Real size | Used | Source |
|---|---|---|---|
| Wheelie bin, 240 litre | 580 +-5 wide, 740 deep at most, 1100 high at most; 1079 x 583 x 737; 107 x 58 x 74 cm | 580 wide, 740 deep with lid, 1055 high; 200 mm wheels | [Test Valley bin specifications](https://testvalley.gov.uk/wasteandrecycling/bin-specifications); [Runnymede](https://www.runnymede.gov.uk/downloads/file/2965/wheelie-bin-specifications); [Croydon](https://www.croydon.gov.uk/sites/default/files/2023-03/croydon-council-bin-size-and-measurements.pdf) |
| Cast-iron downpipe | 63, 75 or 100 mm round; fixed at 1.83 m centres through eared sockets; eared lengths 1.83 m | 100 mm, sockets 116 mm, lengths 1.83 m, two 40 mm ears at each socket, back 65 mm off the wall; a 45 degree shoe | [Camden guidance](https://camdocs.camden.gov.uk/CMWebDrawer/Record/6352795/file/document); [NBS Classical rainwater system](https://source.thenbs.com/en/gb/product/classical-rainwater-gutter-downpipe-system/iGEvLries5KbpkQwadjM2F/fKgSWKpVdeBeKddS8x4pZx) |
| Brick | 215 x 102.5 x 65 mm, 10 mm joints, 75 mm a course | The paint-kit picture's job (slot Brick); the wall is one body | [Designing Buildings: brick sizes](https://www.designingbuildings.co.uk/wiki/Brick_sizes) |
| Wall lantern | small Victorian lanterns 255 to 391 mm tall, 215 to 230 mm wide, 240 to 330 mm projection; mounting bracket 216 x 89 mm | plate 216 x 90, arm 0.33 m out, glass box 0.23 m tall, 110 to 160 mm across | [English Lampposts, top-fix lantern](https://www.englishlampposts.co.uk/polished-brass-top-fix-victorian-wall-lantern.html); [English Lampposts, textured glass](https://www.englishlampposts.co.uk/victorian-wall-lantern-with-textured-glass.html) |
| Street name plate | 150 mm (one line) to 225 mm (two lines) tall, 12.5 mm black border | 750 x 200 x 10 mm, a 12.5 mm border 4 mm proud, blank | [External Works Index, die-pressed nameplates](https://www.externalworksindex.co.uk/entry/147880/Street-Furnishings/Die-Pressed-Street-Nameplates-aluminium-street-sign-with-raised-lettering/) |
| Sash and case window | No sizes found; Victorian tenement windows may be two over two | The first room's sashes (`window_build.py`) at the code's opening, 2 over 2; case set 100 mm back | [Edinburgh, managing change: windows](https://democracy.edinburgh.gov.uk/documents/s48380/managing-change-new-windows.pdf); [Engine Shed](https://engineshed.scot/building-advice/building-components/sash-and-case-windows/) |
| Door, step, jambs, lintel, sill, plinth, course, quoins | No source read | Door 2.0 m (the scale) x 0.91 / 0.85 m, step 0.17 m, jambs 160 mm 40 mm proud, lintels 0.26 m, sill 150 mm 60 mm proud, plinth 0.45 m 50 mm proud, course 0.2 m 60 mm proud, quoins 0.3 m courses 25 mm proud with 450 / 250 mm legs, walls 0.6 m | Choice |
