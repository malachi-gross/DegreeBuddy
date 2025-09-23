// Admin-specific types for course and program management

// General Education Fulfillments
export type GenEdCategory = 'First-Year Foundations' | 'Focus Capacities' | 'Reflection and Integration' | 'Additional Requirements';

export type GenEdFulfillment =
  // First-Year Foundations
  | 'FY-THRIVE' | 'FY-DATA' | 'FY-SEMINAR' | 'FY-LAUNCH' | 'FY-WRITING'
  | 'GLBL-LANG'
  // Focus Capacities
  | 'FC-AESTH' | 'FC-CREATE' | 'FC-PAST' | 'FC-VALUES' | 'FC-GLOBAL'
  | 'FC-NATSCI' | 'FC-POWER' | 'FC-QUANT' | 'FC-KNOWING' | 'FC-LAB'
  // Reflection and Integration
  | 'RESEARCH' | 'HI-INTERN' | 'HI-SERVICE' | 'HI-PERFORM' | 'HI-LEARNTA'
  | 'HI-GENERAL' | 'HI-COIL' | 'COMMBEYOND' | 'INTERDISCI' | 'LIFE-FIT'
  // Additional Requirements
  | 'FAD';

export interface GenEdOption {
  value: GenEdFulfillment;
  label: string;
  category: GenEdCategory;
}

// Requisite System
export type RequisiteType = 'prerequisite' | 'corequisite' | 'pre_or_corequisite';

// Grade requirement types
export type MinimumGrade = 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C' | 'C-' | 'D+' | 'D' | 'D-' | 'F';

export interface CourseReference {
  id: string;
  department: string;
  number: string;
  name: string;
  minimumGrade?: MinimumGrade; // Optional minimum grade requirement
}

export interface RequisiteNode {
  id: string;
  type: 'course' | 'group';
  operator?: 'AND' | 'OR';
  course?: CourseReference;
  children?: RequisiteNode[];
}

export interface RequisiteRule {
  id: string;
  requisiteType: RequisiteType;
  expression: RequisiteNode;
}

// Course Management
export interface AdminCourse {
  id?: string;
  department: string;
  courseNumber: string;
  courseName: string;
  courseDescription: string;
  credits: number;
  gradingStatus: 'Letter Grade' | 'Pass/Fail';
  genEdFulfillments: GenEdFulfillment[];
  requisites: RequisiteRule[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CourseFormData {
  department: string;
  courseNumber: string;
  courseName: string;
  courseDescription: string;
  credits: number;
  gradingStatus: 'Letter Grade' | 'Pass/Fail';
  genEdFulfillments: GenEdFulfillment[];
  requisites: RequisiteRule[];
}

// Program Management
export type ProgramType = 'Major' | 'Minor';
export type DegreeType = 'B.A.' | 'B.S.' | null;
export type RequirementSectionType = 'Gateway Requirements' | 'Core Requirements' | 'Additional Requirements';

// Program Requirement Rules
export interface CourseSelection {
  courseId: string;
  department: string;
  courseNumber: string;
  courseName: string;
  credits: number;
  isRequired: boolean;
}

export interface ProgramRequirementRule {
  id: string;
  type: 'specific_courses' | 'choose_from_list' | 'level_requirement' | 'credit_requirement';

  // For specific courses
  courses?: CourseSelection[];

  // For choose_from_list
  selectCount?: number;
  courseOptions?: CourseSelection[];

  // For level_requirement
  minLevel?: number;
  courseCount?: number;
  department?: string;

  // For credit_requirement
  minCredits?: number;
  maxCredits?: number;

  // Common fields
  description: string;
  notes?: string;
}

export interface ProgramRequirementSection {
  id: string;
  sectionType: RequirementSectionType;
  title: string;
  description?: string;
  rules: ProgramRequirementRule[];
  totalCredits?: number;
  isRequired: boolean;
}

export interface AdminProgram {
  id?: string;
  programName: string;
  programType: ProgramType;
  degreeType: DegreeType;
  description: string;
  totalCreditsRequired: number;
  sections: ProgramRequirementSection[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProgramFormData {
  programName: string;
  programType: ProgramType;
  degreeType: DegreeType;
  description: string;
  totalCreditsRequired: number;
  sections: ProgramRequirementSection[];
}

// Search and Filtering
export interface CourseSearchFilters {
  department?: string;
  level?: number;
  genEd?: GenEdFulfillment;
  credits?: number;
  gradingStatus?: 'Letter Grade' | 'Pass/Fail';
}

export interface ProgramSearchFilters {
  programType?: ProgramType;
  degreeType?: DegreeType;
  minCredits?: number;
  maxCredits?: number;
}

// API Response Types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// Validation Types
export interface ValidationError {
  field: string;
  message: string;
}

export interface CourseValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: string[];
}

export interface ProgramValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: string[];
  totalCredits: number;
  sectionCredits: Record<string, number>;
}

// Activity Tracking Types
export type ActivityActionType = 'create' | 'update' | 'delete' | 'activate' | 'deactivate' | 'bulk_operation';
export type ActivityResourceType = 'course' | 'program' | 'department';

export interface AdminActivity {
  id: number;
  action_type: ActivityActionType;
  resource_type: ActivityResourceType;
  resource_id: string;
  resource_name: string;
  description: string;
  user_name: string;
  user_id: string;
  details?: Record<string, any>;
  previous_values?: Record<string, any>;
  new_values?: Record<string, any>;
  created_at: string;
}

export interface ActivityFilters {
  resource_type?: ActivityResourceType;
  action_type?: ActivityActionType;
  user_id?: string;
  days_back?: number;
  limit?: number;
  offset?: number;
}

export interface ActivityResponse {
  activities: AdminActivity[];
  total: number;
  limit: number;
  offset: number;
}

export interface ActivityStats {
  total_activities: number;
  courses_created: number;
  courses_updated: number;
  programs_created: number;
  programs_updated: number;
  courses_activated: number;
  courses_deactivated: number;
  programs_activated: number;
  programs_deactivated: number;
}

// Activity display helpers
export interface ActivityDisplay {
  icon: string;
  iconColor: string;
  backgroundColor: string;
  title: string;
  subtitle: string;
  relativeTime: string;
}