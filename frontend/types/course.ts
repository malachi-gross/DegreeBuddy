// types/course.ts
export interface Course {
  course_id: string;
  name: string;
  credits: string | null;
  description: string | null;
  department_code: string;
  gen_ed: string[] | null;
  gen_ed_fulfillments?: string[] | null;
  grading_status: string | null;
  same_as_course_id?: string | null;
  repeat_credit_limit?: number | null;
  requisites?: Array<{
    id: string;
    requisiteType: string;
    expression: any;
  }>;
}

export interface PrerequisiteGroup {
  prereq_group: number;
  is_corequisite: boolean;
  courses: Array<{
    course_id: string;
    name: string;
  }>;
}

export interface CoursePrerequisites {
  course_id: string;
  prerequisite_groups: PrerequisiteGroup[];
  corequisite_groups: PrerequisiteGroup[];
}

export interface Department {
  id: number;
  code: string;
  name: string | null;
  description?: string | null;
  course_count: number;
  created_at?: string;
  updated_at?: string;
}

export interface DepartmentFormData {
  code: string;
  name: string;
  description?: string;
}

export interface SearchResult extends Course {
  rank?: number;
}