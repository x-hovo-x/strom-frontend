export const LEVELS = [
  {
    id: 1,
    titleKey: 'lvl.1.title',
    storyKey: 'lvl.1.story',
    hintSteps: [
      ['in-L', 'mcb1-in'],
      ['mcb1-out', 'lamp-L'],
      ['in-N', 'nbus-1'],
      ['nbus-2', 'lamp-N'],
    ],
    modules: [
      { id: 'in', type: 'INPUT', slot: 0, labelKey: 'mod.input', terminals: ['in-L', 'in-N', 'in-PE'] },
      { id: 'mcb1', type: 'MCB', slot: 1, labelKey: 'mod.mcb_c10', ratingAmps: 10, on: false, terminals: ['mcb1-in', 'mcb1-out'] },
      { id: 'nbus', type: 'NBUS', slot: 2, labelKey: 'mod.nbus', terminals: ['nbus-1', 'nbus-2', 'nbus-3'] },
      { id: 'lamp', type: 'LOAD', slot: 3, labelKey: 'mod.lamp_100', watts: 100, needsPE: false, terminals: ['lamp-L', 'lamp-N'] },
    ],
    initialWires: [],
    checkWin(sim) {
      return sim.poweredLoads.includes('lamp') && !sim.fault;
    },
  },
  {
    id: 2,
    titleKey: 'lvl.2.title',
    storyKey: 'lvl.2.story',
    hintSteps: [
      ['in-L', 'mcb1-in'],
      ['mcb1-out', 'kettle-L'],
      ['in-N', 'nbus-1'],
      ['nbus-2', 'kettle-N'],
      ['in-PE', 'pebus-1'],
      ['pebus-2', 'kettle-PE'],
    ],
    modules: [
      { id: 'in', type: 'INPUT', slot: 0, labelKey: 'mod.input', terminals: ['in-L', 'in-N', 'in-PE'] },
      { id: 'mcb1', type: 'MCB', slot: 1, labelKey: 'mod.mcb_c16', ratingAmps: 16, on: false, terminals: ['mcb1-in', 'mcb1-out'] },
      { id: 'nbus', type: 'NBUS', slot: 2, labelKey: 'mod.nbus', terminals: ['nbus-1', 'nbus-2'] },
      { id: 'pebus', type: 'PEBUS', slot: 3, labelKey: 'mod.pebus', terminals: ['pebus-1', 'pebus-2'] },
      { id: 'kettle', type: 'LOAD', slot: 4, labelKey: 'mod.kettle_2200', watts: 2200, needsPE: true, terminals: ['kettle-L', 'kettle-N', 'kettle-PE'] },
    ],
    initialWires: [],
    checkWin(sim) {
      return sim.poweredLoads.includes('kettle') && sim.groundedLoads.includes('kettle') && !sim.fault;
    },
  },
  {
    id: 3,
    titleKey: 'lvl.3.title',
    storyKey: 'lvl.3.story',
    hintSteps: [
      ['in-L', 'main-Lin'],
      ['in-N', 'main-Nin'],
      ['main-Lout', 'mcb1-in'],
      ['main-Lout', 'mcb2-in'],
      ['main-Nout', 'nbus-1'],
      ['mcb1-out', 'lamp-L'],
      ['nbus-2', 'lamp-N'],
      ['mcb2-out', 'tv-L'],
      ['nbus-3', 'tv-N'],
    ],
    modules: [
      { id: 'in', type: 'INPUT', slot: 0, labelKey: 'mod.input', terminals: ['in-L', 'in-N', 'in-PE'] },
      { id: 'main', type: 'MAIN2P', slot: 1, labelKey: 'mod.main2p', ratingAmps: 40, on: false, terminals: ['main-Lin', 'main-Nin', 'main-Lout', 'main-Nout'] },
      { id: 'mcb1', type: 'MCB', slot: 2, labelKey: 'mod.light_mcb', ratingAmps: 10, on: false, terminals: ['mcb1-in', 'mcb1-out'] },
      { id: 'mcb2', type: 'MCB', slot: 3, labelKey: 'mod.sockets_mcb', ratingAmps: 16, on: false, terminals: ['mcb2-in', 'mcb2-out'] },
      { id: 'nbus', type: 'NBUS', slot: 4, labelKey: 'mod.nbus', terminals: ['nbus-1', 'nbus-2', 'nbus-3'] },
      { id: 'lamp', type: 'LOAD', slot: 5, labelKey: 'mod.lamp_150', watts: 150, needsPE: false, terminals: ['lamp-L', 'lamp-N'] },
      { id: 'tv', type: 'LOAD', slot: 6, labelKey: 'mod.tv_300', watts: 300, needsPE: false, terminals: ['tv-L', 'tv-N'] },
    ],
    initialWires: [],
    checkWin(sim) {
      return sim.poweredLoads.includes('lamp') && sim.poweredLoads.includes('tv') && !sim.fault;
    },
  },
  {
    id: 4,
    titleKey: 'lvl.4.title',
    storyKey: 'lvl.4.story',
    hintSteps: [
      ['in-L', 'rcd-Lin'],
      ['in-N', 'rcd-Nin'],
      ['rcd-Lout', 'mcb1-in'],
      ['mcb1-out', 'wash-L'],
      ['rcd-Nout', 'wash-N'],
      ['in-PE', 'wash-PE'],
    ],
    modules: [
      { id: 'in', type: 'INPUT', slot: 0, labelKey: 'mod.input', terminals: ['in-L', 'in-N', 'in-PE'] },
      { id: 'rcd', type: 'RCD', slot: 1, labelKey: 'mod.rcd', ratingAmps: 40, on: false, terminals: ['rcd-Lin', 'rcd-Nin', 'rcd-Lout', 'rcd-Nout'] },
      { id: 'mcb1', type: 'MCB', slot: 2, labelKey: 'mod.bath_mcb', ratingAmps: 16, on: false, terminals: ['mcb1-in', 'mcb1-out'] },
      { id: 'wash', type: 'LOAD', slot: 3, labelKey: 'mod.wash_2000', watts: 2000, needsPE: true, terminals: ['wash-L', 'wash-N', 'wash-PE'] },
    ],
    initialWires: [],
    requiresLeakTest: true,
    checkWin(sim) {
      return sim.poweredLoads.includes('wash') && sim.leakTested && !sim.fault;
    },
  },
  {
    id: 5,
    titleKey: 'lvl.5.title',
    storyKey: 'lvl.5.story',
    hintSteps: [
      ['mcb2-in', 'in-L'],
      ['mcb2-out', 'kettle-L'],
    ],
    modules: [
      { id: 'in', type: 'INPUT', slot: 0, labelKey: 'mod.input', terminals: ['in-L', 'in-N', 'in-PE'] },
      { id: 'mcb1', type: 'MCB', slot: 1, labelKey: 'mod.mcb_c10', ratingAmps: 10, on: false, terminals: ['mcb1-in', 'mcb1-out'] },
      { id: 'mcb2', type: 'MCB', slot: 2, labelKey: 'mod.mcb_c16', ratingAmps: 16, on: false, terminals: ['mcb2-in', 'mcb2-out'] },
      { id: 'nbus', type: 'NBUS', slot: 3, labelKey: 'mod.nbus', terminals: ['nbus-1', 'nbus-2', 'nbus-3'] },
      { id: 'oven', type: 'LOAD', slot: 4, labelKey: 'mod.oven_2100', watts: 2100, needsPE: false, terminals: ['oven-L', 'oven-N'] },
      { id: 'kettle', type: 'LOAD', slot: 5, labelKey: 'mod.kettle_2200', watts: 2200, needsPE: false, terminals: ['kettle-L', 'kettle-N'] },
    ],
    initialWires: [
      { id: 'w1', fromTerminal: 'in-L', toTerminal: 'mcb1-in', color: '#ef4444' },
      { id: 'w2', fromTerminal: 'mcb1-out', toTerminal: 'oven-L', color: '#ef4444' },
      { id: 'w3', fromTerminal: 'mcb1-out', toTerminal: 'kettle-L', color: '#ef4444' },
      { id: 'w4', fromTerminal: 'in-N', toTerminal: 'nbus-1', color: '#3b82f6' },
      { id: 'w5', fromTerminal: 'nbus-2', toTerminal: 'oven-N', color: '#3b82f6' },
      { id: 'w6', fromTerminal: 'nbus-3', toTerminal: 'kettle-N', color: '#3b82f6' },
    ],
    checkWin(sim) {
      return sim.poweredLoads.includes('oven') && sim.poweredLoads.includes('kettle') && !sim.fault;
    },
  },
];