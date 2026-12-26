import type { DiagramTemplateDefinition } from './types';
import { ATOMIC_STRUCTURE_TEMPLATES } from './templates/bonding/atomicStructure';
import { DOT_AND_CROSS_TEMPLATES } from './templates/bonding/dotAndCross';
import { CELL_DIAGRAM_TEMPLATES } from './templates/biology/cellDiagram';
import { ORGAN_DIAGRAM_TEMPLATES } from './templates/biology/organDiagram';
import { APPARATUS_DIAGRAM_TEMPLATES } from './templates/chemistry/apparatusDiagram';
import { RAY_DIAGRAM_LENS_TEMPLATES } from './templates/physics/rayDiagramLens';
import { RAY_DIAGRAM_MIRROR_TEMPLATES } from './templates/physics/rayDiagramMirror';
import { CIRCUIT_DIAGRAM_TEMPLATES } from './templates/physics/circuitDiagram';
import { WAVE_DIAGRAM_TEMPLATES } from './templates/physics/waveDiagram';
import { EYE_DIAGRAM_TEMPLATES } from './templates/biology/eyeDiagram';
import { NEURONE_DIAGRAM_TEMPLATES } from './templates/biology/neuroneDiagram';
import { ALVEOLUS_DIAGRAM_TEMPLATES } from './templates/biology/alveolusDiagram';
import { LEAF_DIAGRAM_TEMPLATES } from './templates/biology/leafDiagram';
import { DISTILLATION_DIAGRAM_TEMPLATES } from './templates/chemistry/distillationDiagram';
import { ELECTROLYSIS_DIAGRAM_TEMPLATES } from './templates/chemistry/electrolysisDiagram';
import { GALVANIC_CELL_DIAGRAM_TEMPLATES } from './templates/chemistry/galvanicCellDiagram';
import { TRANSFORMER_DIAGRAM_TEMPLATES } from './templates/physics/transformerDiagram';
import { MOTOR_DIAGRAM_TEMPLATES } from './templates/physics/motorDiagram';
import { MAGNETIC_FIELD_DIAGRAM_TEMPLATES } from './templates/physics/magneticFieldDiagram';
import { LIGHT_MICROSCOPE_DIAGRAM_TEMPLATES } from './templates/biology/lightMicroscopeDiagram';
import { MITOCHONDRION_DIAGRAM_TEMPLATES } from './templates/biology/mitochondrionDiagram';
import { CHLOROPLAST_DIAGRAM_TEMPLATES } from './templates/biology/chloroplastDiagram';
import { ANTIBODY_DIAGRAM_TEMPLATES } from './templates/biology/antibodyDiagram';
import { FRACTIONAL_DISTILLATION_DIAGRAM_TEMPLATES } from './templates/chemistry/fractionalDistillationDiagram';
import { TITRATION_DIAGRAM_TEMPLATES } from './templates/chemistry/titrationDiagram';
import { ENERGY_PROFILE_DIAGRAM_TEMPLATES } from './templates/chemistry/energyProfileDiagram';
import { SANKEY_DIAGRAM_TEMPLATES } from './templates/physics/sankeyDiagram';
import { RADIATION_ABSORPTION_DIAGRAM_TEMPLATES } from './templates/physics/radiationAbsorptionDiagram';
import { FREE_BODY_DIAGRAM_TEMPLATES } from './templates/physics/freeBodyDiagram';
import { VILLUS_DIAGRAM_TEMPLATES } from './templates/biology/villusDiagram';
import { FLOWER_DIAGRAM_TEMPLATES } from './templates/biology/flowerDiagram';
import { NUCLEOTIDE_DIAGRAM_TEMPLATES } from './templates/biology/nucleotideDiagram';
import { FLUID_MOSAIC_DIAGRAM_TEMPLATES } from './templates/biology/fluidMosaicDiagram';
import { CHROMATOGRAPHY_DIAGRAM_TEMPLATES } from './templates/chemistry/chromatographyDiagram';
import { REFLUX_DIAGRAM_TEMPLATES } from './templates/chemistry/refluxDiagram';
import { HABER_PROCESS_DIAGRAM_TEMPLATES } from './templates/chemistry/haberProcessDiagram';
import { HOOKES_LAW_DIAGRAM_TEMPLATES } from './templates/physics/hookesLawDiagram';
import { INDUCTION_DIAGRAM_TEMPLATES } from './templates/physics/inductionDiagram';
import { PENDULUM_DIAGRAM_TEMPLATES } from './templates/physics/pendulumDiagram';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ALL_TEMPLATES: DiagramTemplateDefinition<any>[] = [
  ...DOT_AND_CROSS_TEMPLATES,
  ...ATOMIC_STRUCTURE_TEMPLATES,
  ...CELL_DIAGRAM_TEMPLATES,
  ...ORGAN_DIAGRAM_TEMPLATES,
  ...APPARATUS_DIAGRAM_TEMPLATES,
  ...RAY_DIAGRAM_LENS_TEMPLATES,
  ...RAY_DIAGRAM_MIRROR_TEMPLATES,
  ...CIRCUIT_DIAGRAM_TEMPLATES,
  ...WAVE_DIAGRAM_TEMPLATES,
  ...EYE_DIAGRAM_TEMPLATES,
  ...NEURONE_DIAGRAM_TEMPLATES,
  ...ALVEOLUS_DIAGRAM_TEMPLATES,
  ...LEAF_DIAGRAM_TEMPLATES,
  ...DISTILLATION_DIAGRAM_TEMPLATES,
  ...ELECTROLYSIS_DIAGRAM_TEMPLATES,
  ...GALVANIC_CELL_DIAGRAM_TEMPLATES,
  ...TRANSFORMER_DIAGRAM_TEMPLATES,
  ...MOTOR_DIAGRAM_TEMPLATES,
  ...MAGNETIC_FIELD_DIAGRAM_TEMPLATES,
  ...LIGHT_MICROSCOPE_DIAGRAM_TEMPLATES,
  ...MITOCHONDRION_DIAGRAM_TEMPLATES,
  ...CHLOROPLAST_DIAGRAM_TEMPLATES,
  ...ANTIBODY_DIAGRAM_TEMPLATES,
  ...FRACTIONAL_DISTILLATION_DIAGRAM_TEMPLATES,
  ...TITRATION_DIAGRAM_TEMPLATES,
  ...ENERGY_PROFILE_DIAGRAM_TEMPLATES,
  ...SANKEY_DIAGRAM_TEMPLATES,
  ...RADIATION_ABSORPTION_DIAGRAM_TEMPLATES,
  ...FREE_BODY_DIAGRAM_TEMPLATES,
  ...VILLUS_DIAGRAM_TEMPLATES,
  ...FLOWER_DIAGRAM_TEMPLATES,
  ...NUCLEOTIDE_DIAGRAM_TEMPLATES,
  ...FLUID_MOSAIC_DIAGRAM_TEMPLATES,
  ...CHROMATOGRAPHY_DIAGRAM_TEMPLATES,
  ...REFLUX_DIAGRAM_TEMPLATES,
  ...HABER_PROCESS_DIAGRAM_TEMPLATES,
  ...HOOKES_LAW_DIAGRAM_TEMPLATES,
  ...INDUCTION_DIAGRAM_TEMPLATES,
  ...PENDULUM_DIAGRAM_TEMPLATES,
];

const DIAGRAM_TEMPLATE_REGISTRY = new Map(ALL_TEMPLATES.map((template) => [template.id, template]));

export const getDiagramTemplate = (templateId: string) => DIAGRAM_TEMPLATE_REGISTRY.get(templateId) ?? null;

export const listDiagramTemplateIds = (): string[] => [...DIAGRAM_TEMPLATE_REGISTRY.keys()];

export const listDiagramTemplateMetadata = () =>
  ALL_TEMPLATES.map((template) => ({ id: template.id, category: template.category, promptBlurb: template.promptBlurb, paramDocs: template.paramDocs }));
