export interface Program {
  id: number;
  program_id: string;
  name: string;
  program_type: 'Major' | 'Minor';
  degree_type: string | null;
  total_credit_hours: number | null;
  url: string | null;
  requirements?: Array<{
    id: string;
    title: string;
    isRequired: boolean;
    sectionType: string;
    requirements: Array<{
      id: string;
      name: string;
      expression: any;
    }>;
  }>;
}

export interface ProgramRequirement {
  id: number;
  requirement_type: 'gateway' | 'core' | 'elective' | 'allied_science';
  category_name: string | null;
  min_credits: number | null;
  min_courses: number | null;
  selection_notes: string | null;
  level_requirement: string | null;
  other_restrictions: string | null;
  courses: Array<{
    course_id: string;
    name: string;
    credits: string | null;
    is_required: boolean;
  }>;
}

export interface ProgramRequirements {
  program_id: string;
  requirements_by_type: {
    [key: string]: ProgramRequirement[];
  };
  all_requirements: ProgramRequirement[];
}

// Enhanced interfaces for complex requirement evaluation
export interface RequirementEvaluation {
  id: string;
  name: string;
  type: 'simple' | 'group' | 'level';
  isCompleted: boolean;
  completionStatus: RequirementCompletionStatus;
  options: RequirementOption[];
  description: string;
  requiredCount?: number;
  completedCount: number;
  expression: any; // Original expression for reference
}

export interface RequirementCompletionStatus {
  completed: number;
  required: number;
  percentage: number;
  isFullyCompleted: boolean;
  partiallyCompleted: boolean;
}

export interface RequirementOption {
  type: 'course' | 'level' | 'group';
  id: string;
  name: string;
  isCompleted: boolean;
  isRequired: boolean;
  credits?: number;
  alternatives?: RequirementOption[]; // For OR groups

  // For level requirements
  department?: string;
  minLevel?: number;
  maxLevel?: number;
  courseCount?: number;
  minCredits?: number;
  excludeCourses?: string[];
  matchingCourses?: string[]; // Courses that satisfy this level requirement
}

export interface LevelRequirementEvaluation {
  id: string;
  department: string;
  minLevel: number;
  maxLevel?: number;
  requiredCount: number;
  requiredCredits: number;
  completedCourses: string[];
  eligiblePlannedCourses: string[];
  remainingNeeded: number;
  isCompleted: boolean;
}
