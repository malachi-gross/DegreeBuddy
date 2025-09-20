import type { GenEdOption, GenEdCategory, GenEdFulfillment } from '../../types/admin';

// General Education Categories
export const GEN_ED_CATEGORIES: GenEdCategory[] = [
  'First-Year Foundations',
  'Focus Capacities',
  'Reflection and Integration',
  'Additional Requirements'
];

// All General Education Options organized by category
export const GEN_ED_OPTIONS: GenEdOption[] = [
  // First-Year Foundations
  { value: 'FY-THRIVE', label: 'First-Year Thriving', category: 'First-Year Foundations' },
  { value: 'FY-DATA', label: 'First-Year Data', category: 'First-Year Foundations' },
  { value: 'FY-SEMINAR', label: 'First-Year Seminar', category: 'First-Year Foundations' },
  { value: 'FY-LAUNCH', label: 'First-Year Launch', category: 'First-Year Foundations' },
  { value: 'FY-WRITING', label: 'First-Year Writing', category: 'First-Year Foundations' },
  { value: 'GLBL-LANG', label: 'Global Language', category: 'First-Year Foundations' },

  // Focus Capacities
  { value: 'FC-AESTH', label: 'Aesthetic Analysis', category: 'Focus Capacities' },
  { value: 'FC-CREATE', label: 'Creative Expression', category: 'Focus Capacities' },
  { value: 'FC-PAST', label: 'Understanding the Past', category: 'Focus Capacities' },
  { value: 'FC-VALUES', label: 'Moral Reasoning and Values', category: 'Focus Capacities' },
  { value: 'FC-GLOBAL', label: 'Global Awareness', category: 'Focus Capacities' },
  { value: 'FC-NATSCI', label: 'Natural Sciences', category: 'Focus Capacities' },
  { value: 'FC-POWER', label: 'Power, Politics, and Society', category: 'Focus Capacities' },
  { value: 'FC-QUANT', label: 'Quantitative Reasoning', category: 'Focus Capacities' },
  { value: 'FC-KNOWING', label: 'Ways of Knowing', category: 'Focus Capacities' },
  { value: 'FC-LAB', label: 'Laboratory Science', category: 'Focus Capacities' },

  // Reflection and Integration
  { value: 'RESEARCH', label: 'Research', category: 'Reflection and Integration' },
  { value: 'HI-INTERN', label: 'High-Impact Internship', category: 'Reflection and Integration' },
  { value: 'HI-SERVICE', label: 'High-Impact Service Learning', category: 'Reflection and Integration' },
  { value: 'HI-PERFORM', label: 'High-Impact Performance', category: 'Reflection and Integration' },
  { value: 'HI-LEARNTA', label: 'High-Impact Learning Assistant', category: 'Reflection and Integration' },
  { value: 'HI-GENERAL', label: 'High-Impact General', category: 'Reflection and Integration' },
  { value: 'HI-COIL', label: 'High-Impact COIL', category: 'Reflection and Integration' },
  { value: 'COMMBEYOND', label: 'Communication Beyond the Classroom', category: 'Reflection and Integration' },
  { value: 'LIFE-FIT', label: 'Lifetime Fitness', category: 'Reflection and Integration' },

  // Additional Requirements
  { value: 'FAD', label: 'Foreign Arts and Drama', category: 'Additional Requirements' },
];

// Grouped Gen-Ed options for easier rendering
export const GROUPED_GEN_ED_OPTIONS = GEN_ED_CATEGORIES.reduce((acc, category) => {
  acc[category] = GEN_ED_OPTIONS.filter(option => option.category === category);
  return acc;
}, {} as Record<GenEdCategory, GenEdOption[]>);

// Helper function to get gen-ed label by value
export const getGenEdLabel = (value: GenEdFulfillment): string => {
  const option = GEN_ED_OPTIONS.find(opt => opt.value === value);
  return option ? option.label : value;
};

// Helper function to get gen-ed category by value
export const getGenEdCategory = (value: GenEdFulfillment): GenEdCategory => {
  const option = GEN_ED_OPTIONS.find(opt => opt.value === value);
  return option ? option.category : 'Additional Requirements';
};

// Common departments for course creation
export const COMMON_DEPARTMENTS = [
  'COMP', 'MATH', 'PHYS', 'CHEM', 'BIOL', 'ENGL', 'HIST', 'POLI', 'PSYC', 'ECON',
  'SPAN', 'FREN', 'GERM', 'CHIN', 'JAPN', 'ARAB', 'ITAL', 'PORT', 'RUSS',
  'MUSC', 'ARTS', 'DRAM', 'PHIL', 'RELI', 'ANTH', 'SOCI', 'GEOG', 'GEOL',
  'ASTR', 'STAT', 'BUSI', 'NURS', 'EDUC', 'JOUR', 'COMM'
];

// Common credit values
export const COMMON_CREDIT_VALUES = [0.5, 1, 1.5, 2, 3, 4, 5, 6];

// Program types and their degree options
export const PROGRAM_TYPES = {
  'Major': {
    label: 'Major',
    degreeTypes: ['B.A.', 'B.S.'] as const,
    minCredits: 30,
    maxCredits: 75
  },
  'Minor': {
    label: 'Minor',
    degreeTypes: [null] as const,
    minCredits: 15,
    maxCredits: 30
  },
  'Certificate': {
    label: 'Certificate',
    degreeTypes: [null] as const,
    minCredits: 9,
    maxCredits: 24
  }
};

// Requirement section types
export const REQUIREMENT_SECTIONS = [
  'Gateway Requirements',
  'Core Requirements',
  'Additional Requirements'
] as const;