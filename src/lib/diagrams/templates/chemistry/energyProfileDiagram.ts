import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';
import { enumParam } from '../../paramHelpers';

const ENERGY_TYPES = ['exothermic', 'endothermic'] as const;
type EnergyType = (typeof ENERGY_TYPES)[number];

interface EnergyProfileParams {
  energyType: EnergyType;
}

// Reaction energy profile (GCSE and A-Level Chemistry, all boards).
const energyProfileDiagram: DiagramTemplateDefinition<EnergyProfileParams> = {
  id: 'energy-profile-diagram',
  category: 'energy',
  promptBlurb: `Labelled reaction energy profile. params.energyType one of: ${ENERGY_TYPES.join(', ')}. 'exothermic' has reactants above products; 'endothermic' has products above reactants. The student types the labels for the blanked parts: reactants, products, activation energy.`,
  paramDocs: `stringParams: [{key:'energyType', value: one of ${ENERGY_TYPES.join('|')}}]`,
  blankablePartIds: ['reactants', 'products', 'activation-energy'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: (selection) => {
    const energyType = enumParam(selection, 'energyType', ENERGY_TYPES);
    return energyType ? { energyType } : null;
  },
  build: (params) => {
    const exo = params.energyType === 'exothermic';
    const curve = exo
      ? 'M 12 30 C 30 30, 36 14, 50 14 C 64 14, 70 70, 88 70'
      : 'M 12 70 C 30 70, 36 14, 50 14 C 64 14, 70 30, 88 30';
    const primitives = [
      makePrimitive({ kind: 'line', x1: 10, y1: 92, x2: 10, y2: 6, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 10, y1: 92, x2: 92, y2: 92, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'path', d: curve, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 }),
    ];
    const nodes = [
      makeNode({ id: 'reactants', x: 20, y: exo ? 22 : 78, correctLabel: 'Reactants', acceptableLabels: ['reactant', 'reactant energy level'] }),
      makeNode({ id: 'products', x: 80, y: exo ? 78 : 22, correctLabel: 'Products', acceptableLabels: ['product', 'products energy level'] }),
      makeNode({ id: 'activation-energy', x: 50, y: 6, correctLabel: 'Activation energy', acceptableLabels: ['activation energy', 'energy barrier', 'ea'] }),
    ];
    return {
      title: exo ? 'Exothermic reaction energy profile' : 'Endothermic reaction energy profile',
      primitives,
      nodes,
      connections: [],
      slots: [],
      labelBank: [],
    };
  },
};

export const ENERGY_PROFILE_DIAGRAM_TEMPLATES = [energyProfileDiagram];
