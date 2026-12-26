import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Longitudinal section through a flower (GCSE and A-Level Biology, OCR).
const flowerDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'flower-diagram',
  category: 'organ',
  promptBlurb: 'Labelled longitudinal section through a flower (no params). The student types the labels for the blanked parts: stigma, anther, ovary, petal.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['stigma', 'anther', 'ovary', 'petal'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'circle', cx: 50, cy: 14, r: 4, fill: '#fde68a', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 50, y1: 18, x2: 50, y2: 32, stroke: 'currentColor', strokeWidth: 1 }),
      makePrimitive({ kind: 'ellipse', cx: 50, cy: 40, rx: 7, ry: 6, fill: '#bbf7d0', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 30, y1: 24, x2: 30, y2: 44, stroke: 'currentColor', strokeWidth: 1 }),
      makePrimitive({ kind: 'ellipse', cx: 30, cy: 20, rx: 5, ry: 3, fill: '#fdba74', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'ellipse', cx: 76, cy: 44, rx: 8, ry: 5, fill: '#f9a8d4', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'ellipse', cx: 50, cy: 58, rx: 12, ry: 4, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 50, y1: 62, x2: 50, y2: 92, stroke: 'currentColor', strokeWidth: 1.2 }),
    ];
    const nodes = [
      makeNode({ id: 'stigma', x: 84, y: 10, correctLabel: 'Stigma', acceptableLabels: ['stigma'] }),
      makeNode({ id: 'anther', x: 14, y: 14, correctLabel: 'Anther', acceptableLabels: ['anthers', 'pollen sac'] }),
      makeNode({ id: 'ovary', x: 16, y: 46, correctLabel: 'Ovary', acceptableLabels: ['ovaries', 'ovule', 'carpel'] }),
      makeNode({ id: 'petal', x: 84, y: 58, correctLabel: 'Petal', acceptableLabels: ['petals'] }),
    ];
    return { title: 'Flower (longitudinal section)', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const FLOWER_DIAGRAM_TEMPLATES = [flowerDiagram];
