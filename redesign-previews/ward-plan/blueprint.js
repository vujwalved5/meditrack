/* ============================================================
   MediTrack — Ward Plan Architectural Blueprint
   Single decoupled data source defining walls, door gaps,
   door swing arcs, corridors, lifts, stairs, nurses' stations,
   equipment stores, holding areas, ICU beds 1–8 with headwalls
   & privacy curtains, and orthogonal corridor walking graph.

   NOTE: Rooms marked `fixturePlaceholder: true` use simplified
   architectural plan symbols until the hospital's real floor
   plans replace these coordinates.
   ============================================================ */

(function () {
  const VIEWBOX = { w: 1400, h: 940 };

  // Ward bounding boxes for wing jump & mobile single-ward framing
  const WARDS = {
    'ICU':               { label: 'ICU',               x: 24,   y: 24,  w: 712, h: 408, pad: 16 },
    'Emergency':         { label: 'Emergency',         x: 844,  y: 24,  w: 532, h: 408, pad: 16 },
    'General Ward':      { label: 'General Ward',      x: 24,   y: 508, w: 382, h: 408, pad: 14 },
    'Operation Theatre': { label: 'Operation Theatre', x: 422,  y: 508, w: 350, h: 408, pad: 14 },
    'Maternity Ward':    { label: 'Maternity Ward',    x: 788,  y: 508, w: 344, h: 408, pad: 14 },
    'Radiology':         { label: 'Radiology',         x: 1148, y: 508, w: 228, h: 408, pad: 14 }
  };

  // Corridor floor polygons (distinct linoleum tone #D8D7CC / #0F1719)
  const CORRIDORS = [
    // Main central horizontal corridor
    { x: 24, y: 432, w: 1352, h: 76, label: 'Main corridor', lx: 790, ly: 474 },
    // North vertical core corridor between ICU & Emergency (leads to lifts/stairs)
    { x: 736, y: 24, w: 108, h: 408 },
    // ICU internal aisle between Beds 1–4 and Beds 5–8 — opens straight into north core corridor!
    { x: 24, y: 192, w: 712, h: 72 },
    // Emergency internal aisle
    { x: 854, y: 192, w: 512, h: 70 },
    // General Ward internal hallway
    { x: 34, y: 682, w: 362, h: 52 },
    // Operation Theatre internal hallway
    { x: 432, y: 682, w: 330, h: 52 },
    // Maternity internal hallway
    { x: 798, y: 682, w: 324, h: 52 },
    // Radiology internal hallway
    { x: 1158, y: 682, w: 208, h: 52 }
  ];

  // Architectural building core symbols (lifts & stairs in the north core)
  const LANDMARKS = [
    { kind: 'lift',   x: 750, y: 42,  w: 80, h: 66, label: 'Lift A' },
    { kind: 'lift',   x: 750, y: 118, w: 80, h: 66, label: 'Lift B' },
    { kind: 'stairs', x: 750, y: 200, w: 80, h: 108, label: 'Stairs' }
  ];

  // Rooms — ONLY real names from DEPT_ROOMS + Equipment Store
  // door: { side: 'bottom'|'top'|'left'|'right', pos: ratio(0..1), swing: 'in-left'|'in-right'|'out-left'|'out-right', w?: number }
  // bed: optional plan-view bed drawing inside the room
  // tokenBox: explicit safe dock rectangle below the label so text & tokens never overlap
  const ROOMS = [
    // ========================================================
    // HERO WARD: ICU (Beds 1–8 with headwalls & dashed curtains)
    // ========================================================
    {
      dept: 'ICU', room: 'Bed 1', x: 24, y: 24, w: 138, h: 168, isBed: true, headwall: 'top',
      curtainRight: true, door: { side: 'bottom', pos: 0.5, w: 34, open: true },
      labelPos: { x: 34, y: 54 }, tokenBox: { x: 32, y: 114, w: 122, h: 68 }, routeNode: 'icu_b1'
    },
    {
      dept: 'ICU', room: 'Bed 2', x: 162, y: 24, w: 138, h: 168, isBed: true, headwall: 'top',
      curtainRight: true, door: { side: 'bottom', pos: 0.5, w: 34, open: true },
      labelPos: { x: 172, y: 54 }, tokenBox: { x: 170, y: 114, w: 122, h: 68 }, routeNode: 'icu_b2'
    },
    {
      dept: 'ICU', room: 'Bed 3', x: 300, y: 24, w: 138, h: 168, isBed: true, headwall: 'top',
      curtainRight: true, door: { side: 'bottom', pos: 0.5, w: 34, open: true },
      labelPos: { x: 310, y: 54 }, tokenBox: { x: 308, y: 114, w: 122, h: 68 }, routeNode: 'icu_b3'
    },
    {
      dept: 'ICU', room: 'Bed 4', x: 438, y: 24, w: 138, h: 168, isBed: true, headwall: 'top',
      curtainRight: false, door: { side: 'bottom', pos: 0.5, w: 34, open: true },
      labelPos: { x: 448, y: 54 }, tokenBox: { x: 446, y: 114, w: 122, h: 68 }, routeNode: 'icu_b4'
    },
    {
      dept: 'ICU', room: 'Bed 5', x: 24, y: 264, w: 138, h: 168, isBed: true, headwall: 'bottom',
      curtainRight: true, door: { side: 'top', pos: 0.5, w: 34, open: true },
      labelPos: { x: 34, y: 282 }, tokenBox: { x: 32, y: 292, w: 122, h: 68 }, routeNode: 'icu_b5'
    },
    {
      dept: 'ICU', room: 'Bed 6', x: 162, y: 264, w: 138, h: 168, isBed: true, headwall: 'bottom',
      curtainRight: true, door: { side: 'top', pos: 0.5, w: 34, open: true },
      labelPos: { x: 172, y: 282 }, tokenBox: { x: 170, y: 292, w: 122, h: 68 }, routeNode: 'icu_b6'
    },
    {
      dept: 'ICU', room: 'Bed 7', x: 300, y: 264, w: 138, h: 168, isBed: true, headwall: 'bottom',
      curtainRight: true, door: { side: 'top', pos: 0.5, w: 34, open: true },
      labelPos: { x: 310, y: 282 }, tokenBox: { x: 308, y: 292, w: 122, h: 68 }, routeNode: 'icu_b7'
    },
    {
      dept: 'ICU', room: 'Bed 8', x: 438, y: 264, w: 138, h: 168, isBed: true, headwall: 'bottom',
      curtainRight: false, door: { side: 'top', pos: 0.5, w: 34, open: true },
      labelPos: { x: 448, y: 282 }, tokenBox: { x: 446, y: 292, w: 122, h: 68 }, routeNode: 'icu_b8'
    },
    // ICU support rooms (east end of ICU wing, cleanly clear of central aisle)
    {
      dept: 'ICU', room: 'Equipment Store', x: 576, y: 24, w: 160, h: 168, kind: 'store',
      door: { side: 'bottom', pos: 0.45, w: 34 },
      labelPos: { x: 586, y: 46 }, tokenBox: { x: 584, y: 82, w: 144, h: 98 }, routeNode: 'icu_store'
    },
    {
      dept: 'ICU', room: "Nurses' Station", x: 576, y: 264, w: 160, h: 86, kind: 'station',
      door: { side: 'top', pos: 0.45, w: 34, open: true },
      labelPos: { x: 586, y: 284 }, tokenBox: { x: 584, y: 300, w: 144, h: 42 }, routeNode: 'icu_station'
    },
    {
      dept: 'ICU', room: 'Other / Unspecified', x: 576, y: 350, w: 160, h: 82, kind: 'holding',
      door: { side: 'bottom', pos: 0.72, w: 28 },
      labelPos: { x: 586, y: 369 }, tokenBox: { x: 584, y: 384, w: 144, h: 42 }, routeNode: 'icu_hold'
    },

    // ========================================================
    // EMERGENCY (Bay 1–4, Resus Bay, Triage, Trauma Room, Store, Holding)
    // ========================================================
    {
      dept: 'Emergency', room: 'Resus Bay', x: 844, y: 24, w: 148, h: 168, kind: 'bay',
      fixture: 'trolley', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 36 },
      labelPos: { x: 854, y: 46 }, tokenBox: { x: 852, y: 86, w: 132, h: 96 }, routeNode: 'em_resus'
    },
    {
      dept: 'Emergency', room: 'Trauma Room', x: 992, y: 24, w: 164, h: 168, kind: 'bay',
      fixture: 'trolley', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.45, w: 36 },
      labelPos: { x: 1002, y: 46 }, tokenBox: { x: 1000, y: 86, w: 148, h: 96 }, routeNode: 'em_trauma'
    },
    {
      dept: 'Emergency', room: 'Triage', x: 1156, y: 24, w: 110, h: 168,
      fixture: 'desk', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 30 },
      labelPos: { x: 1166, y: 46 }, tokenBox: { x: 1162, y: 86, w: 98, h: 96 }, routeNode: 'em_triage'
    },
    {
      dept: 'Emergency', room: 'Equipment Store', x: 1266, y: 24, w: 110, h: 168, kind: 'store',
      door: { side: 'bottom', pos: 0.5, w: 30 },
      labelPos: { x: 1274, y: 44 }, tokenBox: { x: 1272, y: 86, w: 98, h: 96 }, routeNode: 'em_store'
    },
    {
      dept: 'Emergency', room: 'Bay 1', x: 844, y: 262, w: 106, h: 170, kind: 'bay',
      fixture: 'trolley', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 26 },
      labelPos: { x: 853, y: 284 }, tokenBox: { x: 850, y: 318, w: 94, h: 102 }, routeNode: 'em_b1'
    },
    {
      dept: 'Emergency', room: 'Bay 2', x: 950, y: 262, w: 106, h: 170, kind: 'bay',
      fixture: 'trolley', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 26 },
      labelPos: { x: 959, y: 284 }, tokenBox: { x: 956, y: 318, w: 94, h: 102 }, routeNode: 'em_b2'
    },
    {
      dept: 'Emergency', room: 'Bay 3', x: 1056, y: 262, w: 106, h: 170, kind: 'bay',
      fixture: 'trolley', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 26 },
      labelPos: { x: 1065, y: 284 }, tokenBox: { x: 1062, y: 318, w: 94, h: 102 }, routeNode: 'em_b3'
    },
    {
      dept: 'Emergency', room: 'Bay 4', x: 1162, y: 262, w: 104, h: 170, kind: 'bay',
      fixture: 'trolley', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 26 },
      labelPos: { x: 1171, y: 284 }, tokenBox: { x: 1168, y: 318, w: 92, h: 102 }, routeNode: 'em_b4'
    },
    {
      dept: 'Emergency', room: 'Other / Unspecified', x: 1266, y: 262, w: 110, h: 170, kind: 'holding',
      door: { side: 'top', pos: 0.76, w: 26 },
      labelPos: { x: 1274, y: 284 }, tokenBox: { x: 1272, y: 320, w: 98, h: 100 }, routeNode: 'em_hold'
    },

    // ========================================================
    // GENERAL WARD (Rooms 101–105, Corridor, Nurses' Station, Store, Holding)
    // ========================================================
    {
      dept: 'General Ward', room: 'Room 101', x: 24, y: 508, w: 128, h: 174,
      fixture: 'gw-bed', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 32 },
      labelPos: { x: 34, y: 530 }, tokenBox: { x: 32, y: 562, w: 112, h: 108 }, routeNode: 'gw_101'
    },
    {
      dept: 'General Ward', room: 'Room 102', x: 152, y: 508, w: 127, h: 174,
      fixture: 'gw-bed', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 32 },
      labelPos: { x: 162, y: 530 }, tokenBox: { x: 160, y: 562, w: 111, h: 108 }, routeNode: 'gw_102'
    },
    {
      dept: 'General Ward', room: 'Room 103', x: 279, y: 508, w: 127, h: 174,
      fixture: 'gw-bed', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 32 },
      labelPos: { x: 289, y: 530 }, tokenBox: { x: 287, y: 562, w: 111, h: 108 }, routeNode: 'gw_103'
    },
    // Real room "Corridor" inside General Ward internal hallway
    {
      dept: 'General Ward', room: 'Corridor', x: 24, y: 682, w: 382, h: 52, kind: 'corridor-room',
      labelPos: { x: 36, y: 713 }, tokenBox: { x: 156, y: 686, w: 238, h: 44 }, routeNode: 'gw_corr'
    },
    {
      dept: 'General Ward', room: 'Room 104', x: 24, y: 734, w: 108, h: 182,
      fixture: 'gw-bed', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 26 },
      labelPos: { x: 32, y: 758 }, tokenBox: { x: 30, y: 790, w: 96, h: 114 }, routeNode: 'gw_104'
    },
    {
      dept: 'General Ward', room: 'Room 105', x: 132, y: 734, w: 92, h: 182,
      fixture: 'gw-bed', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 24 },
      labelPos: { x: 140, y: 758 }, tokenBox: { x: 138, y: 790, w: 80, h: 114 }, routeNode: 'gw_105'
    },
    {
      dept: 'General Ward', room: "Nurses' Station", x: 224, y: 734, w: 92, h: 92, kind: 'station',
      door: { side: 'top', pos: 0.72, w: 24, open: true },
      labelPos: { x: 232, y: 753 }, tokenBox: { x: 228, y: 782, w: 84, h: 38 }, routeNode: 'gw_station'
    },
    {
      dept: 'General Ward', room: 'Equipment Store', x: 316, y: 734, w: 90, h: 92, kind: 'store',
      door: { side: 'top', pos: 0.72, w: 24 },
      labelPos: { x: 323, y: 751 }, tokenBox: { x: 320, y: 782, w: 82, h: 38 }, routeNode: 'gw_store'
    },
    {
      dept: 'General Ward', room: 'Other / Unspecified', x: 224, y: 826, w: 182, h: 90, kind: 'holding',
      door: { side: 'left', pos: 0.72, w: 24 },
      labelPos: { x: 234, y: 846 }, tokenBox: { x: 232, y: 866, w: 166, h: 44 }, routeNode: 'gw_hold'
    },

    // ========================================================
    // OPERATION THEATRE (Theatre 1–3, Recovery Room, Scrub Area, Store, Holding)
    // ========================================================
    {
      dept: 'Operation Theatre', room: 'Theatre 1', x: 422, y: 508, w: 118, h: 174,
      fixture: 'op-table', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 32 },
      labelPos: { x: 432, y: 530 }, tokenBox: { x: 428, y: 562, w: 106, h: 108 }, routeNode: 'ot_1'
    },
    {
      dept: 'Operation Theatre', room: 'Theatre 2', x: 540, y: 508, w: 116, h: 174,
      fixture: 'op-table', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 32 },
      labelPos: { x: 550, y: 530 }, tokenBox: { x: 546, y: 562, w: 104, h: 108 }, routeNode: 'ot_2'
    },
    {
      dept: 'Operation Theatre', room: 'Theatre 3', x: 656, y: 508, w: 116, h: 174,
      fixture: 'op-table', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 32 },
      labelPos: { x: 666, y: 530 }, tokenBox: { x: 662, y: 562, w: 104, h: 108 }, routeNode: 'ot_3'
    },
    {
      dept: 'Operation Theatre', room: 'Recovery Room', x: 422, y: 734, w: 124, h: 182,
      fixture: 'trolley', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 28 },
      labelPos: { x: 432, y: 758 }, tokenBox: { x: 428, y: 790, w: 112, h: 114 }, routeNode: 'ot_rec'
    },
    {
      dept: 'Operation Theatre', room: 'Scrub Area', x: 546, y: 734, w: 108, h: 182,
      fixture: 'scrub', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 26 },
      labelPos: { x: 556, y: 758 }, tokenBox: { x: 552, y: 790, w: 96, h: 114 }, routeNode: 'ot_scrub'
    },
    {
      dept: 'Operation Theatre', room: 'Equipment Store', x: 654, y: 734, w: 118, h: 92, kind: 'store',
      door: { side: 'top', pos: 0.72, w: 24 },
      labelPos: { x: 662, y: 754 }, tokenBox: { x: 660, y: 778, w: 106, h: 42 }, routeNode: 'ot_store'
    },
    {
      dept: 'Operation Theatre', room: 'Other / Unspecified', x: 654, y: 826, w: 118, h: 90, kind: 'holding',
      door: { side: 'left', pos: 0.82, w: 22 },
      labelPos: { x: 662, y: 846 }, tokenBox: { x: 660, y: 868, w: 106, h: 42 }, routeNode: 'ot_hold'
    },

    // ========================================================
    // MATERNITY WARD (Labour 1–2, Delivery 1–2, Post-natal Bay, NICU, Store, Holding)
    // ========================================================
    {
      dept: 'Maternity Ward', room: 'Labour Room 1', x: 788, y: 508, w: 116, h: 174,
      fixture: 'birthing-bed', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 30 },
      labelPos: { x: 797, y: 528 }, tokenBox: { x: 794, y: 562, w: 104, h: 108 }, routeNode: 'mw_l1'
    },
    {
      dept: 'Maternity Ward', room: 'Labour Room 2', x: 904, y: 508, w: 116, h: 174,
      fixture: 'birthing-bed', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 30 },
      labelPos: { x: 913, y: 528 }, tokenBox: { x: 910, y: 562, w: 104, h: 108 }, routeNode: 'mw_l2'
    },
    {
      dept: 'Maternity Ward', room: 'Post-natal Bay', x: 1020, y: 508, w: 112, h: 174,
      fixture: 'cot', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 30 },
      labelPos: { x: 1029, y: 528 }, tokenBox: { x: 1026, y: 562, w: 100, h: 108 }, routeNode: 'mw_pn'
    },
    {
      dept: 'Maternity Ward', room: 'Delivery Room 1', x: 788, y: 734, w: 116, h: 182,
      fixture: 'birthing-bed', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 26 },
      labelPos: { x: 797, y: 756 }, tokenBox: { x: 794, y: 790, w: 104, h: 114 }, routeNode: 'mw_d1'
    },
    {
      dept: 'Maternity Ward', room: 'Delivery Room 2', x: 904, y: 734, w: 116, h: 182,
      fixture: 'birthing-bed', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.72, w: 26 },
      labelPos: { x: 913, y: 756 }, tokenBox: { x: 910, y: 790, w: 104, h: 114 }, routeNode: 'mw_d2'
    },
    {
      dept: 'Maternity Ward', room: 'NICU', x: 1020, y: 734, w: 112, h: 66,
      fixture: 'nicu', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.76, w: 22 },
      labelPos: { x: 1028, y: 752 }, tokenBox: { x: 1025, y: 760, w: 102, h: 36 }, routeNode: 'mw_nicu'
    },
    {
      dept: 'Maternity Ward', room: 'Equipment Store', x: 1020, y: 800, w: 112, h: 58, kind: 'store',
      door: { side: 'left', pos: 0.78, w: 18 },
      labelPos: { x: 1027, y: 816 }, tokenBox: { x: 1025, y: 822, w: 102, h: 32 }, routeNode: 'mw_store'
    },
    {
      dept: 'Maternity Ward', room: 'Other / Unspecified', x: 1020, y: 858, w: 112, h: 58, kind: 'holding',
      door: { side: 'left', pos: 0.78, w: 18 },
      labelPos: { x: 1027, y: 874 }, tokenBox: { x: 1025, y: 884, w: 102, h: 30 }, routeNode: 'mw_hold'
    },

    // ========================================================
    // RADIOLOGY (X-Ray Room, CT Suite, Ultrasound Room, Reporting Room, Store, Holding)
    // ========================================================
    {
      dept: 'Radiology', room: 'X-Ray Room', x: 1148, y: 508, w: 114, h: 174,
      fixture: 'xray', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 28 },
      labelPos: { x: 1156, y: 530 }, tokenBox: { x: 1154, y: 562, w: 102, h: 108 }, routeNode: 'rd_xray'
    },
    {
      dept: 'Radiology', room: 'CT Suite', x: 1262, y: 508, w: 114, h: 174,
      fixture: 'ct', fixturePlaceholder: true,
      door: { side: 'bottom', pos: 0.5, w: 28 },
      labelPos: { x: 1270, y: 530 }, tokenBox: { x: 1268, y: 562, w: 102, h: 108 }, routeNode: 'rd_ct'
    },
    {
      dept: 'Radiology', room: 'Ultrasound Room', x: 1148, y: 734, w: 114, h: 182,
      fixture: 'ultrasound', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.76, w: 24 },
      labelPos: { x: 1156, y: 756 }, tokenBox: { x: 1154, y: 790, w: 102, h: 114 }, routeNode: 'rd_us'
    },
    {
      dept: 'Radiology', room: 'Reporting Room', x: 1262, y: 734, w: 114, h: 66,
      fixture: 'desk', fixturePlaceholder: true,
      door: { side: 'top', pos: 0.78, w: 22 },
      labelPos: { x: 1269, y: 752 }, tokenBox: { x: 1267, y: 760, w: 104, h: 36 }, routeNode: 'rd_rep'
    },
    {
      dept: 'Radiology', room: 'Equipment Store', x: 1262, y: 800, w: 114, h: 58, kind: 'store',
      door: { side: 'left', pos: 0.78, w: 18 },
      labelPos: { x: 1269, y: 816 }, tokenBox: { x: 1267, y: 822, w: 104, h: 32 }, routeNode: 'rd_store'
    },
    {
      dept: 'Radiology', room: 'Other / Unspecified', x: 1262, y: 858, w: 114, h: 58, kind: 'holding',
      door: { side: 'left', pos: 0.78, w: 18 },
      labelPos: { x: 1269, y: 874 }, tokenBox: { x: 1267, y: 884, w: 104, h: 30 }, routeNode: 'rd_hold'
    }
  ];

  // Orthogonal walking graph strictly along corridor centerlines (1m ≈ 12 SVG units)
  const NODES = {
    // ICU internal aisle (y = 228 — straight through into north core x = 790)
    icu_a1: { x: 93,  y: 228 },
    icu_a2: { x: 231, y: 228 },
    icu_a3: { x: 369, y: 228 },
    icu_a4: { x: 507, y: 228 },
    icu_a5: { x: 648, y: 228 },
    icu_core: { x: 790, y: 228 },
    // Main horizontal corridor (y = 470)
    mc_icu_h: { x: 656, y: 470 },
    mc_core:  { x: 790, y: 470 },
    mc_gw:    { x: 215, y: 470 },
    mc_ot:    { x: 598, y: 470 },
    mc_mw:    { x: 960, y: 470 },
    mc_rd:    { x: 1262, y: 470 },
    // Vertical core spine (open corridor between Lift/Stairs and main corridor)
    core_mid: { x: 790, y: 340 },
    core_top: { x: 790, y: 227 },
    // Emergency internal aisle (y = 227)
    em_a1: { x: 918,  y: 227 },
    em_a2: { x: 1074, y: 227 },
    em_a3: { x: 1211, y: 227 },
    em_a4: { x: 1321, y: 227 },
    // Bottom ward vertical corridor connectors (using thin vestibule stubs on main corridor)
    gw_ent: { x: 215, y: 508 },
    ot_ent: { x: 598, y: 508 },
    mw_ent: { x: 960, y: 508 },
    rd_ent: { x: 1262, y: 508 },
    // Bottom ward internal hallways (y = 708)
    gw_h_in: { x: 215, y: 708 },
    gw_h_l:  { x: 88,  y: 708 },
    gw_h_c:  { x: 178, y: 708 },
    gw_h_r:  { x: 361, y: 708 },
    ot_h_in: { x: 598, y: 708 },
    ot_h_l:  { x: 481, y: 708 },
    ot_h_r:  { x: 713, y: 708 },
    mw_h_in: { x: 960, y: 708 },
    mw_h_l:  { x: 846, y: 708 },
    mw_h_r:  { x: 1076, y: 708 },
    rd_h_in: { x: 1262, y: 708 },
    rd_h_l:  { x: 1205, y: 708 },
    rd_h_r:  { x: 1319, y: 708 },
    // Room anchors
    icu_b1: { x: 93,  y: 192 },
    icu_b2: { x: 231, y: 192 },
    icu_b3: { x: 369, y: 192 },
    icu_b4: { x: 507, y: 192 },
    icu_b5: { x: 93,  y: 264 },
    icu_b6: { x: 231, y: 264 },
    icu_b7: { x: 369, y: 264 },
    icu_b8: { x: 507, y: 264 },
    icu_store: { x: 648, y: 192 },
    icu_station: { x: 648, y: 264 },
    icu_hold: { x: 656, y: 432 },
    em_resus: { x: 918, y: 192 },
    em_trauma: { x: 1066, y: 192 },
    em_triage: { x: 1211, y: 192 },
    em_store: { x: 1321, y: 192 },
    em_b1: { x: 897, y: 262 },
    em_b2: { x: 1003, y: 262 },
    em_b3: { x: 1109, y: 262 },
    em_b4: { x: 1214, y: 262 },
    em_hold: { x: 1321, y: 262 },
    gw_101: { x: 88, y: 682 },
    gw_102: { x: 215, y: 682 },
    gw_103: { x: 342, y: 682 },
    gw_corr: { x: 215, y: 708 },
    gw_104: { x: 78, y: 734 },
    gw_105: { x: 178, y: 734 },
    gw_station: { x: 270, y: 734 },
    gw_store: { x: 361, y: 734 },
    gw_hold: { x: 224, y: 871 },
    ot_1: { x: 481, y: 682 },
    ot_2: { x: 598, y: 682 },
    ot_3: { x: 713, y: 682 },
    ot_rec: { x: 484, y: 734 },
    ot_scrub: { x: 600, y: 734 },
    ot_store: { x: 713, y: 734 },
    ot_hold: { x: 654, y: 871 },
    mw_l1: { x: 846, y: 682 },
    mw_l2: { x: 960, y: 682 },
    mw_pn: { x: 1076, y: 682 },
    mw_d1: { x: 846, y: 734 },
    mw_d2: { x: 960, y: 734 },
    mw_nicu: { x: 1076, y: 734 },
    mw_store: { x: 1020, y: 835 },
    mw_hold: { x: 1020, y: 889 },
    rd_xray: { x: 1205, y: 682 },
    rd_ct: { x: 1319, y: 682 },
    rd_us: { x: 1205, y: 734 },
    rd_rep: { x: 1319, y: 734 },
    rd_store: { x: 1262, y: 835 },
    rd_hold: { x: 1262, y: 889 }
  };

  const EDGES = [
    // ICU aisle chain — straight through to north core (ZERO wall crossing!)
    ['icu_a1', 'icu_a2'], ['icu_a2', 'icu_a3'], ['icu_a3', 'icu_a4'], ['icu_a4', 'icu_a5'], ['icu_a5', 'icu_core'],
    ['icu_a5', 'icu_store'], ['icu_a5', 'icu_station'],
    ['icu_a1', 'icu_b1'], ['icu_a2', 'icu_b2'], ['icu_a3', 'icu_b3'], ['icu_a4', 'icu_b4'],
    ['icu_a1', 'icu_b5'], ['icu_a2', 'icu_b6'], ['icu_a3', 'icu_b7'], ['icu_a4', 'icu_b8'],
    ['icu_hold', 'mc_icu_h'],
    // North core vertical spine connects ICU, Emergency, and Main Corridor
    ['icu_core', 'core_top'], ['core_top', 'core_mid'], ['core_mid', 'mc_core'],
    // Main corridor spine (strictly along y = 470)
    ['mc_gw', 'mc_ot'], ['mc_ot', 'mc_icu_h'], ['mc_icu_h', 'mc_core'],
    ['mc_core', 'mc_mw'], ['mc_mw', 'mc_rd'],
    // Emergency aisle (enters cleanly from core_top)
    ['core_top', 'em_a1'], ['em_a1', 'em_a2'], ['em_a2', 'em_a3'], ['em_a3', 'em_a4'],
    ['em_a1', 'em_resus'], ['em_a2', 'em_trauma'], ['em_a3', 'em_triage'], ['em_a4', 'em_store'],
    ['em_a1', 'em_b1'], ['em_a2', 'em_b2'], ['em_a3', 'em_b3'], ['em_a4', 'em_b4'], ['em_a4', 'em_hold'],
    // General Ward (clean entry shaft from main corridor into hallway)
    ['mc_gw', 'gw_ent'], ['gw_ent', 'gw_h_in'], ['gw_h_in', 'gw_corr'],
    ['gw_h_l', 'gw_h_c'], ['gw_h_c', 'gw_h_in'], ['gw_h_in', 'gw_h_r'],
    ['gw_h_l', 'gw_101'], ['gw_h_in', 'gw_102'], ['gw_h_r', 'gw_103'],
    ['gw_h_l', 'gw_104'], ['gw_h_c', 'gw_105'], ['gw_h_in', 'gw_station'], ['gw_h_r', 'gw_store'],
    ['gw_h_c', 'gw_hold'],
    // Operation Theatre
    ['mc_ot', 'ot_ent'], ['ot_ent', 'ot_h_in'],
    ['ot_h_l', 'ot_h_in'], ['ot_h_in', 'ot_h_r'],
    ['ot_h_l', 'ot_1'], ['ot_h_in', 'ot_2'], ['ot_h_r', 'ot_3'],
    ['ot_h_l', 'ot_rec'], ['ot_h_in', 'ot_scrub'], ['ot_h_r', 'ot_store'],
    ['ot_h_in', 'ot_hold'],
    // Maternity Ward
    ['mc_mw', 'mw_ent'], ['mw_ent', 'mw_h_in'],
    ['mw_h_l', 'mw_h_in'], ['mw_h_in', 'mw_h_r'],
    ['mw_h_l', 'mw_l1'], ['mw_h_in', 'mw_l2'], ['mw_h_r', 'mw_pn'],
    ['mw_h_l', 'mw_d1'], ['mw_h_in', 'mw_d2'], ['mw_h_r', 'mw_nicu'],
    ['mw_h_in', 'mw_store'], ['mw_h_in', 'mw_hold'],
    // Radiology
    ['mc_rd', 'rd_ent'], ['rd_ent', 'rd_h_in'],
    ['rd_h_l', 'rd_h_in'], ['rd_h_in', 'rd_h_r'],
    ['rd_h_l', 'rd_xray'], ['rd_h_r', 'rd_ct'],
    ['rd_h_l', 'rd_us'], ['rd_h_r', 'rd_rep'],
    ['rd_h_in', 'rd_store'], ['rd_h_in', 'rd_hold']
  ];

  // Build adjacency list once
  const ADJ = {};
  Object.keys(NODES).forEach(k => { ADJ[k] = []; });
  EDGES.forEach(([a, b]) => {
    const na = NODES[a];
    const nb = NODES[b];
    if (!na || !nb) return;
    const dist = Math.hypot(nb.x - na.x, nb.y - na.y);
    ADJ[a].push({ id: b, w: dist });
    ADJ[b].push({ id: a, w: dist });
  });

  // Dijkstra shortest corridor walking path
  function findPath(startNode, endNode) {
    if (!NODES[startNode] || !NODES[endNode]) return { points: [], meters: 0, seconds: 0 };
    if (startNode === endNode) {
      const p = NODES[startNode];
      return { points: [p], meters: 0, seconds: 0 };
    }
    const dist = {};
    const prev = {};
    const visited = new Set();
    Object.keys(NODES).forEach(k => { dist[k] = Infinity; });
    dist[startNode] = 0;

    while (true) {
      let best = null;
      let bestD = Infinity;
      for (const k in dist) {
        if (!visited.has(k) && dist[k] < bestD) {
          bestD = dist[k];
          best = k;
        }
      }
      if (!best || best === endNode) break;
      visited.add(best);
      for (const e of ADJ[best]) {
        const nd = bestD + e.w;
        if (nd < dist[e.id]) {
          dist[e.id] = nd;
          prev[e.id] = best;
        }
      }
    }

    const path = [];
    let cur = endNode;
    while (cur) {
      path.unshift(NODES[cur]);
      cur = prev[cur];
    }
    const pxLen = dist[endNode] === Infinity ? 0 : dist[endNode];
    const meters = Math.max(2, Math.round(pxLen / 12)); // ~12 SVG units per meter
    const seconds = Math.max(4, Math.round(meters / 1.25)); // comfortable brisk hospital walk
    return { points: path, meters, seconds };
  }

  function findRoom(dept, roomName) {
    return ROOMS.find(r => r.dept === dept && r.room === roomName) || null;
  }

  // Wrap room label cleanly onto up to 2 lines (never truncate!)
  function wrapLabel(text, maxChars) {
    if (text.length <= maxChars) return [text];
    const words = text.split(' ');
    if (words.length === 1) return [text];
    let line1 = '';
    let line2 = '';
    for (const w of words) {
      if (!line1 || (line1 + ' ' + w).length <= maxChars) {
        line1 = line1 ? line1 + ' ' + w : w;
      } else {
        line2 = line2 ? line2 + ' ' + w : w;
      }
    }
    return line2 ? [line1, line2] : [line1];
  }

  window.WARD_BLUEPRINT = {
    VIEWBOX,
    WARDS,
    CORRIDORS,
    LANDMARKS,
    ROOMS,
    NODES,
    findPath,
    findRoom,
    wrapLabel
  };
})();
