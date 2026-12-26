import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Acid-alkali titration set-up (GCSE and A-Level Chemistry, all boards).
const titrationDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'titration-diagram',
  category: 'apparatus',
  promptBlurb: 'Labelled titration apparatus (no params): a burette clamped above a conical flask on a white tile. The student types the labels for the blanked parts: burette, conical flask, clamp stand.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['burette', 'conical-flask', 'clamp-stand'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 36, y: 14, width: 8, height: 34, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 40, y1: 48, x2: 44, y2: 48, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 40, y1: 52, x2: 40, y2: 60, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 28, y1: 82, x2: 40, y2: 60, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 52, y1: 82, x2: 40, y2: 60, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 28, y1: 82, x2: 52, y2: 82, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 74, y: 6, width: 3, height: 84, fill: 'currentColor', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'line', x1: 74, y1: 30, x2: 64, y2: 30, stroke: 'currentColor', strokeWidth: 1.2 }),
    ];
    const nodes = [
      makeNode({ id: 'burette', x: 18, y: 20, correctLabel: 'Burette', acceptableLabels: ['burette', 'graduated burette'] }),
      makeNode({ id: 'conical-flask', x: 14, y: 92, correctLabel: 'Conical flask', acceptableLabels: ['conical flask', 'erlenmeyer flask', 'flask'] }),
      makeNode({ id: 'clamp-stand', x: 88, y: 20, correctLabel: 'Clamp', acceptableLabels: ['clamp stand', 'retort stand', 'stand'] }),
    ];
    return { title: 'Titration', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const TITRATION_DIAGRAM_TEMPLATES = [titrationDiagram];
