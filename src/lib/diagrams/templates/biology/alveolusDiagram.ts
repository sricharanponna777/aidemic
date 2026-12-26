import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// A single alveolus with a capillary, for gas exchange (GCSE and A-Level Biology, all boards).
const alveolusDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'alveolus-diagram',
  category: 'organ',
  promptBlurb: 'Labelled alveolus and its capillary for gas exchange (no params). The student types the labels for the blanked parts: air space, alveolus wall, capillary.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['air-space', 'wall', 'capillary'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'circle', cx: 50, cy: 40, r: 24, fill: '#e0f2fe', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'circle', cx: 50, cy: 40, r: 24, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 }),
      makePrimitive({ kind: 'ellipse', cx: 50, cy: 74, rx: 12, ry: 5, fill: '#f87171', stroke: 'currentColor', strokeWidth: 0.6 }),
    ];
    const nodes = [
      makeNode({ id: 'air-space', x: 86, y: 30, correctLabel: 'Air space', acceptableLabels: ['air', 'alveolus', 'alveolar space', 'lumen'] }),
      makeNode({ id: 'wall', x: 14, y: 22, correctLabel: 'Alveolus wall', acceptableLabels: ['wall', 'alveolar wall', 'alveolus membrane'] }),
      makeNode({ id: 'capillary', x: 86, y: 80, correctLabel: 'Capillary', acceptableLabels: ['blood capillary', 'blood vessel'] }),
    ];
    return { title: 'Alveolus and capillary', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const ALVEOLUS_DIAGRAM_TEMPLATES = [alveolusDiagram];
