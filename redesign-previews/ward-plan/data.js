/* ============================================================
   MediTrack — Ward Plan Real Data Seed
   All 61 items taken from schema.sql (8) + seed_equipment.sql (53).
   Room names strictly match DEPT_ROOMS from app.js.
   Note: Available items carry lastKnownRoom (from latestCheckoutRoom)
   and are shown at Equipment Store or their last-known bed marked "last seen".
   ============================================================ */

(function () {
  const STALE_CHECKOUT_HOURS = 24;

  const DEPARTMENTS = [
    'ICU',
    'General Ward',
    'Emergency',
    'Operation Theatre',
    'Maternity Ward',
    'Radiology'
  ];

  const DEPT_ROOMS = {
    'ICU': ['Bed 1', 'Bed 2', 'Bed 3', 'Bed 4', 'Bed 5', 'Bed 6', 'Bed 7', 'Bed 8', "Nurses' Station", 'Equipment Store', 'Other / Unspecified'],
    'General Ward': ['Room 101', 'Room 102', 'Room 103', 'Room 104', 'Room 105', 'Corridor', "Nurses' Station", 'Equipment Store', 'Other / Unspecified'],
    'Emergency': ['Bay 1', 'Bay 2', 'Bay 3', 'Bay 4', 'Resus Bay', 'Triage', 'Trauma Room', 'Equipment Store', 'Other / Unspecified'],
    'Operation Theatre': ['Theatre 1', 'Theatre 2', 'Theatre 3', 'Recovery Room', 'Scrub Area', 'Equipment Store', 'Other / Unspecified'],
    'Maternity Ward': ['Labour Room 1', 'Labour Room 2', 'Delivery Room 1', 'Delivery Room 2', 'Post-natal Bay', 'NICU', 'Equipment Store', 'Other / Unspecified'],
    'Radiology': ['X-Ray Room', 'CT Suite', 'Ultrasound Room', 'Reporting Room', 'Equipment Store', 'Other / Unspecified']
  };

  function iconFor(name) {
    const n = name.toLowerCase();
    if (n.includes('ventilator')) return 'pt-ventilator';
    if (n.includes('pump')) return 'pt-pump';
    if (n.includes('monitor') || n.includes('ecg') || n.includes('oximeter')) return 'pt-monitor';
    if (n.includes('defibrillator') || n.includes('resuscitator')) return 'pt-defib';
    if (n.includes('wheelchair')) return 'pt-wheelchair';
    if (n.includes('bed') || n.includes('table')) return 'pt-bed';
    if (n.includes('cart')) return 'pt-cart';
    if (n.includes('x-ray') || n.includes('ultrasound') || n.includes('scanner') || n.includes('electrosurgical') || n.includes('anaesthesia')) return 'pt-imaging';
    if (n.includes('oxygen') || n.includes('nebulizer')) return 'pt-oxygen';
    if (n.includes('suction')) return 'pt-suction';
    return 'pt-monitor';
  }

  // Raw seed items (hoursAgo = elapsed checkout time for In Use; null otherwise)
  // room = current checkout room for In Use; lastSeenRoom = latestCheckoutRoom for Available
  const EQUIPMENT = [
    // ICU (9 items — MT-ICU-001..009)
    { id: 'MT-ICU-001', name: 'Ventilator A', dept: 'ICU', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Bed 1', locationKind: 'store', lastSeenAt: '2h ago' },
    { id: 'MT-ICU-002', name: 'Infusion Pump A', dept: 'ICU', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Bed 2', lastSeenRoom: 'Bed 2', locationKind: 'last_seen', lastSeenAt: '3h ago' },
    { id: 'MT-ICU-003', name: 'Ventilator C', dept: 'ICU', status: 'In Use', condition: 'Usable', heldBy: 'dr.mehta', hoursAgo: 6.2, room: 'Bed 4', lastSeenRoom: 'Bed 4', locationKind: 'checked_out' },
    { id: 'MT-ICU-004', name: 'Ventilator D', dept: 'ICU', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Bed 6', locationKind: 'store', lastSeenAt: '5h ago' },
    { id: 'MT-ICU-005', name: 'Syringe Pump A', dept: 'ICU', status: 'In Use', condition: 'Usable', heldBy: 'nurse.priya', hoursAgo: 3.3, room: 'Bed 4', lastSeenRoom: 'Bed 4', locationKind: 'checked_out' },
    { id: 'MT-ICU-006', name: 'Syringe Pump B', dept: 'ICU', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Bed 5', locationKind: 'store', lastSeenAt: '1h ago' },
    { id: 'MT-ICU-007', name: 'Patient Monitor A', dept: 'ICU', status: 'In Use', condition: 'Usable', heldBy: 'nurse.priya', hoursAgo: 10.4, room: 'Bed 7', lastSeenRoom: 'Bed 7', locationKind: 'checked_out' },
    { id: 'MT-ICU-008', name: 'Patient Monitor B', dept: 'ICU', status: 'Available', condition: 'Needs Maintenance', heldBy: null, hoursAgo: null, room: 'Other / Unspecified', lastSeenRoom: 'Bed 3', locationKind: 'holding', lastSeenAt: '9h ago' },
    { id: 'MT-ICU-009', name: 'Suction Unit A', dept: 'ICU', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: "Nurses' Station", lastSeenRoom: "Nurses' Station", locationKind: 'last_seen', lastSeenAt: '40m ago' },

    // General Ward (11 items — MT-GW-001..011)
    { id: 'MT-GW-001', name: 'Wheelchair A', dept: 'General Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Corridor', lastSeenRoom: 'Corridor', locationKind: 'last_seen', lastSeenAt: '1h ago' },
    { id: 'MT-GW-002', name: 'Wheelchair B', dept: 'General Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Room 103', locationKind: 'store', lastSeenAt: '4h ago' },
    { id: 'MT-GW-003', name: 'Infusion Pump B', dept: 'General Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Room 102', locationKind: 'store', lastSeenAt: '6h ago' },
    { id: 'MT-GW-004', name: 'Wheelchair C', dept: 'General Ward', status: 'In Use', condition: 'Usable', heldBy: 'nurse.sunita', hoursAgo: 0.75, room: 'Corridor', lastSeenRoom: 'Corridor', locationKind: 'checked_out' },
    { id: 'MT-GW-005', name: 'Wheelchair D', dept: 'General Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Room 105', locationKind: 'store', lastSeenAt: '2h ago' },
    { id: 'MT-GW-006', name: 'Hospital Bed A', dept: 'General Ward', status: 'In Use', condition: 'Usable', heldBy: 'patient.r201', hoursAgo: 48.0, room: 'Room 101', lastSeenRoom: 'Room 101', locationKind: 'checked_out' },
    { id: 'MT-GW-007', name: 'Hospital Bed B', dept: 'General Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Room 102', lastSeenRoom: 'Room 102', locationKind: 'last_seen', lastSeenAt: '5h ago' },
    { id: 'MT-GW-008', name: 'Hospital Bed C', dept: 'General Ward', status: 'In Use', condition: 'Usable', heldBy: 'patient.r204', hoursAgo: 24.5, room: 'Room 104', lastSeenRoom: 'Room 104', locationKind: 'checked_out' },
    { id: 'MT-GW-009', name: 'Pulse Oximeter A', dept: 'General Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: "Nurses' Station", lastSeenRoom: "Nurses' Station", locationKind: 'last_seen', lastSeenAt: '25m ago' },
    { id: 'MT-GW-010', name: 'Pulse Oximeter B', dept: 'General Ward', status: 'In Use', condition: 'Usable', heldBy: 'nurse.sunita', hoursAgo: 1.1, room: 'Room 103', lastSeenRoom: 'Room 103', locationKind: 'checked_out' },
    { id: 'MT-GW-011', name: 'Nebulizer A', dept: 'General Ward', status: 'Available', condition: 'Needs Maintenance', heldBy: null, hoursAgo: null, room: 'Other / Unspecified', lastSeenRoom: 'Room 105', locationKind: 'holding', lastSeenAt: '7h ago' },

    // Emergency (10 items — MT-EM-001..010)
    { id: 'MT-EM-001', name: 'Ventilator B', dept: 'Emergency', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Resus Bay', locationKind: 'store', lastSeenAt: '3h ago' },
    { id: 'MT-EM-002', name: 'Defibrillator', dept: 'Emergency', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Resus Bay', lastSeenRoom: 'Resus Bay', locationKind: 'last_seen', lastSeenAt: '1h ago' },
    { id: 'MT-EM-003', name: 'Portable Monitor', dept: 'Emergency', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Triage', lastSeenRoom: 'Triage', locationKind: 'last_seen', lastSeenAt: '50m ago' },
    { id: 'MT-EM-004', name: 'Defibrillator B', dept: 'Emergency', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Bay 2', locationKind: 'store', lastSeenAt: '2h ago' },
    { id: 'MT-EM-005', name: 'Crash Cart A', dept: 'Emergency', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Bay 1', locationKind: 'store', lastSeenAt: '4h ago' },
    { id: 'MT-EM-006', name: 'Crash Cart B', dept: 'Emergency', status: 'In Use', condition: 'Usable', heldBy: 'dr.rajeev', hoursAgo: 0.5, room: 'Trauma Room', lastSeenRoom: 'Trauma Room', locationKind: 'checked_out' },
    { id: 'MT-EM-007', name: 'Portable Ventilator A', dept: 'Emergency', status: 'In Use', condition: 'Usable', heldBy: 'dr.rajeev', hoursAgo: 2.1, room: 'Trauma Room', lastSeenRoom: 'Trauma Room', locationKind: 'checked_out' },
    { id: 'MT-EM-008', name: 'ECG Machine A', dept: 'Emergency', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Bay 1', lastSeenRoom: 'Bay 1', locationKind: 'last_seen', lastSeenAt: '30m ago' },
    { id: 'MT-EM-009', name: 'Suction Unit B', dept: 'Emergency', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Other / Unspecified', lastSeenRoom: 'Bay 4', locationKind: 'holding', lastSeenAt: '6h ago' },
    { id: 'MT-EM-010', name: 'Oxygen Concentrator A', dept: 'Emergency', status: 'In Use', condition: 'Usable', heldBy: 'nurse.kavya', hoursAgo: 5.2, room: 'Bay 3', lastSeenRoom: 'Bay 3', locationKind: 'checked_out' },

    // Operation Theatre (13 items — MT-OT-001..013)
    { id: 'MT-OT-001', name: 'Anaesthesia Machine A', dept: 'Operation Theatre', status: 'In Use', condition: 'Usable', heldBy: 'dr.sharma', hoursAgo: 4.1, room: 'Theatre 1', lastSeenRoom: 'Theatre 1', locationKind: 'checked_out' },
    { id: 'MT-OT-002', name: 'Anaesthesia Machine B', dept: 'Operation Theatre', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Theatre 2', lastSeenRoom: 'Theatre 2', locationKind: 'last_seen', lastSeenAt: '2h ago' },
    { id: 'MT-OT-003', name: 'Surgical Monitor A', dept: 'Operation Theatre', status: 'In Use', condition: 'Usable', heldBy: 'dr.sharma', hoursAgo: 4.0, room: 'Theatre 1', lastSeenRoom: 'Theatre 1', locationKind: 'checked_out' },
    { id: 'MT-OT-004', name: 'Surgical Monitor B', dept: 'Operation Theatre', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Theatre 3', locationKind: 'store', lastSeenAt: '3h ago' },
    { id: 'MT-OT-005', name: 'Electrosurgical Unit A', dept: 'Operation Theatre', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Theatre 2', locationKind: 'store', lastSeenAt: '5h ago' },
    { id: 'MT-OT-006', name: 'Electrosurgical Unit B', dept: 'Operation Theatre', status: 'In Use', condition: 'Usable', heldBy: 'dr.anand', hoursAgo: 2.3, room: 'Theatre 3', lastSeenRoom: 'Theatre 3', locationKind: 'checked_out' },
    { id: 'MT-OT-007', name: 'Infusion Pump C', dept: 'Operation Theatre', status: 'In Use', condition: 'Usable', heldBy: 'nurse.leela', hoursAgo: 3.1, room: 'Recovery Room', lastSeenRoom: 'Recovery Room', locationKind: 'checked_out' },
    { id: 'MT-OT-008', name: 'Infusion Pump D', dept: 'Operation Theatre', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Recovery Room', locationKind: 'store', lastSeenAt: '2h ago' },
    { id: 'MT-OT-009', name: 'Syringe Pump C', dept: 'Operation Theatre', status: 'In Use', condition: 'Usable', heldBy: 'nurse.leela', hoursAgo: 3.0, room: 'Recovery Room', lastSeenRoom: 'Recovery Room', locationKind: 'checked_out' },
    { id: 'MT-OT-010', name: 'Surgical Table A', dept: 'Operation Theatre', status: 'In Use', condition: 'Usable', heldBy: 'dr.sharma', hoursAgo: 4.2, room: 'Theatre 1', lastSeenRoom: 'Theatre 1', locationKind: 'checked_out' },
    { id: 'MT-OT-011', name: 'Surgical Table B', dept: 'Operation Theatre', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Theatre 2', lastSeenRoom: 'Theatre 2', locationKind: 'last_seen', lastSeenAt: '6h ago' },
    { id: 'MT-OT-012', name: 'Defibrillator C', dept: 'Operation Theatre', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Scrub Area', lastSeenRoom: 'Scrub Area', locationKind: 'last_seen', lastSeenAt: '1h ago' },
    { id: 'MT-OT-013', name: 'Suction Unit C', dept: 'Operation Theatre', status: 'Available', condition: 'Needs Maintenance', heldBy: null, hoursAgo: null, room: 'Other / Unspecified', lastSeenRoom: 'Theatre 3', locationKind: 'holding', lastSeenAt: '11h ago' },

    // Maternity Ward (9 items — MT-MW-001..009)
    { id: 'MT-MW-001', name: 'Foetal Monitor A', dept: 'Maternity Ward', status: 'In Use', condition: 'Usable', heldBy: 'nurse.deepa', hoursAgo: 8.2, room: 'Labour Room 1', lastSeenRoom: 'Labour Room 1', locationKind: 'checked_out' },
    { id: 'MT-MW-002', name: 'Foetal Monitor B', dept: 'Maternity Ward', status: 'In Use', condition: 'Usable', heldBy: 'nurse.deepa', hoursAgo: 5.4, room: 'Labour Room 2', lastSeenRoom: 'Labour Room 2', locationKind: 'checked_out' },
    { id: 'MT-MW-003', name: 'Foetal Monitor C', dept: 'Maternity Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Labour Room 1', locationKind: 'store', lastSeenAt: '3h ago' },
    { id: 'MT-MW-004', name: 'Infusion Pump E', dept: 'Maternity Ward', status: 'In Use', condition: 'Usable', heldBy: 'nurse.deepa', hoursAgo: 6.1, room: 'Delivery Room 1', lastSeenRoom: 'Delivery Room 1', locationKind: 'checked_out' },
    { id: 'MT-MW-005', name: 'Infusion Pump F', dept: 'Maternity Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Delivery Room 2', locationKind: 'store', lastSeenAt: '4h ago' },
    { id: 'MT-MW-006', name: 'Birthing Bed A', dept: 'Maternity Ward', status: 'In Use', condition: 'Usable', heldBy: 'patient.m101', hoursAgo: 12.6, room: 'Delivery Room 1', lastSeenRoom: 'Delivery Room 1', locationKind: 'checked_out' },
    { id: 'MT-MW-007', name: 'Birthing Bed B', dept: 'Maternity Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Delivery Room 2', lastSeenRoom: 'Delivery Room 2', locationKind: 'last_seen', lastSeenAt: '2h ago' },
    { id: 'MT-MW-008', name: 'Pulse Oximeter C', dept: 'Maternity Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Post-natal Bay', lastSeenRoom: 'Post-natal Bay', locationKind: 'last_seen', lastSeenAt: '1h ago' },
    { id: 'MT-MW-009', name: 'Neonatal Resuscitator A', dept: 'Maternity Ward', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'NICU', lastSeenRoom: 'NICU', locationKind: 'last_seen', lastSeenAt: '35m ago' },

    // Radiology (9 items — MT-RD-001..009)
    { id: 'MT-RD-001', name: 'Portable X-Ray Unit A', dept: 'Radiology', status: 'In Use', condition: 'Usable', heldBy: 'tech.arjun', hoursAgo: 1.2, room: 'X-Ray Room', lastSeenRoom: 'X-Ray Room', locationKind: 'checked_out' },
    { id: 'MT-RD-002', name: 'Portable X-Ray Unit B', dept: 'Radiology', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'X-Ray Room', locationKind: 'store', lastSeenAt: '2h ago' },
    { id: 'MT-RD-003', name: 'Ultrasound Machine A', dept: 'Radiology', status: 'In Use', condition: 'Usable', heldBy: 'dr.nair', hoursAgo: 2.0, room: 'Ultrasound Room', lastSeenRoom: 'Ultrasound Room', locationKind: 'checked_out' },
    { id: 'MT-RD-004', name: 'Ultrasound Machine B', dept: 'Radiology', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'Ultrasound Room', locationKind: 'store', lastSeenAt: '3h ago' },
    { id: 'MT-RD-005', name: 'ECG Machine B', dept: 'Radiology', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Reporting Room', lastSeenRoom: 'Reporting Room', locationKind: 'last_seen', lastSeenAt: '4h ago' },
    { id: 'MT-RD-006', name: 'Bladder Scanner A', dept: 'Radiology', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'CT Suite', lastSeenRoom: 'CT Suite', locationKind: 'last_seen', lastSeenAt: '2h ago' },
    { id: 'MT-RD-007', name: 'Bladder Scanner B', dept: 'Radiology', status: 'In Use', condition: 'Usable', heldBy: 'tech.arjun', hoursAgo: 0.67, room: 'CT Suite', lastSeenRoom: 'CT Suite', locationKind: 'checked_out' },
    { id: 'MT-RD-008', name: 'Portable Monitor B', dept: 'Radiology', status: 'Available', condition: 'Out of Order', heldBy: null, hoursAgo: null, room: 'Other / Unspecified', lastSeenRoom: 'CT Suite', locationKind: 'holding', lastSeenAt: '14h ago' },
    { id: 'MT-RD-009', name: 'Oxygen Concentrator B', dept: 'Radiology', status: 'Available', condition: 'Usable', heldBy: null, hoursAgo: null, room: 'Equipment Store', lastSeenRoom: 'X-Ray Room', locationKind: 'store', lastSeenAt: '5h ago' }
  ].map(item => ({ ...item, icon: iconFor(item.name) }));

  // Pending transfer/use requests (note: real schema has no destination room yet, so requester dept is shown)
  const INITIAL_REQUESTS = [
    { id: 'REQ-104', equipmentId: 'MT-ICU-003', requestedBy: 'dr.rajeev', dept: 'Emergency', priority: 'Urgent', status: 'Pending', createdAgo: '4m ago', note: 'Trauma intake needs ventilator support' },
    { id: 'REQ-103', equipmentId: 'MT-MW-006', requestedBy: 'nurse.deepa', dept: 'Maternity Ward', priority: 'Urgent', status: 'Pending', createdAgo: '18m ago', note: 'Confirming status after 12h hold' },
    { id: 'REQ-102', equipmentId: 'MT-OT-007', requestedBy: 'dr.anand', dept: 'Operation Theatre', priority: 'Normal', status: 'Pending', createdAgo: '32m ago', note: 'Scheduled case in Theatre 3' },
    { id: 'REQ-101', equipmentId: 'MT-GW-006', requestedBy: 'nurse.sunita', dept: 'General Ward', priority: 'Normal', status: 'Pending', createdAgo: '1h ago', note: '48h check-in review requested' }
  ];

  // Semantic state classifier (separates In Use from Fault, respects STALE_CHECKOUT_HOURS = 24)
  function getSemanticState(item) {
    if (item.condition === 'Out of Order') return 'fault';
    if (item.condition === 'Needs Maintenance') return 'due';
    if (item.status === 'In Use' && item.hoursAgo != null && item.hoursAgo >= STALE_CHECKOUT_HOURS) return 'due';
    if (item.status === 'In Use') return 'in_use';
    return 'ready';
  }

  function stateLabel(state) {
    return {
      ready: 'Ready',
      in_use: 'In use',
      due: 'Due',
      fault: 'Fault'
    }[state] || 'Ready';
  }

  function formatTimer(hoursAgo) {
    if (hoursAgo == null) return '—';
    const totalMins = Math.max(0, Math.round(hoursAgo * 60));
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
  }

  function statePriority(state) {
    return { fault: 4, due: 3, in_use: 2, ready: 1 }[state] || 0;
  }

  window.WARD_DATA = {
    STALE_CHECKOUT_HOURS,
    DEPARTMENTS,
    DEPT_ROOMS,
    EQUIPMENT,
    INITIAL_REQUESTS,
    getSemanticState,
    stateLabel,
    formatTimer,
    statePriority
  };
})();
