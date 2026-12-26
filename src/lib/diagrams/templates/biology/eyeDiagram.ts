import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Side-on section of the human eye (GCSE and A-Level Biology, all boards).
const eyeDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'eye-diagram',
  category: 'organ',
  promptBlurb: 'Labelled section through the human eye (no params). The student types the labels for the blanked parts: cornea, iris, lens, retina, optic nerve.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['cornea', 'iris', 'lens', 'retina', 'optic-nerve'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'circle', cx: 50, cy: 50, r: 30, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'ellipse', cx: 20, cy: 50, rx: 4, ry: 13, fill: '#bae6fd', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'ellipse', cx: 26, cy: 50, rx: 2.5, ry: 14, fill: '#34d399', stroke: 'currentColor', strokeWidth: 0.5 }),
      makePrimitive({ kind: 'ellipse', cx: 38, cy: 50, rx: 5, ry: 11, fill: '#e0e7ff', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 77, y1: 30, x2: 77, y2: 70, stroke: '#f472b6', strokeWidth: 1.6 }),
      makePrimitive({ kind: 'line', x1: 80, y1: 50, x2: 95, y2: 50, stroke: 'currentColor', strokeWidth: 2 }),
    ];
    const nodes = [
      makeNode({ id: 'cornea', x: 8, y: 22, correctLabel: 'Cornea', acceptableLabels: ['cornea'] }),
      makeNode({ id: 'iris', x: 26, y: 12, correctLabel: 'Iris', acceptableLabels: ['iris'] }),
      makeNode({ id: 'lens', x: 38, y: 90, correctLabel: 'Lens', acceptableLabels: ['lens', 'eye lens'] }),
      makeNode({ id: 'retina', x: 88, y: 18, correctLabel: 'Retina', acceptableLabels: ['retina', 'light receptors'] }),
      makeNode({ id: 'optic-nerve', x: 89, y: 70, correctLabel: 'Optic nerve', acceptableLabels: ['optic nerve', 'nerve'] }),
    ];
    return { title: 'Human eye', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const EYE_DIAGRAM_TEMPLATES = [eyeDiagram];
