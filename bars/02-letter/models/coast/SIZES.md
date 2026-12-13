# The coast: one real scale, and the sizes behind the kit cottage

This file holds the numbers the kit coast must match, read from the built code in `dist/` with Node (not by eye),
and the real sizes the kit build uses, with their sources. Pack `coast_cottage` (the cottage and its quay) is
built from it; pack `coast_bank` (the brook's edges) will use the same frame.

## 1. The scale

`route.ts` `DOOR` is `{ x: 5, z: -80.5, w: 2.1, h: 4.6, gap: 0.12 }` (coast units). The coast's own note says
the door is life size, 0.9 m by 2.0 m.

- From the height: 4.6 / 2.0 = **2.3 units a metre**. This is the scale used here.
- From the width: 2.1 / 0.9 = 2.333. So at 2.3 the door is 0.913 m wide (a common door leaf; 0.9 m was a round
  number).
- The room behind the door (`route.ts` `DESK`, take.ts `K`) uses 2.316 units a metre (the letter's 0.2159 m).
  At 2.316 the door would be 1.986 m. The difference is 0.7%; the coast keeps 2.3.

So **units_per_metre = 2.3** and one unit is 0.4348 m.

## 2. The frame

The kit pieces are built in metres and turned into coast units once, by 2.3, as the lane's builds do. The
piece frame has its origin at **(DOOR.x, SILL, DOOR.z) = (5, -10.25, -80.5)**: the middle of the door, on its
outer face, at the doorstep's level. Axes are the coast's own (glTF): +x east (away from the brook), +y up, +z
inland (toward the cottage's back). The cottage's front faces -z, the sea. The page adds the piece with that
translation only.

Local metres = (coast - origin) / 2.3.

## 3. The code coast, measured

| What | Code (coast units) | Local metres |
|---|---|---|
| Cottage footprint `HOUSE` x 1 to 15, z -80.5 to -73.5 | 14 x 7 | x -1.739 to 4.348, z 0 to 3.043 (6.087 x 3.043 m) |
| Eaves (`HOUSE.eaves` 7 over SILL) | y -3.25 | 3.043 over the doorstep |
| Code roof: `gable(half 7, rise 4.2, over 0.5, thick 0.25)` | ridge along z, gables to the sea and the land | ridge 4.870 m over the doorstep; pitch 31 degrees; overhang 0.217 m |
| Code chimney: x 11.8 to 13.0, z -75.7 to -74.5, 5.4 tall | on the east slope near the back | x 2.957 to 3.478, z 2.087 to 2.609, top 5.391 m |
| Code wall thickness `T_` | 0.4 | 0.174 m |
| Door opening (`DOOR`) x 3.95 to 6.05, y SILL to SILL + 4.6 | 2.1 x 4.6 | x -0.4565 to 0.4565, y 0 to 2.000 |
| Door leaf: from the gap to the head | SILL + 0.12 to SILL + 4.6 | y 0.0522 to 2.000 |
| **Gap under the door** (`DOOR.gap`) | 0.12 | **y 0 to 0.0522 (52 mm), open** |
| Door's outer face (`DOOR.z`) | z -80.5 | z 0 |
| **Doorstep, quay top, room floor** (`SILL`) | y -10.25 | **y 0** |
| Front windows (`WIN`): x 1.6, 9.6, 12.4, each 1.8 wide, y 2.2 to 4.8 over SILL | 1.8 x 2.6 | x -1.478 to -0.696, 2.000 to 2.783, 3.217 to 3.991; y 0.957 to 2.087 (0.783 x 1.130 m) |
| Quay block: x 0.4 to 15.6, y -12.5 to SILL, z -82.6 to -73.1 | 15.2 x 2.25 x 9.5 | x -2.000 to 4.609, y -0.978 to 0, z -0.913 to 3.217 |
| Sea and brook rest level `SEA_Y` | -10.6 | y -0.152 (the quay top stands 152 mm over still water) |
| Brook water (`water.ts` `BROOK`): x -5.3 to 0.1, z -41 to -77.2 | 5.4 wide | x -4.478 to -2.130 (2.348 m wide), z 17.174 to 1.435 |
| Brook's middle `LANE_X` | -2.6 | x -3.304 |
| Culvert outlet `OUTLET` (-2.6, -10.15, -41), `PIPE_R` 0.55 | | (-3.304, 0.043, 17.174), radius 0.239 m |
| Porch lamp (code, a point light) | (6.65, -6.25, -81.1) | (0.717, 1.739, -0.261) |

The quay's top is the letter's road: the letter comes out of the sea onto it at 35.95 s (coast (4.95, -10.2,
-82.45), local (-0.022, 0.022, -0.848)) and lies on the doorstep from 36.4 s at y -10.24 to -10.245 (local 2 to
4 mm over SILL), sliding to the door. So the coping's top, the paving and the threshold along x 0 lie at y 0 or a
few mm under it (wear), never over it.

### The camera (route.ts `lateCamera`; set.ts `FOV` 38 vertical, aspect 1.6; coast near 0.05, far 140)

After 14.4 s the take's camera is `lateCamera(t)` exactly (take.ts: the bank is 0 once `land` is 1). The coast is
drawn from about 24 s (through the culvert) until 38.84 s, when the eye passes `DOOR.z - 0.04` (take.ts
`inRoom`). Read with Node from `dist/`:

| t | Eye (coast) | Target (coast) | Eye (local m) | Target (local m) |
|---|---|---|---|---|
| 25 s | (-2.6000, -10.1500, -41.4000) | (-2.6000, -10.3500, -44.0000) | (-3.304, 0.043, 17.000) | (-3.304, -0.043, 15.870) |
| 26 s | (-2.6000, -10.0500, -44.6000) | (-2.6000, -10.4500, -48.0000) | (-3.304, 0.087, 15.609) | (-3.304, -0.087, 14.130) |
| 27 s | (-2.5363, -9.9744, -48.9600) | (-2.5926, -10.4263, -53.3704) | (-3.277, 0.120, 13.713) | (-3.301, -0.077, 11.795) |
| 28 s | (-2.4551, -9.9426, -54.3663) | (-2.6169, -10.3671, -59.9959) | (-3.241, 0.134, 11.362) | (-3.312, -0.051, 8.915) |
| 30 s | (-2.5610, -9.9563, -68.1558) | (-2.8998, -10.3116, -77.9640) | (-3.287, 0.128, 5.367) | (-3.435, -0.027, 1.103) |
| 32 s | (-1.9416, -9.6502, -79.8494) | (-2.7001, -10.2130, -89.4714) | (-3.018, 0.261, 0.283) | (-3.348, 0.016, -3.901) |
| 34 s | (3.6250, -9.2813, -90.2250) | (3.7521, -9.8479, -83.0875) | (-0.598, 0.421, -4.228) | (-0.543, 0.175, -1.125) |
| 35.5 s | (4.6000, -9.7000, -86.5000) | (5.0000, -10.1000, -81.5000) | (-0.174, 0.239, -2.609) | (0.000, 0.065, -0.435) |
| 37 s | (4.9681, -9.8399, -83.2368) | (5.0000, -10.2182, -80.7125) | (-0.014, 0.178, -1.190) | (0.000, 0.014, -0.092) |
| 38 s | (5.0039, -10.0590, -81.8584) | (5.0000, -10.2018, -79.6297) | (0.002, 0.083, -0.591) | (0.000, 0.021, 0.378) |
| 38.8 s | (5.0000, -10.1900, -80.6000) | (5.0000, -10.1900, -78.0000) | (0.000, 0.026, -0.043) | (0.000, 0.026, 1.087) |

Field of view: 38 degrees vertical, 57.8 degrees horizontal, at every time.

What this means for the build:

- 25 to 28 s: the eye is 11 to 17 m inland of the cottage, low over the brook, west of it. It sees the back
  wall (+z face) and the west gable.
- 30 to 32 s: the eye passes the brook's mouth, 1.3 to 3.3 m west of the quay, and turns to the sea. It sees
  the west gable and the front's west corner.
- 34 to 35.5 s: the eye is 2.6 to 4.2 m in front of the cottage. It sees the whole front.
- 36.5 to 38.84 s: the eye runs in along x 0, 0.18 m to 0.026 m over the quay, to 43 mm from the door. It skims
  the coping, the paving and the threshold and ends at the gap under the door. **The nearest any eye comes to the
  kit is 26 mm (the threshold under the 38.8 s eye).** The pieces are split by how close the eye comes (section 5).

## 4. Real parts, looked up (sources)

The links come from web search summaries; not every page was opened in full. "Choice" means no source gave a
number: a modelling choice.

| Part | Real size | Used | Source |
|---|---|---|---|
| Random rubble wall | Scottish vernacular walls thick, up to about 1 m; Manx rubble walls 450 to over 600 mm | 0.60 m walls, exposed random rubble with lime joints (the paint-kit Rubble picture) | [Scottish Vernacular (Wikipedia)](https://en.wikipedia.com/wiki/Scottish_Vernacular); [Traditional materials on the Isle of Man](https://www.designingbuildings.co.uk/wiki/Traditional_construction_materials_on_the_Isle_of_Man) |
| Dressed quoins and margins | "Rubble quoins; long and short surrounds to openings" (an HES listing) | Quoins long and short, 0.30 m courses, legs 0.40 / 0.22 m, 25 mm proud; door and window margins 0.16 to 0.22 m wide, flush | [HES listed building LB193](https://portal.historicenvironment.scot/designation/LB193) |
| Roof pitch | Scottish slate roofs about 40 degrees | 40 degrees, ridge along the long side (eaves to the sea and the land) | [Understanding pitched roofs](https://www.designingbuildings.co.uk/wiki/Understanding_pitched_roofs) |
| Slates | Random sizes laid in diminishing courses, largest at the eaves; double lapped on sarking; headlap 50 to 75 mm | Eaves: an under-eaves course and two full courses of real slates, 0.42 to 0.46 m long, 0.20 to 0.32 m wide, 8 mm, 65 mm headlap, 60 mm over the wall face; the field above is one surface with the paint-kit Slate picture | [Repairing Scottish Slate Roofs (Building Conservation)](https://www.buildingconservation.com/articles/scottish-slate-roofs/scottish-slate-roofs.htm); [Understanding pitched roofs](https://www.designingbuildings.co.uk/wiki/Understanding_pitched_roofs) |
| Ridge | Lead over a timber roll, zinc, or terracotta or stone | Stone ridge pieces 0.6 to 0.8 m long, 0.16 m legs | [Repairing Scottish Slate Roofs](https://www.buildingconservation.com/articles/scottish-slate-roofs/scottish-slate-roofs.htm) |
| Skews | Skew copes with a margin over the wall and a drip; a skew putt at the foot | Copes 0.68 m wide (the wall and a 40 mm drip each side), 0.15 m thick, 0.55 to 0.8 m long; a putt block at each foot | [Understanding pitched roofs](https://www.designingbuildings.co.uk/wiki/Understanding_pitched_roofs) |
| Chimney | Finished with a slate or flag drip course (source); a stack on each gable is a choice, no source read | A stack on each gable straddling the ridge, 0.60 x 0.80 m, a cope stone with a drip | [Understanding pitched roofs](https://www.designingbuildings.co.uk/wiki/Understanding_pitched_roofs) |
| Chimney pots | Roll-top clay pots 450 or 600 mm tall, 280 mm across | Two on the east stack, one on the west: 450 mm, 280 mm across with a roll top | [MKM roll-top pot 450 mm](https://mkm.com/product/terracotta-chimney-pot-plain-roll-top-red-450mm-b003300); [Forterra cannon head 600 mm](https://www.roofingoutlet.co.uk/products/redbank-red-cannon-head-chimney-pot-600mm) |
| Gutter | Cast-iron half round, 115 mm the common size, to a 65 or 75 mm downpipe, in 1.83 m lengths | 115 mm half round, 3 mm thick with a bead, on drive-in brackets about 0.9 m apart (choice); 75 mm downpipes | [Rainclear 115 mm half round](https://www.rainclear.co.uk/115mm-4-half-round-cast-iron-gutter-1-83m-length-black.html); [Camden guidance](https://camdocs.camden.gov.uk/CMWebDrawer/Record/6352795/file/document) |
| Plank door | Ledged and braced doors 25 to 32 mm thick, often random board widths | Boards 25 mm, 0.12 to 0.17 m wide with V joints, three ledges and two braces 25 mm on the inside, a thumb latch and strap hinges | [Early Timber Doors (Building Conservation)](https://buildingconservation.com/articles/early-timber-doors/early-timber-doors.htm) |
| Quay | Quay faces of large dressed blocks (one Scottish harbour: 1.5 x 0.9 x 0.6 m) capped with granite coping; pier skins round a rubble core | Face blocks 0.9 to 1.5 m long, 0.36 m courses; copings 0.30 m thick, 0.9 to 1.3 m long, 0.5 m deep at the front and 0.17 m on the sides; a rubble core | [HR Wallingford, vertical breakwaters in the UK](https://eprints.hrwallingford.com/716/1/HRPP425_Historical_experience_of_vertical_breakwaters_in_the_United_Kingdom.pdf); [Buildings of Ireland, City Quay](https://www.buildingsofireland.ie/buildings-search/building/50020258/city-quay-dublin-2-dublin) |
| Windows | No size found for a cottage sash | The code's three front openings (0.78 x 1.13 m) and one small back window 0.55 x 0.75 m; sash and case 2 over 2, as the lane (window_build.py); stone sills 60 mm proud | Choice |
| Back and gables | No source read on what a shore cottage carries there | A small back window (a closet or kitchen light); both gables blank under their stacks | Choice |
| Footing | No source read | A rough footing course 0.25 m over the quay, 60 mm proud | Choice |

## 5. What the kit changes, and why

- **The front wall's face stands 0.15 m in front of the code's** (z -0.15, not 0), so the door sits in a real
  0.15 m reveal. The door's outer face, its opening, the gap under it and the doorstep stay exactly where the
  code has them. The other three faces are the code's footprint.
- **The roof turns:** the code's ridge ran from the sea to the land, so its gables faced the sea. A shore
  cottage of this kind has its long side to the sea and its gables at the ends, so the kit's ridge runs east to
  west at 40 degrees (ridge about 4.6 m over the doorstep, against the code's 4.87 m).
- **The quay keeps the code's block** (x -2.0 to 4.609, z -0.913 to 3.217, down to y -0.978). Its top is the
  coping and the paving at y 0.
- **Four pieces, by how close the eye comes** (the gate's `detail` check facets every curve of a piece for its
  nearest eye, measured by the build on every eye from 24.5 s to 38.83 s):

  | Piece | What it holds | Nearest eye | Rests on |
  |---|---|---|---|
  | `Quay` | rubble core (to y -0.30), face blocks, copings 0.30 m thick | 63 mm, over a front coping at 38.25 s | (the layout) |
  | `Step` | a 50 mm bed course on the core, the paving round the cottage, the threshold | 25 mm, over the threshold at 38.83 s | `Quay` |
  | `Cottage` | walls, dressings, windows, roof, stacks, rainwater | 0.43 m, the front wall at 38.83 s | `Step` |
  | `Door` | leaf, frame, hinges, latch | 33 mm, the leaf's foot at 38.83 s | `Cottage` |

  Why this chain: the gate's `clearance` check counts two pieces as joined only when one rests directly on the
  other, and a piece rests on one host. So pieces that touch must be host and guest. The cottage stands on the
  step, never on the quay: the side copings are 0.17 m wide (not the 0.196 m the code's block leaves), so they
  stand 31 mm off the gables' footing, and the face blocks stop 50 mm under the footing's foot. The door's frame
  stands on the wall beside the threshold, 31.5 mm clear of it.

## 6. The brook's edges and the outlet's head (pack `coast_bank`)

Pack `coast_bank` is built after `coast_cottage` and adds three pieces to the layout `coast`. Its piece frame has
its origin at **coast (LANE_X, 0, OUTLET.z) = (-2.6, 0, -41)**: the brook's middle line at the culvert's plane, at
coast height 0, so each root sits on the floor the kit's sheet needs. Local metres = (coast - origin) / 2.3, axes
as section 2.

### What the code coast has there (read from `scene/coast.ts`, `route.ts` and `water.ts`)

| What | Code (coast units) | What it means for the build |
|---|---|---|
| `ground(x, z)` | bed -10.85 within 2.0 of LANE_X, a smoothstep up to about -9.6 (plus a slow wobble of up to 0.2) at 4.0 off | the brook's bank is a smooth slope 0.87 m across and 0.43 to 0.54 m tall, steepest (about 40 degrees) at 3.0 off |
| The waterline | ground() meets SEA_Y (-10.6) at **2.58 off** LANE_X | stones are bedded from 2.12 to 2.76 off |
| The page's ground mesh | `PlaneGeometry(90, 70, 180, 140)`: `shoreGround()` (ground() plus the beach's wander past z -70, kitcoast.ts) at a 0.5-unit grid, flat in each triangle | it stands up to 0.048 units (21 mm) over the land, measured on the bank; every foot is buried under the lower of the two, every shown surface stands over the higher |
| Where the height field turns into the beach | z -70 (the `shore` blend) | the banks are built from z -41.1 to the brook's mouth (z -78.6 west, -78.2 east); from about z -66 each lowers into a shingle spit |
| The bank face | a flat face 6.4 x 1.75 at z -41 with a round hole of PIPE_R + 0.02, and a box on top behind the plane | replaced by the head wall; its back stays exactly on z -41 |
| `OUTLET`, `PIPE_R` | (-2.6, -10.15, -41), 0.55 | the bore is 0.60 (PIPE_R + 0.05, 22 mm clear of the pipe) |
| The brook's water (`BROOK`) | x -5.3 to 0.1, from z -41 to -77.2 | stones stand in its edges; nothing stands within 2.06 of LANE_X (the boat's water) |
| The boat (`lateLetter`) | its curve through the LETTER keys from 28 s to 37.2 s | every bank stone keeps 0.75 units from its path in plan (29.4 to 36.4 s), every quay-toe stone 0.95 |

The take's eye runs down the brook's middle from 24.5 s to 30 s, 0.1 to 0.3 m over the water (section 3), so it
passes every metre of both banks at about 1 m. Building a shorter stretch would not lower that distance; the whole
stretch the height field holds as a bank is built.

### Real parts, looked up (sources)

| Part | Real size | Used | Source |
|---|---|---|---|
| Cobbles and boulders | Udden-Wentworth: cobbles 64 to 256 mm, boulders over 256 mm (ISO 14688-1: 63 to 200 and 200 to 630 mm) | at the toe: pebbles 25 to 60 mm (44 in 100), cobbles 60 to 160 mm (40), large cobbles 160 to 280 mm (13), boulders 0.28 to 0.42 m (3); on the spit mostly pebbles; flattened (height 0.45 to 0.8 of length); some cut over their widest level, so only a low dome shows | [Cobble (geology)](https://en.wikipedia.org/wiki/Cobble_(geology)); [Grain size](https://en.wikipedia.org/wiki/Grain_size) |
| The eroded bank | The flow scours the toe, which steepens the bank or leaves an overhang of soil held by roots; the overhang falls under its own weight; slumped blocks and spilled soil then lie at the toe and shield it; in low-flow streams seepage from the bank also cuts layers out | the brow wanders 0.25 m either way along the bank; in some stretches it is cut, an overhang 2 to 5 cm deep over a soil face 7 to 12 cm tall, in others the turf drapes down the slope; under the face the soil spills down to the water and under it; the waterline wanders 0.1 m either way | [Bank erosion](https://en.wikipedia.org/wiki/Bank_erosion); [River bank failure](https://en.wikipedia.org/wiki/River_bank_failure); [DBCA, river bank erosion fact sheet](https://library.dbca.wa.gov.au/FullTextFiles/070498.pdf); [USDA ARS, streambank seepage](https://agresearchmag.ars.usda.gov/2011/feb/streambanks) |
| Turf | Over 20 per cent of pasture roots lie in the top 5 cm; turf grass roots reach 10 to 15 cm, short next to woody roots | the turf rolls over the brow; its seam with the soil runs 0.11 m into the bank, out of sight | [CSIRO, pasture root distribution](https://www.publish.csiro.au/AN/EA04276); [NC State Extension, backyard stream repair](https://content.ces.ncsu.edu/options-for-backyard-stream-repair) |
| Roots | Fine herbaceous roots under 0.5 mm, larger roots resist erosion at the toe | fine roots 2.4 to 4.4 mm thick, up to 0.15 m long, hanging from the soil under each overhang (thicker than real hair roots, so they read at 1 m) | [Virginia Tech, riparian roots dissertation](https://vtechworks.lib.vt.edu/server/api/core/bitstreams/a9c26cd5-3487-458f-a8c2-fa98f77117bb/content) |
| Clods | No size found | clods 30 to 80 mm on the spill below the cut stretches | Choice |
| The spit | A spit is a low ridge of sand or shingle built out from the shore by the water | each bank lowers into a shingle tongue from about 4 m before the mouth; its crest stands 5 cm over the water at first and falls under it at the tip; its water side slopes about 15 degrees | [Spit (landform)](https://en.wikipedia.org/wiki/Spit_(landform)) (not opened) |
| Quay toe | A toe of rock at the foot of a breakwater or wall holds the armour and guards it against scour; toe stone size follows the waves and the water's depth | angular quarried blocks 0.4 to 1.0 m long, flat-faced, most edges worn back by a 45 degree bevel and most corners knocked off (the top's edges worn less, so each keeps a broad top), a fifth of each under the sea bed, their tops 8 to 18 cm over the still water; one row along the sea face and both ends, 43 mm or more off the quay, none on the sea face where the letter climbs out (x 3.1 to 5.6) | [CIRIA/CUR Rock Manual, chapter 6](https://kennisbank-waterbouw.tudelft.nl/DesignCodes/rockmanual/chapter%206.pdf); [Rock toe stability of rubble mound breakwaters (TU Delft)](https://repository.tudelft.nl/record/uuid:de0abac3-1464-4f83-bb2c-e4cb08854cf2) |
| Arch ring | For a semicircular ring the span to ring thickness stays under 20 | 13 voussoirs 0.15 m deep on the face over a 0.52 m bore (ratio 3.5), 0.25 m into the wall, joints 8 mm | [APTI Practice Point 22](https://www.apti.org/assets/Publications/PracticePoints/Practice%20Point%2022.pdf) |
| Joints | An arch's joints are mortared | lime mortar fills every joint from the bore to the ring's back, its face struck 3 mm back, its lip rounded as the stones' 12 mm lip | Choice (an open joint lets light through) |
| Head wall | No dimension of a masonry culvert headwall was found (the US standard drawings found are concrete) | rubble 0.45 m thick (the cottage's walls are 0.60 m), 3.13 m wide, from under the bed to 0.12 m over the ring; a choice | [FHWA standard 601 (concrete headwalls)](https://highways.dot.gov/federal-lands/std-drawings/Std601.pdf) |
| Coping | as the quay's copings (section 4), smaller | four stones 0.12 m thick, 40 mm over the face and the ends with a 10 mm drip, flush with the back plane | Choice |

The links come from web search summaries; not every page was opened in full.

### The pieces

| Piece | What it holds | Nearest eye | Triangles | Rests on |
|---|---|---|---|---|
| `Outlet` | the rubble head wall, 13 voussoirs, 13 mortar joints, four copings | 0.258 m (the bore, as the eye leaves the pipe at 25 s) | 14,636 | (the land) |
| `BankWest` | the turf and the soil (two sweeps), 38 stones, 2 clods, 11 roots | 0.910 m (the soil) | 136,058 | (the land) |
| `BankEast` | the turf and the soil, 30 stones (a few along the quay's west foot), 12 roots | 0.907 m (the soil) | 104,196 | (the land) |
| `QuayToe` | ten angular blocks, each cut from a cube by flat planes, along the quay's sea face and its two ends | 0.43 m (a block, as the eye rounds the quay) | 576 | (the sea bed) |

The two banks together carry 240,254 triangles. Roots hang from the turf's underside where the brow overhangs, each leaving it near square; stones and clods are bedded in the soil (held by it, not resting on it), and a stone that would straddle the soil's edge and the land is not placed.

Every part that lies on the land (the head wall, the turf, the soil, a stone in the water, each toe stone) is an anchor
(`measured.hosts`): the land is the page's height field, not a kit piece. The voussoirs, mortar and copings sit on the
wall; a stone, clod or root on the bank's soil names the soil as its host.

How the banks are built (coast_bank_build.py): each bank is two sweeps along the brook, one section every 1.5 to
45 cm. A section is eleven control points (the field, the brow, the nose, the cut face's foot, the spill, the waterline,
the bed) joined by one smooth curve, its points closer where it bends, so every facet is as fine as the bank's nearest
eye needs and no finer; the sections are closer where the curve bends or twists from one to the next. The turf takes
the curve from the field to the nose's foot, the soil the rest. Their buried sides run straight down, level, or along
one seam (0.25 units into the bank at 70 degrees), so every buried strip is flat. Where a surface must show it stands at
least 8 mm over the higher of the land and the page's drawn grid (the grid stands up to 0.048 units over the land on
the bank's bends).

Every piece keeps at least 0.08 units (35 mm) from the others: the banks start 0.10 units in front of the head wall's
face; the east spit keeps off the quay's west face (x 0.4) by 0.12; each toe stone keeps 0.10 off the quay. No stone
comes within 0.75 units of the letter's path (route.ts lateLetter, 29.4 to 36.4 s), and nothing stands within 2.06 of
the brook's middle (the boat's water).

