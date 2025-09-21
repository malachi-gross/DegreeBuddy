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
  { value: 'FC-AESTH', label: 'Aesthetic and Interpretive Analysis', category: 'Focus Capacities' },
  { value: 'FC-CREATE', label: 'Creative Expression, Practice, and Production', category: 'Focus Capacities' },
  { value: 'FC-PAST', label: 'Engagement with the Human Past', category: 'Focus Capacities' },
  { value: 'FC-VALUES', label: 'Ethical and Civic Values', category: 'Focus Capacities' },
  { value: 'FC-GLOBAL', label: 'Global Understanding and Engagement', category: 'Focus Capacities' },
  { value: 'FC-NATSCI', label: 'Natural Scientific Investigation', category: 'Focus Capacities' },
  { value: 'FC-POWER', label: 'Power and Society', category: 'Focus Capacities' },
  { value: 'FC-QUANT', label: 'Quantitative Reasoning', category: 'Focus Capacities' },
  { value: 'FC-KNOWING', label: 'Ways of Knowing', category: 'Focus Capacities' },
  { value: 'FC-LAB', label: 'Empirical Investigation Lab', category: 'Focus Capacities' },

  // Reflection and Integration
  { value: 'RESEARCH', label: 'Research and Discovery', category: 'Reflection and Integration' },
  { value: 'HI-INTERN', label: 'Internship', category: 'Reflection and Integration' },
  { value: 'HI-SERVICE', label: 'Public Service', category: 'Reflection and Integration' },
  { value: 'HI-PERFORM', label: 'Performance Creation or Production', category: 'Reflection and Integration' },
  { value: 'HI-LEARNTA', label: 'Undergraduate Learning Assistant', category: 'Reflection and Integration' },
  { value: 'HI-GENERAL', label: 'High-Impact Experience General', category: 'Reflection and Integration' },
  { value: 'HI-COIL', label: 'Collaborative Online International Learning', category: 'Reflection and Integration' },
  { value: 'COMMBEYOND', label: 'Communication Beyond Carolina', category: 'Reflection and Integration' },
  { value: 'INTERDISCI', label: 'Interdisciplinary', category: 'Reflection and Integration' },
  { value: 'LIFE-FIT', label: 'Lifetime Fitness', category: 'Reflection and Integration' },

  // Additional Requirements
  { value: 'FAD', label: 'Foundations of American Democracy', category: 'Additional Requirements' },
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
  'AAAD', 'AERO', 'AMST', 'ANTH', 'APPL', 'ARAB',
  'ARCH', 'ARMY', 'ARTH', 'ARTS', 'ASIA', 'ASTR',
  'BBSP', 'BCB', 'BCS', 'BIOC', 'BIOL', 'BIOS',
  'BMME', 'BUSI', 'CATA', 'CBMC', 'CBPH', 'CHEM',
  'CHER', 'CHIN', 'CHIP', 'CHWA', 'CLAR', 'CLAS',
  'CLSC', 'CMPL', 'COMM', 'COMP', 'CRMH', 'CZCH',
  'DATA', 'DENG', 'DHED', 'DHYG', 'DPET', 'DPMP',
  'DPOP', 'DRAM', 'DTCH', 'ECON', 'EDMX', 'EDUC',
  'EMES', 'ENDO', 'ENEC', 'ENGL', 'ENVR', 'EPID',
  'EURO', 'EXSS', 'FOLK', 'FREN', 'GEOG', 'GEOL',
  'GERM', 'GLBL', 'GNET', 'GOVT', 'GRAD', 'GREK',
  'GSLL', 'Graduate', 'HBEH', 'HEBR', 'HIST', 'HNUR',
  'HPM', 'HUNG', 'ICMU', 'IDST', 'INLS', 'ITAL',
  'JAPN', 'JWST', 'KOR', 'LATN', 'LAW', 'LFIT',
  'LGLA', 'LING', 'LTAM', 'MACD', 'MASC', 'MATH',
  'MCRO', 'MEJO', 'MHCH', 'MNGT', 'MTSC', 'MUSC',
  'NAVS', 'NBIO', 'NDSS', 'NSCI', 'NURS', 'NUTR',
  'OCCT', 'OCSC', 'OPER', 'ORAD', 'ORPA', 'ORTH',
  'PACE', 'PASC', 'PATH', 'PDF', 'PEDO', 'PERI',
  'PHCO', 'PHIL', 'PHRS', 'PHYA', 'PHYS', 'PLAN',
  'PLCY', 'PLSH', 'POLI', 'PORT', 'PROS', 'PRSN',
  'PSYC', 'PUBA', 'PUBH', 'PWAD', 'RADI', 'RECR',
  'RELI', 'ROML', 'RUSS', 'SCLL', 'SLAV', 'SOCI',
  'SOWO', 'SPAN', 'SPCL', 'SPHG', 'SPHS', 'STOR',
  'SWAH', 'TOXC', 'TURK', 'UKRN', 'URES', 'VIET',
  'WGST', 'WOLO', 'YORU'
];

// Common credit values
export const COMMON_CREDIT_VALUES = [1, 3, 4];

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