import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Transverse section through a leaf (GCSE and A-Level Biology, all boards).
const leafDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'leaf-diagram',
  category: 'organ',
  promptBlurb: 'Labelled transverse section through a leaf (no params). The student types the labels for the blanked layers: upper epidermis, palisade mesophyll, spongy mesophyll, lower epidermis.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['upper-epidermis', 'palisade', 'spongy', 'lower-epidermis'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 14, y: 20, width: 52, height: 6, fill: '#bbf7d0', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 14, y: 26, width: 52, height: 16, fill: '#4ade80', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 14, y: 42, width: 52, height: 16, fill: '#bef264', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 14, y: 58, width: 52, height: 6, fill: '#bbf7d0', stroke: 'currentColor', strokeWidth: 0.6 }),
    ];
    const nodes = [
      makeNode({ id: 'upper-epidermis', x: 84, y: 20, correctLabel: 'Upper epidermis', acceptableLabels: ['upper epidermis'] }),
      makeNode({ id: 'palisade', x: 84, y: 36, correctLabel: 'Palisade mesophyll', acceptableLabels: ['palisade', 'palisade layer', 'palisade cells'] }),
      makeNode({ id: 'spongy', x: 84, y: 52, correctLabel: 'Spongy mesophyll', acceptableLabels: ['spongy', 'spongy layer', 'spongy cells'] }),
      makeNode({ id: 'lower-epidermis', x: 84, y: 66, correctLabel: 'Lower epidermis', acceptableLabels: ['lower epidermis'] }),
    ];
    return { title: 'Leaf (transverse section)', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const LEAF_DIAGRAM_TEMPLATES = [leafDiagram];
