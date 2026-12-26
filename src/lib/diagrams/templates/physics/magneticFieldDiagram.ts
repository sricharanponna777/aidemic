import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Bar magnet with its magnetic field lines (GCSE and A-Level Physics, all boards).
const magneticFieldDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'magnetic-field-diagram',
  category: 'electromagnetism',
  promptBlurb: 'Labelled bar magnet and its magnetic field lines (no params). The student types the labels for the blanked parts: north pole, south pole, field lines.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['north-pole', 'south-pole', 'field-lines'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'ellipse', cx: 50, cy: 50, rx: 36, ry: 22, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'ellipse', cx: 50, cy: 50, rx: 26, ry: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 30, y: 42, width: 20, height: 16, fill: '#f87171', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 50, y: 42, width: 20, height: 16, fill: '#60a5fa', stroke: 'currentColor', strokeWidth: 0.6 }),
    ];
    const nodes = [
      makeNode({ id: 'north-pole', x: 40, y: 76, correctLabel: 'North pole', acceptableLabels: ['north', 'n', 'n pole'] }),
      makeNode({ id: 'south-pole', x: 60, y: 76, correctLabel: 'South pole', acceptableLabels: ['south', 's', 's pole'] }),
      makeNode({ id: 'field-lines', x: 50, y: 14, correctLabel: 'Field lines', acceptableLabels: ['magnetic field lines', 'field line', 'magnetic field'] }),
    ];
    return { title: 'Bar magnet and field lines', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const MAGNETIC_FIELD_DIAGRAM_TEMPLATES = [magneticFieldDiagram];
