// types/gen-ed.ts
export interface GenEdCategory {
  id: number;
  category_code: string;
  category_name: string;
  description?: string;
  category_group: string;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface GenEdCategoryGroup {
  category_group: string;
  categories: GenEdCategory[];
}

export interface GenEdRequirement {
  id: string;
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  categoryGroup: string;
  isCompleted: boolean;
  fulfillingCourses: string[]; // All courses that CAN fulfill this requirement
  assignedCourse?: string; // The specific course assigned to fulfill this requirement
  conflictingRequirements?: string[]; // Other requirements this course could fulfill
  isConflicted?: boolean; // True if assigned course could fulfill other requirements
  availableCourses: GenEdCourseOption[];
}

export interface GenEdCourseOption {
  courseId: string;
  courseName: string;
  credits: string;
  isCompleted: boolean;
  department: string;
}

export interface GenEdProgress {
  totalRequirements: number;
  completedRequirements: number;
  categories: GenEdRequirement[];
  groupedCategories: Record<string, GenEdRequirement[]>;
}