import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Electrolysis of a molten or aqueous electrolyte (GCSE and A-Level Chemistry, all boards).
const electrolysisDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'electrolysis-diagram',
  category: 'apparatus',
  promptBlurb: 'Labelled electrolysis apparatus (no params): a beaker of electrolyte with two electrodes wired to a DC supply. The student types the labels for the blanked parts: electrolyte, anode, cathode.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['electrolyte', 'anode', 'cathode'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 25, y: 46, width: 50, height: 34, fill: '#bae6fd', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'rect', x: 25, y: 40, width: 50, height: 40, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 38, y1: 20, x2: 38, y2: 70, stroke: 'currentColor', strokeWidth: 1.6 }),
      makePrimitive({ kind: 'line', x1: 62, y1: 20, x2: 62, y2: 70, stroke: 'currentColor', strokeWidth: 1.6 }),
      makePrimitive({ kind: 'line', x1: 38, y1: 20, x2: 38, y2: 10, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 38, y1: 10, x2: 46, y2: 10, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 46, y: 6, width: 8, height: 8, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 54, y1: 10, x2: 62, y2: 10, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 62, y1: 10, x2: 62, y2: 20, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'text', x: 34, y: 8, text: '−', fontSize: 5 }),
      makePrimitive({ kind: 'text', x: 64, y: 8, text: '+', fontSize: 5 }),
    ];
    const nodes = [
      makeNode({ id: 'electrolyte', x: 88, y: 62, correctLabel: 'Electrolyte', acceptableLabels: ['electrolyte solution', 'molten electrolyte', 'liquid'] }),
      makeNode({ id: 'cathode', x: 16, y: 20, correctLabel: 'Cathode', acceptableLabels: ['negative electrode', 'cathode electrode'] }),
      makeNode({ id: 'anode', x: 84, y: 20, correctLabel: 'Anode', acceptableLabels: ['positive electrode', 'anode electrode'] }),
    ];
    return { title: 'Electrolysis', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const ELECTROLYSIS_DIAGRAM_TEMPLATES = [electrolysisDiagram];
