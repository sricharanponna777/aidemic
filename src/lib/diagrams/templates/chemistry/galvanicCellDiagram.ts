import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Simple (galvanic) cell: zinc and copper half-cells joined by a salt bridge (GCSE and A-Level Chemistry, all boards).
const galvanicCellDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'galvanic-cell-diagram',
  category: 'apparatus',
  promptBlurb: 'Labelled simple (galvanic) cell with two half-cells, a salt bridge and a voltmeter (no params). The student types the labels for the blanked parts: zinc electrode, copper electrode, salt bridge, voltmeter.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['zinc-electrode', 'copper-electrode', 'salt-bridge', 'voltmeter'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 10, y: 52, width: 30, height: 28, fill: '#e2e8f0', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'rect', x: 10, y: 46, width: 30, height: 34, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 60, y: 52, width: 30, height: 28, fill: '#93c5fd', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'rect', x: 60, y: 46, width: 30, height: 34, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 22, y1: 28, x2: 22, y2: 66, stroke: 'currentColor', strokeWidth: 2 }),
      makePrimitive({ kind: 'line', x1: 72, y1: 28, x2: 72, y2: 66, stroke: 'currentColor', strokeWidth: 2 }),
      makePrimitive({ kind: 'line', x1: 22, y1: 28, x2: 22, y2: 16, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 22, y1: 16, x2: 45, y2: 16, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 55, y1: 16, x2: 72, y2: 16, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 72, y1: 16, x2: 72, y2: 28, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'circle', cx: 50, cy: 16, r: 5, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 34, y1: 56, x2: 34, y2: 36, stroke: 'currentColor', strokeWidth: 1.6 }),
      makePrimitive({ kind: 'line', x1: 34, y1: 36, x2: 66, y2: 36, stroke: 'currentColor', strokeWidth: 1.6 }),
      makePrimitive({ kind: 'line', x1: 66, y1: 36, x2: 66, y2: 56, stroke: 'currentColor', strokeWidth: 1.6 }),
    ];
    const nodes = [
      makeNode({ id: 'zinc-electrode', x: 22, y: 88, correctLabel: 'Zinc electrode', acceptableLabels: ['zinc', 'zinc rod', 'zn electrode'] }),
      makeNode({ id: 'copper-electrode', x: 72, y: 88, correctLabel: 'Copper electrode', acceptableLabels: ['copper', 'copper rod', 'cu electrode'] }),
      makeNode({ id: 'salt-bridge', x: 50, y: 28, correctLabel: 'Salt bridge', acceptableLabels: ['salt bridge', 'ion bridge'] }),
      makeNode({ id: 'voltmeter', x: 50, y: 6, correctLabel: 'Voltmeter', acceptableLabels: ['voltmeter', 'meter', 'ammeter'] }),
    ];
    return { title: 'Simple (galvanic) cell', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const GALVANIC_CELL_DIAGRAM_TEMPLATES = [galvanicCellDiagram];
