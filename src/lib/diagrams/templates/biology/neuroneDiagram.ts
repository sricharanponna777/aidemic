import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Motor or sensory neurone schematic (GCSE and A-Level Biology, all boards).
const neuroneDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'neurone-diagram',
  category: 'cell',
  promptBlurb: 'Labelled schematic of a myelinated neurone (no params). The student types the labels for the blanked parts: cell body, dendrite, axon, myelin sheath.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['cell-body', 'dendrite', 'axon', 'myelin-sheath'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'line', x1: 23, y1: 45, x2: 12, y2: 32, stroke: 'currentColor', strokeWidth: 1.2 }),
      makePrimitive({ kind: 'line', x1: 38, y1: 50, x2: 90, y2: 50, stroke: 'currentColor', strokeWidth: 1.2 }),
      makePrimitive({ kind: 'rect', x: 46, y: 46, width: 10, height: 8, fill: '#bfdbfe', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 60, y: 46, width: 10, height: 8, fill: '#bfdbfe', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 74, y: 46, width: 10, height: 8, fill: '#bfdbfe', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'circle', cx: 30, cy: 50, r: 8, fill: '#fde68a', stroke: 'currentColor', strokeWidth: 0.8 }),
    ];
    const nodes = [
      makeNode({ id: 'dendrite', x: 10, y: 18, correctLabel: 'Dendrite', acceptableLabels: ['dendrites'] }),
      makeNode({ id: 'cell-body', x: 30, y: 28, correctLabel: 'Cell body', acceptableLabels: ['cell body', 'soma'] }),
      makeNode({ id: 'axon', x: 60, y: 64, correctLabel: 'Axon', acceptableLabels: ['axon', 'nerve fibre'] }),
      makeNode({ id: 'myelin-sheath', x: 68, y: 34, correctLabel: 'Myelin sheath', acceptableLabels: ['myelin', 'myelin sheath'] }),
    ];
    return { title: 'Neurone', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const NEURONE_DIAGRAM_TEMPLATES = [neuroneDiagram];
