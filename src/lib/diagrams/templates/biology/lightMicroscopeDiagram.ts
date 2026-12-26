import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Labelled light microscope (GCSE and A-Level Biology, all boards).
const lightMicroscopeDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'light-microscope-diagram',
  category: 'apparatus',
  promptBlurb: 'Labelled light microscope (no params). The student types the labels for the blanked parts: eyepiece lens, objective lens, stage, base.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['eyepiece', 'objective', 'stage', 'base'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 40, y: 6, width: 8, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 52, y: 22, width: 6, height: 62, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 40, y: 40, width: 8, height: 4, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'circle', cx: 62, cy: 34, r: 5, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 30, y: 52, width: 36, height: 2, fill: 'currentColor', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'rect', x: 24, y: 84, width: 50, height: 6, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
    ];
    const nodes = [
      makeNode({ id: 'eyepiece', x: 70, y: 10, correctLabel: 'Eyepiece lens', acceptableLabels: ['eyepiece', 'eye piece', 'eyepiece lens'] }),
      makeNode({ id: 'objective', x: 22, y: 44, correctLabel: 'Objective lens', acceptableLabels: ['objective', 'objective lenses'] }),
      makeNode({ id: 'stage', x: 84, y: 56, correctLabel: 'Stage', acceptableLabels: ['stage', 'slide holder'] }),
      makeNode({ id: 'base', x: 82, y: 88, correctLabel: 'Base', acceptableLabels: ['base', 'foot', 'microscope base'] }),
    ];
    return { title: 'Light microscope', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const LIGHT_MICROSCOPE_DIAGRAM_TEMPLATES = [lightMicroscopeDiagram];
