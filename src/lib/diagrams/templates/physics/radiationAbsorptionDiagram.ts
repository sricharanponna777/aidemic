import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Penetration of alpha, beta and gamma radiation (GCSE and A-Level Physics, all boards).
const radiationAbsorptionDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'radiation-absorption-diagram',
  category: 'radioactivity',
  promptBlurb: 'Labelled penetration of alpha, beta and gamma radiation through paper, aluminium and lead (no params). The student types the labels for the blanked parts: alpha, beta, gamma, paper, aluminium, lead.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['alpha', 'beta', 'gamma', 'paper', 'aluminium', 'lead'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 6, y: 40, width: 10, height: 16, fill: '#e2e8f0', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 16, y1: 30, x2: 38, y2: 30, stroke: '#f472b6', strokeWidth: 1.4 }),
      makePrimitive({ kind: 'line', x1: 16, y1: 46, x2: 58, y2: 46, stroke: '#60a5fa', strokeWidth: 1.4 }),
      makePrimitive({ kind: 'line', x1: 16, y1: 62, x2: 96, y2: 62, stroke: '#a3e635', strokeWidth: 1.4 }),
      makePrimitive({ kind: 'rect', x: 40, y: 20, width: 1.5, height: 60, fill: '#fde68a', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'rect', x: 60, y: 20, width: 3, height: 60, fill: '#cbd5e1', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'rect', x: 80, y: 20, width: 6, height: 60, fill: '#64748b', stroke: 'currentColor', strokeWidth: 0.4 }),
    ];
    const nodes = [
      makeNode({ id: 'alpha', x: 26, y: 24, correctLabel: 'Alpha', acceptableLabels: ['alpha', 'alpha particles', 'α'] }),
      makeNode({ id: 'beta', x: 26, y: 40, correctLabel: 'Beta', acceptableLabels: ['beta', 'beta particles', 'β'] }),
      makeNode({ id: 'gamma', x: 26, y: 56, correctLabel: 'Gamma', acceptableLabels: ['gamma', 'gamma rays', 'γ'] }),
      makeNode({ id: 'paper', x: 40, y: 14, correctLabel: 'Paper', acceptableLabels: ['paper sheet', 'sheet of paper'] }),
      makeNode({ id: 'aluminium', x: 60, y: 14, correctLabel: 'Aluminium', acceptableLabels: ['aluminum', 'aluminium sheet', 'aluminium foil'] }),
      makeNode({ id: 'lead', x: 84, y: 14, correctLabel: 'Lead', acceptableLabels: ['lead sheet', 'lead block'] }),
    ];
    return { title: 'Penetration of radiation', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const RADIATION_ABSORPTION_DIAGRAM_TEMPLATES = [radiationAbsorptionDiagram];
