import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Step-up/step-down transformer: iron core with primary and secondary coils (GCSE and A-Level Physics, all boards).
const transformerDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'transformer-diagram',
  category: 'electromagnetism',
  promptBlurb: 'Labelled transformer (no params): a rectangular iron core with a primary coil on one limb and a secondary coil on the other. The student types the labels for the blanked parts: iron core, primary coil, secondary coil.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['core', 'primary-coil', 'secondary-coil'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const windings = [30, 38, 46, 54, 62, 70];
    const primitives = [
      makePrimitive({ kind: 'rect', x: 20, y: 16, width: 60, height: 8, fill: '#94a3b8', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 20, y: 76, width: 60, height: 8, fill: '#94a3b8', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 20, y: 16, width: 8, height: 68, fill: '#94a3b8', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 72, y: 16, width: 8, height: 68, fill: '#94a3b8', stroke: 'currentColor', strokeWidth: 0.6 }),
      ...windings.map((y) => makePrimitive({ kind: 'line', x1: 14, y1: y, x2: 34, y2: y, stroke: 'currentColor', strokeWidth: 1.2 })),
      ...windings.map((y) => makePrimitive({ kind: 'line', x1: 66, y1: y, x2: 86, y2: y, stroke: 'currentColor', strokeWidth: 1.2 })),
    ];
    const nodes = [
      makeNode({ id: 'core', x: 50, y: 8, correctLabel: 'Iron core', acceptableLabels: ['core', 'laminated core', 'soft iron core', 'iron'] }),
      makeNode({ id: 'primary-coil', x: 14, y: 92, correctLabel: 'Primary coil', acceptableLabels: ['primary', 'input coil', 'primary winding'] }),
      makeNode({ id: 'secondary-coil', x: 86, y: 92, correctLabel: 'Secondary coil', acceptableLabels: ['secondary', 'output coil', 'secondary winding'] }),
    ];
    return { title: 'Transformer', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const TRANSFORMER_DIAGRAM_TEMPLATES = [transformerDiagram];
