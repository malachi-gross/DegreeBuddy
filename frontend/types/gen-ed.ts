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
  fulfillingCourses: string[];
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