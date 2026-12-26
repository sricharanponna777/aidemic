import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Simple d.c. motor: a rectangular coil between two magnet poles (GCSE and A-Level Physics, all boards).
const motorDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'motor-diagram',
  category: 'electromagnetism',
  promptBlurb: 'Labelled simple d.c. motor (no params): a rectangular coil on an axle between a north and a south pole, with a split-ring commutator. The student types the labels for the blanked parts: north pole, south pole, coil, commutator.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['north-pole', 'south-pole', 'coil', 'commutator'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 12, y: 30, width: 14, height: 40, fill: '#f87171', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 74, y: 30, width: 14, height: 40, fill: '#60a5fa', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 40, y: 30, width: 20, height: 40, fill: 'none', stroke: 'currentColor', strokeWidth: 1.2 }),
      makePrimitive({ kind: 'line', x1: 50, y1: 30, x2: 50, y2: 20, stroke: 'currentColor', strokeWidth: 1 }),
      makePrimitive({ kind: 'rect', x: 46, y: 12, width: 8, height: 8, fill: '#fbbf24', stroke: 'currentColor', strokeWidth: 0.6 }),
    ];
    const nodes = [
      makeNode({ id: 'north-pole', x: 19, y: 22, correctLabel: 'North pole', acceptableLabels: ['north', 'n', 'north magnet', 'n pole'] }),
      makeNode({ id: 'south-pole', x: 81, y: 22, correctLabel: 'South pole', acceptableLabels: ['south', 's', 'south magnet', 's pole'] }),
      makeNode({ id: 'coil', x: 50, y: 82, correctLabel: 'Coil', acceptableLabels: ['rectangular coil', 'wire coil', 'armature'] }),
      makeNode({ id: 'commutator', x: 68, y: 14, correctLabel: 'Commutator', acceptableLabels: ['split ring', 'split-ring commutator'] }),
    ];
    return { title: 'Simple d.c. motor', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const MOTOR_DIAGRAM_TEMPLATES = [motorDiagram];
