import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Simple distillation apparatus (GCSE and A-Level Chemistry, all boards).
const distillationDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'distillation-diagram',
  category: 'apparatus',
  promptBlurb: 'Labelled simple distillation apparatus (no params). The student types the labels for the blanked parts: flask, thermometer, condenser, receiving flask.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['flask', 'thermometer', 'condenser', 'receiver'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'circle', cx: 22, cy: 72, r: 12, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 22, y1: 60, x2: 22, y2: 46, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 22, y1: 46, x2: 42, y2: 46, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 42, y: 42, width: 36, height: 8, fill: '#e0f2fe', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 33, y: 6, width: 4, height: 34, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 78, y1: 50, x2: 84, y2: 72, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'circle', cx: 88, cy: 80, r: 8, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
    ];
    const nodes = [
      makeNode({ id: 'flask', x: 12, y: 92, correctLabel: 'Flask', acceptableLabels: ['round-bottomed flask', 'round bottom flask', 'boiling flask'] }),
      makeNode({ id: 'thermometer', x: 16, y: 12, correctLabel: 'Thermometer', acceptableLabels: ['thermometer'] }),
      makeNode({ id: 'condenser', x: 60, y: 30, correctLabel: 'Condenser', acceptableLabels: ['condenser tube', 'liebig condenser'] }),
      makeNode({ id: 'receiver', x: 68, y: 94, correctLabel: 'Receiving flask', acceptableLabels: ['receiver', 'collecting flask', 'conical flask'] }),
    ];
    return { title: 'Simple distillation', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const DISTILLATION_DIAGRAM_TEMPLATES = [distillationDiagram];
