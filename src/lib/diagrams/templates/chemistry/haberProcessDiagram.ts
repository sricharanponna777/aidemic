import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Haber process flow: compression, reaction over an iron catalyst, cooling and recycling (GCSE and A-Level Chemistry, OCR).
const haberProcessDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'haber-process-diagram',
  category: 'apparatus',
  promptBlurb: 'Labelled Haber process flow diagram (no params): nitrogen and hydrogen compressed, reacted over an iron catalyst, the ammonia condensed, and unreacted gases recycled. The student types the labels for the blanked parts: compressor, reactor, condenser, recycle.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['compressor', 'reactor', 'condenser', 'recycle'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 4, y: 40, width: 14, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 30, y: 36, width: 18, height: 28, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 60, y: 40, width: 14, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 18, y1: 50, x2: 30, y2: 50, stroke: 'currentColor', strokeWidth: 1 }),
      makePrimitive({ kind: 'line', x1: 48, y1: 50, x2: 60, y2: 50, stroke: 'currentColor', strokeWidth: 1 }),
      makePrimitive({ kind: 'line', x1: 74, y1: 50, x2: 90, y2: 50, stroke: 'currentColor', strokeWidth: 1 }),
      makePrimitive({ kind: 'line', x1: 67, y1: 60, x2: 67, y2: 80, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 67, y1: 80, x2: 11, y2: 80, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 11, y1: 80, x2: 11, y2: 60, stroke: 'currentColor', strokeWidth: 0.8 }),
    ];
    const nodes = [
      makeNode({ id: 'compressor', x: 11, y: 30, correctLabel: 'Compressor', acceptableLabels: ['compressors', 'compression pump', 'pump'] }),
      makeNode({ id: 'reactor', x: 39, y: 28, correctLabel: 'Reactor', acceptableLabels: ['reaction vessel', 'reaction chamber', 'converter', 'haber reactor'] }),
      makeNode({ id: 'condenser', x: 67, y: 30, correctLabel: 'Condenser', acceptableLabels: ['cooler', 'cooling', 'ammonia condenser'] }),
      makeNode({ id: 'recycle', x: 40, y: 92, correctLabel: 'Recycle', acceptableLabels: ['recycled', 'recycling', 'unreacted gases recycled', 'unreacted gases'] }),
    ];
    return { title: 'Haber process', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const HABER_PROCESS_DIAGRAM_TEMPLATES = [haberProcessDiagram];
