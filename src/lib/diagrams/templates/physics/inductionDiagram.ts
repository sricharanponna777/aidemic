import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Electromagnetic induction: a magnet moved into a coil connected to a galvanometer (GCSE and A-Level Physics, OCR).
const inductionDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'induction-diagram',
  category: 'electromagnetism',
  promptBlurb: 'Labelled electromagnetic induction set-up (no params): a coil connected to a galvanometer, with a bar magnet below it. The student types the labels for the blanked parts: coil, galvanometer, bar magnet.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['coil', 'galvanometer', 'magnet'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const windings = [44, 48, 52, 56, 60, 64];
    const primitives = [
      makePrimitive({ kind: 'rect', x: 30, y: 40, width: 40, height: 30, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6 }),
      ...windings.map((y) => makePrimitive({ kind: 'line', x1: 30, y1: y, x2: 70, y2: y, stroke: 'currentColor', strokeWidth: 0.8 })),
      makePrimitive({ kind: 'line', x1: 30, y1: 44, x2: 20, y2: 44, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 20, y1: 44, x2: 20, y2: 20, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 20, y1: 20, x2: 84, y2: 20, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 70, y1: 44, x2: 84, y2: 44, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 84, y1: 44, x2: 84, y2: 38, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 84, y1: 20, x2: 84, y2: 22, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'circle', cx: 84, cy: 30, r: 8, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 38, y: 78, width: 12, height: 8, fill: '#f87171', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 50, y: 78, width: 12, height: 8, fill: '#60a5fa', stroke: 'currentColor', strokeWidth: 0.6 }),
    ];
    const nodes = [
      makeNode({ id: 'coil', x: 14, y: 54, correctLabel: 'Coil', acceptableLabels: ['solenoid', 'wire coil', 'coil of wire'] }),
      makeNode({ id: 'galvanometer', x: 84, y: 6, correctLabel: 'Galvanometer', acceptableLabels: ['meter', 'sensitive ammeter', 'ammeter'] }),
      makeNode({ id: 'magnet', x: 50, y: 92, correctLabel: 'Bar magnet', acceptableLabels: ['magnet', 'permanent magnet'] }),
    ];
    return { title: 'Electromagnetic induction', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const INDUCTION_DIAGRAM_TEMPLATES = [inductionDiagram];
