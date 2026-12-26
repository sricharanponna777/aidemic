import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Single villus in the small intestine (GCSE and A-Level Biology, OCR).
const villusDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'villus-diagram',
  category: 'organ',
  promptBlurb: 'Labelled villus from the small intestine (no params). The student types the labels for the blanked parts: epithelium, lacteal, capillary.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['epithelium', 'lacteal', 'capillary'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 40, y: 40, width: 20, height: 50, fill: '#fecaca', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'circle', cx: 50, cy: 40, r: 10, fill: '#fecaca', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 47, y: 44, width: 6, height: 40, fill: '#bfdbfe', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'circle', cx: 43, cy: 62, r: 3, fill: '#f87171', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'circle', cx: 57, cy: 62, r: 3, fill: '#f87171', stroke: 'currentColor', strokeWidth: 0.4 }),
    ];
    const nodes = [
      makeNode({ id: 'epithelium', x: 14, y: 40, correctLabel: 'Epithelium', acceptableLabels: ['epithelium', 'epithelial layer', 'surface layer', 'single layer of cells'] }),
      makeNode({ id: 'lacteal', x: 84, y: 40, correctLabel: 'Lacteal', acceptableLabels: ['lacteals', 'lymph vessel', 'central lacteal'] }),
      makeNode({ id: 'capillary', x: 84, y: 62, correctLabel: 'Capillary', acceptableLabels: ['capillaries', 'blood capillary', 'blood vessel'] }),
    ];
    return { title: 'Villus', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const VILLUS_DIAGRAM_TEMPLATES = [villusDiagram];
