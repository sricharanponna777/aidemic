import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Simple pendulum (GCSE and A-Level Physics, OCR).
const pendulumDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'pendulum-diagram',
  category: 'forces',
  promptBlurb: 'Labelled simple pendulum (no params): a bob on a string from a pivot. The student types the labels for the blanked parts: pivot, string, bob.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['pivot', 'string', 'bob'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 30, y: 6, width: 40, height: 4, fill: 'currentColor', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'line', x1: 50, y1: 10, x2: 78, y2: 70, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'circle', cx: 78, cy: 74, r: 7, fill: '#e2e8f0', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'circle', cx: 50, cy: 10, r: 1.5, fill: 'currentColor', stroke: 'none', strokeWidth: 0 }),
    ];
    const nodes = [
      makeNode({ id: 'pivot', x: 18, y: 12, correctLabel: 'Pivot', acceptableLabels: ['pivot point', 'support', 'clamp'] }),
      makeNode({ id: 'string', x: 52, y: 34, correctLabel: 'String', acceptableLabels: ['thread', 'cord', 'wire'] }),
      makeNode({ id: 'bob', x: 90, y: 74, correctLabel: 'Bob', acceptableLabels: ['mass', 'pendulum bob', 'weight'] }),
    ];
    return { title: 'Simple pendulum', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const PENDULUM_DIAGRAM_TEMPLATES = [pendulumDiagram];
