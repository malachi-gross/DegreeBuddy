// types/planner.ts
export interface Semester {
  id: string;
  year: number;
  term: 'Fall' | 'Spring' | 'Summer I' | 'Summer II';
  courses: PlannedCourse[];
}

export interface PlannedCourse {
  course_id: string;
  name: string;
  credits: string;
  department_code: string;
  prereqsMet?: boolean;
  warnings?: string[];
  repeat_credit_limit?: number | null;
}

export interface Schedule {
  id: string;
  name: string;
  semesters: Semester[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PrerequisiteCheck {
  course_id: string;
  canTake: boolean;
  missingPrereqs: string[];
  warnings: string[];
}

export interface ScheduleVersion {
  id: string;
  name: string;
  description?: string;
  savedAt: Date;
  scheduleData: {
    schedule: Schedule;
    selectedPrograms: any[]; // Will use Program type from program.ts
    transferCredits: any[];
    instructorPermissions: Record<string, string[]>;
  };
}