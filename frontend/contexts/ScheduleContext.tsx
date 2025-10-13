// contexts/ScheduleContext.tsx
'use client';

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { Semester, PlannedCourse, Schedule, ScheduleVersion } from '@/types/planner';
import { Program } from '@/types/program';
import { validateCoursePrerequisites, preloadScheduleCourses } from '@/lib/courseCache';
import { TransferCredit } from '@/app/components/TransferCreditManager';

export interface CourseValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  needsInstructorPermission?: boolean;
  instructorPermissionContext?: 'OR' | 'AND';
}

interface ScheduleContextType {
  schedule: Schedule;
  selectedPrograms: Program[];
  transferCredits: TransferCredit[];
  instructorPermissions: Map<string, Set<string>>;
  scheduleVersions: ScheduleVersion[];
  addSemester: () => void;
  removeSemester: (semesterId: string) => void;
  addCourse: (semesterId: string, course: PlannedCourse) => void;
  addCourseWithValidation: (semesterId: string, course: PlannedCourse, hasInstructorPermission?: boolean) => Promise<CourseValidationResult>;
  removeCourse: (semesterId: string, courseId: string) => void;
  moveCourse: (fromSemesterId: string, toSemesterId: string, courseId: string) => void;
  reorderCourses: (semesterId: string, newCourseOrder: PlannedCourse[]) => void;
  getCompletedCourses: (beforeSemesterId?: string) => string[];
  getTotalCredits: (semesterId: string) => number;
  addProgram: (program: Program) => void;
  removeProgram: (programId: string) => void;
  validateCourseAddition: (semesterId: string, courseId: string) => Promise<CourseValidationResult>;
  addTransferCredit: (credit: TransferCredit) => void;
  removeTransferCredit: (creditId: string) => void;
  setStartingYear: (year: number) => void;
  addSummerSemester: (year: number, session: 'Summer I' | 'Summer II') => void;
  getCurrentAcademicYear: () => number;
  addNextSemester: () => void;
  getLastSemester: () => Semester | null;
  addInstructorPermission: (semesterId: string, courseId: string) => void;
  removeInstructorPermission: (semesterId: string, courseId: string) => void;
  hasInstructorPermission: (semesterId: string, courseId: string) => boolean;
  saveScheduleVersion: (name: string, description?: string) => void;
  loadScheduleVersion: (versionId: string) => void;
  deleteScheduleVersion: (versionId: string) => void;
  renameScheduleVersion: (versionId: string, newName: string) => void;
  clearSchedule: () => void;
}

const ScheduleContext = createContext<ScheduleContextType | undefined>(undefined);

// localStorage keys
const STORAGE_KEYS = {
  SCHEDULE: 'pathfinder_schedule',
  SELECTED_PROGRAMS: 'pathfinder_selected_programs',
  TRANSFER_CREDITS: 'pathfinder_transfer_credits',
  INSTRUCTOR_PERMISSIONS: 'pathfinder_instructor_permissions',
  SCHEDULE_VERSIONS: 'pathfinder_schedule_versions',
} as const;

// Safe localStorage utilities for SSR compatibility
const storage = {
  get: (key: string) => {
    if (typeof window === 'undefined') return null;
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : null;
    } catch {
      return null;
    }
  },
  set: (key: string, value: any) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn('Failed to save to localStorage:', error);
    }
  },
  remove: (key: string) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.warn('Failed to remove from localStorage:', error);
    }
  }
};

// Helper function to generate 4 years of fall/spring semesters
function generateFourYearSchedule(startingYear: number): Semester[] {
  const semesters: Semester[] = [];

  for (let i = 0; i < 4; i++) {
    const year = startingYear + i;

    // Fall semester
    semesters.push({
      id: `fall-${year}`,
      year: year,
      term: 'Fall',
      courses: [],
    });

    // Spring semester (next calendar year)
    semesters.push({
      id: `spring-${year + 1}`,
      year: year + 1,
      term: 'Spring',
      courses: [],
    });
  }

  return semesters;
}

export function ScheduleProvider({ children }: { children: React.ReactNode }) {
  const currentYear = new Date().getFullYear();
  const defaultStartingYear = currentYear; // Default to current year

  // Initialize with defaults first to avoid hydration issues
  const [schedule, setSchedule] = useState<Schedule>({
    id: '1',
    name: 'My Plan',
    semesters: generateFourYearSchedule(defaultStartingYear),
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const [selectedPrograms, setSelectedPrograms] = useState<Program[]>([]);
  const [transferCredits, setTransferCredits] = useState<TransferCredit[]>([]);
  const [instructorPermissions, setInstructorPermissions] = useState<Map<string, Set<string>>>(new Map());
  const [scheduleVersions, setScheduleVersions] = useState<ScheduleVersion[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  // Load from localStorage after component mounts (client-side only)
  useEffect(() => {
    const savedSchedule = storage.get(STORAGE_KEYS.SCHEDULE);
    const savedPrograms = storage.get(STORAGE_KEYS.SELECTED_PROGRAMS);
    const savedCredits = storage.get(STORAGE_KEYS.TRANSFER_CREDITS);
    const savedPermissions = storage.get(STORAGE_KEYS.INSTRUCTOR_PERMISSIONS);
    const savedVersions = storage.get(STORAGE_KEYS.SCHEDULE_VERSIONS);

    if (savedSchedule) {
      setSchedule({
        ...savedSchedule,
        createdAt: new Date(savedSchedule.createdAt),
        updatedAt: new Date(savedSchedule.updatedAt),
      });
    }

    if (savedPrograms) {
      setSelectedPrograms(savedPrograms);
    }

    if (savedCredits) {
      setTransferCredits(savedCredits);
    }

    if (savedPermissions) {
      // Convert saved object back to Map<string, Set<string>>
      const permissionsMap = new Map<string, Set<string>>();
      Object.entries(savedPermissions).forEach(([semesterId, courseIds]) => {
        permissionsMap.set(semesterId, new Set(courseIds as string[]));
      });
      setInstructorPermissions(permissionsMap);
    }

    if (savedVersions) {
      // Parse dates in saved versions
      const versionsWithDates = savedVersions.map((v: any) => ({
        ...v,
        savedAt: new Date(v.savedAt),
        scheduleData: {
          ...v.scheduleData,
          schedule: {
            ...v.scheduleData.schedule,
            createdAt: new Date(v.scheduleData.schedule.createdAt),
            updatedAt: new Date(v.scheduleData.schedule.updatedAt),
          }
        }
      }));
      setScheduleVersions(versionsWithDates);
    }

    setIsHydrated(true);
  }, []);

  // Persist to localStorage whenever state changes (but only after hydration)
  useEffect(() => {
    if (isHydrated) {
      storage.set(STORAGE_KEYS.SCHEDULE, schedule);
    }
  }, [schedule, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      storage.set(STORAGE_KEYS.SELECTED_PROGRAMS, selectedPrograms);
    }
  }, [selectedPrograms, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      storage.set(STORAGE_KEYS.TRANSFER_CREDITS, transferCredits);
    }
  }, [transferCredits, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      // Convert Map<string, Set<string>> to plain object for storage
      const permissionsObj: Record<string, string[]> = {};
      instructorPermissions.forEach((courseIds, semesterId) => {
        permissionsObj[semesterId] = Array.from(courseIds);
      });
      storage.set(STORAGE_KEYS.INSTRUCTOR_PERMISSIONS, permissionsObj);
    }
  }, [instructorPermissions, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      storage.set(STORAGE_KEYS.SCHEDULE_VERSIONS, scheduleVersions);
    }
  }, [scheduleVersions, isHydrated]);

  const addSemester = useCallback(() => {
    const lastSemester = schedule.semesters[schedule.semesters.length - 1];
    let newYear = lastSemester.year;
    let newTerm: Semester['term'] = 'Fall';

    if (lastSemester.term === 'Fall') {
      newTerm = 'Spring';
      newYear += 1;
    } else if (lastSemester.term === 'Spring') {
      newTerm = 'Summer I';
    } else if (lastSemester.term === 'Summer I') {
      newTerm = 'Summer II';
    } else {
      newTerm = 'Fall';
    }

    const newSemester: Semester = {
      id: `${newTerm.toLowerCase().replace(' ', '-')}-${newYear}`,
      year: newYear,
      term: newTerm,
      courses: [],
    };

    setSchedule((prev) => ({
      ...prev,
      semesters: [...prev.semesters, newSemester],
      updatedAt: new Date(),
    }));
  }, [schedule.semesters]);

  const removeSemester = useCallback((semesterId: string) => {
    setSchedule((prev) => ({
      ...prev,
      semesters: prev.semesters.filter((s) => s.id !== semesterId),
      updatedAt: new Date(),
    }));
  }, []);

  const addCourse = useCallback((semesterId: string, course: PlannedCourse) => {
    setSchedule((prev) => ({
      ...prev,
      semesters: prev.semesters.map((sem) =>
        sem.id === semesterId
          ? { ...sem, courses: [...sem.courses, course] }
          : sem
      ),
      updatedAt: new Date(),
    }));
  }, []);

  const removeCourse = useCallback((semesterId: string, courseId: string) => {
    setSchedule((prev) => ({
      ...prev,
      semesters: prev.semesters.map((sem) =>
        sem.id === semesterId
          ? { ...sem, courses: sem.courses.filter((c) => c.course_id !== courseId) }
          : sem
      ),
      updatedAt: new Date(),
    }));
  }, []);

  const moveCourse = useCallback(
    (fromSemesterId: string, toSemesterId: string, courseId: string) => {
      const fromSemester = schedule.semesters.find((s) => s.id === fromSemesterId);
      const course = fromSemester?.courses.find((c) => c.course_id === courseId);

      if (!course) return;

      setSchedule((prev) => ({
        ...prev,
        semesters: prev.semesters.map((sem) => {
          if (sem.id === fromSemesterId) {
            return { ...sem, courses: sem.courses.filter((c) => c.course_id !== courseId) };
          }
          if (sem.id === toSemesterId) {
            return { ...sem, courses: [...sem.courses, course] };
          }
          return sem;
        }),
        updatedAt: new Date(),
      }));
    },
    [schedule.semesters]
  );

  const reorderCourses = useCallback((semesterId: string, newCourseOrder: PlannedCourse[]) => {
    setSchedule((prev) => ({
      ...prev,
      semesters: prev.semesters.map((sem) =>
        sem.id === semesterId
          ? { ...sem, courses: newCourseOrder }
          : sem
      ),
      updatedAt: new Date(),
    }));
  }, []);

  const getCompletedCourses = useCallback(
    (beforeSemesterId?: string): string[] => {
      const completedCourses: string[] = [];

      // Include transfer/placement credits as completed courses
      completedCourses.push(...transferCredits.map(credit => credit.course_id));

      for (const semester of schedule.semesters) {
        if (beforeSemesterId && semester.id === beforeSemesterId) {
          break;
        }
        completedCourses.push(...semester.courses.map((c) => c.course_id));
      }

      return completedCourses;
    },
    [schedule.semesters, transferCredits]
  );

  const getTotalCredits = useCallback((semesterId: string): number => {
    const semester = schedule.semesters.find((s) => s.id === semesterId);
    if (!semester) return 0;

    return semester.courses.reduce((total, course) => {
      const credits = parseInt(course.credits) || 0;
      return total + credits;
    }, 0);
  }, [schedule.semesters]);

  const addProgram = useCallback((program: Program) => {
    setSelectedPrograms((prev) => [...prev, program]);
  }, []);

  const removeProgram = useCallback((programId: string) => {
    setSelectedPrograms((prev) => prev.filter((p) => p.program_id !== programId));
  }, []);

  const addInstructorPermission = useCallback((semesterId: string, courseId: string) => {
    setInstructorPermissions((prev) => {
      const newMap = new Map(prev);
      const semesterPermissions = newMap.get(semesterId) || new Set<string>();
      semesterPermissions.add(courseId);
      newMap.set(semesterId, semesterPermissions);
      return newMap;
    });
  }, []);

  const removeInstructorPermission = useCallback((semesterId: string, courseId: string) => {
    setInstructorPermissions((prev) => {
      const newMap = new Map(prev);
      const semesterPermissions = newMap.get(semesterId);
      if (semesterPermissions) {
        semesterPermissions.delete(courseId);
        if (semesterPermissions.size === 0) {
          newMap.delete(semesterId);
        } else {
          newMap.set(semesterId, semesterPermissions);
        }
      }
      return newMap;
    });
  }, []);

  const hasInstructorPermission = useCallback((semesterId: string, courseId: string): boolean => {
    return instructorPermissions.get(semesterId)?.has(courseId) || false;
  }, [instructorPermissions]);

  const validateCourseAddition = useCallback(async (
    semesterId: string,
    courseId: string
  ): Promise<CourseValidationResult> => {
    try {
      const hasPermission = hasInstructorPermission(semesterId, courseId);
      const validation = await validateCoursePrerequisites(
        courseId,
        semesterId,
        schedule.semesters,
        transferCredits,
        hasPermission
      );
      return validation;
    } catch (error) {
      console.error('Error validating course prerequisites:', error);
      return {
        isValid: false,
        errors: ['Unable to validate course prerequisites. Please try again.'],
        warnings: []
      };
    }
  }, [schedule.semesters, transferCredits, hasInstructorPermission]);

  const addCourseWithValidation = useCallback(async (
    semesterId: string,
    course: PlannedCourse,
    hasInstructorPermissionOverride?: boolean
  ): Promise<CourseValidationResult> => {
    // Check if course is already in THIS semester
    const targetSemester = schedule.semesters.find(sem => sem.id === semesterId);
    const isInThisSemester = targetSemester?.courses.some(c => c.course_id === course.course_id);

    if (isInThisSemester) {
      return {
        isValid: false,
        errors: [`${course.course_id} is already in this semester. A course cannot be taken twice in the same semester.`],
        warnings: []
      };
    }

    // Count how many times this course already appears in the schedule
    const courseCount = schedule.semesters.reduce((count, sem) => {
      return count + sem.courses.filter(c => c.course_id === course.course_id).length;
    }, 0);

    // Check if course can be repeated
    const repeatLimit = course.repeat_credit_limit;

    // If course is not repeatable (null or undefined) and already exists once, block it
    if ((repeatLimit === null || repeatLimit === undefined) && courseCount > 0) {
      return {
        isValid: false,
        errors: [`${course.course_id} is already in your schedule and cannot be repeated for credit`],
        warnings: []
      };
    }

    // If course has a repeat limit (not 0 for unlimited) and we've hit the limit, block it
    if (repeatLimit !== null && repeatLimit !== undefined && repeatLimit > 0 && courseCount >= repeatLimit) {
      return {
        isValid: false,
        errors: [`${course.course_id} can only be taken ${repeatLimit} time${repeatLimit > 1 ? 's' : ''} for credit (already added ${courseCount} time${courseCount > 1 ? 's' : ''})`],
        warnings: []
      };
    }

    // If repeat limit is 0 (unlimited), allow any number of repetitions
    // No check needed - just continue to validation

    // If instructor permission override is provided, store it
    if (hasInstructorPermissionOverride) {
      addInstructorPermission(semesterId, course.course_id);
    }

    // Validate prerequisites
    const validation = await validateCourseAddition(semesterId, course.course_id);

    // If validation passes or only has warnings, add the course
    if (validation.isValid || validation.errors.length === 0) {
      addCourse(semesterId, course);
    }

    return validation;
  }, [schedule.semesters, validateCourseAddition, addCourse, addInstructorPermission]);

  const addTransferCredit = useCallback((credit: TransferCredit) => {
    setTransferCredits((prev) => [...prev, credit]);
  }, []);

  const removeTransferCredit = useCallback((creditId: string) => {
    setTransferCredits((prev) => prev.filter(credit => credit.id !== creditId));
  }, []);

  const setStartingYear = useCallback((year: number) => {
    setSchedule((prev) => ({
      ...prev,
      semesters: generateFourYearSchedule(year),
      updatedAt: new Date(),
    }));
  }, []);

  const addSummerSemester = useCallback((year: number, session: 'Summer I' | 'Summer II') => {
    const sessionId = `${session.toLowerCase().replace(' ', '-')}-${year}`;

    setSchedule((prev) => {
      // Check if this summer session already exists
      const existingSemester = prev.semesters.find(s => s.id === sessionId);
      if (existingSemester) {
        return prev;
      }

      const newSemester: Semester = {
        id: sessionId,
        year: year,
        term: session,
        courses: [],
      };

      // Insert summer semester in the correct chronological position
      const newSemesters = [...prev.semesters, newSemester];

      // Sort semesters chronologically
      newSemesters.sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;

        // Sort by term within the same year
        const termOrder = { 'Spring': 1, 'Summer I': 2, 'Summer II': 3, 'Fall': 4 };
        return (termOrder[a.term] || 0) - (termOrder[b.term] || 0);
      });

      return {
        ...prev,
        semesters: newSemesters,
        updatedAt: new Date(),
      };
    });
  }, []);

  const getCurrentAcademicYear = useCallback(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-based (0 = January)

    // Academic year starts in August (month 7)
    // If we're in Jan-July, we're in the spring of the academic year that started last fall
    // If we're in Aug-Dec, we're in the fall of the new academic year
    return currentMonth >= 7 ? currentYear : currentYear - 1;
  }, []);

  const getLastSemester = useCallback((): Semester | null => {
    if (schedule.semesters.length === 0) return null;

    // Sort semesters chronologically and get the last one
    const sortedSemesters = [...schedule.semesters].sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      const termOrder = { 'Spring': 1, 'Summer I': 2, 'Summer II': 3, 'Fall': 4 };
      return (termOrder[a.term] || 0) - (termOrder[b.term] || 0);
    });

    return sortedSemesters[sortedSemesters.length - 1];
  }, [schedule.semesters]);

  const addNextSemester = useCallback(() => {
    const lastSemester = getLastSemester();
    if (!lastSemester) return;

    let newYear = lastSemester.year;
    let newTerm: Semester['term'] = 'Fall';

    // Determine the next semester based on the last semester
    if (lastSemester.term === 'Fall') {
      newTerm = 'Spring';
      newYear += 1;
    } else if (lastSemester.term === 'Spring') {
      newTerm = 'Fall';
      // Stay in same year for Fall (Spring 2025 -> Fall 2025)
    } else if (lastSemester.term === 'Summer I') {
      newTerm = 'Fall';
      // Stay in same year for Fall (Summer I 2025 -> Fall 2025)
    } else if (lastSemester.term === 'Summer II') {
      newTerm = 'Fall';
      // Stay in same year for Fall (Summer II 2025 -> Fall 2025)
    }

    const newSemester: Semester = {
      id: `${newTerm.toLowerCase().replace(' ', '-')}-${newYear}`,
      year: newYear,
      term: newTerm,
      courses: [],
    };

    setSchedule((prev) => ({
      ...prev,
      semesters: [...prev.semesters, newSemester],
      updatedAt: new Date(),
    }));
  }, [getLastSemester]);

  const saveScheduleVersion = useCallback((name: string, description?: string) => {
    const permissionsObj: Record<string, string[]> = {};
    instructorPermissions.forEach((courseIds, semesterId) => {
      permissionsObj[semesterId] = Array.from(courseIds);
    });

    const newVersion: ScheduleVersion = {
      id: `version-${Date.now()}`,
      name,
      description,
      savedAt: new Date(),
      scheduleData: {
        schedule: { ...schedule },
        selectedPrograms: [...selectedPrograms],
        transferCredits: [...transferCredits],
        instructorPermissions: permissionsObj,
      },
    };

    setScheduleVersions((prev) => [newVersion, ...prev]);
  }, [schedule, selectedPrograms, transferCredits, instructorPermissions]);

  const loadScheduleVersion = useCallback((versionId: string) => {
    const version = scheduleVersions.find((v) => v.id === versionId);
    if (!version) return;

    const { scheduleData } = version;

    // Restore schedule
    setSchedule({
      ...scheduleData.schedule,
      updatedAt: new Date(),
    });

    // Restore programs
    setSelectedPrograms(scheduleData.selectedPrograms);

    // Restore transfer credits
    setTransferCredits(scheduleData.transferCredits);

    // Restore instructor permissions
    const permissionsMap = new Map<string, Set<string>>();
    Object.entries(scheduleData.instructorPermissions).forEach(([semesterId, courseIds]) => {
      permissionsMap.set(semesterId, new Set(courseIds));
    });
    setInstructorPermissions(permissionsMap);
  }, [scheduleVersions]);

  const deleteScheduleVersion = useCallback((versionId: string) => {
    setScheduleVersions((prev) => prev.filter((v) => v.id !== versionId));
  }, []);

  const renameScheduleVersion = useCallback((versionId: string, newName: string) => {
    setScheduleVersions((prev) =>
      prev.map((v) => (v.id === versionId ? { ...v, name: newName } : v))
    );
  }, []);

  const clearSchedule = useCallback(() => {
    setSchedule((prev) => ({
      ...prev,
      semesters: prev.semesters.map((sem) => ({ ...sem, courses: [] })),
      updatedAt: new Date(),
    }));
  }, []);

  return (
    <ScheduleContext.Provider
      value={{
        schedule,
        selectedPrograms,
        transferCredits,
        instructorPermissions,
        scheduleVersions,
        addSemester,
        removeSemester,
        addCourse,
        addCourseWithValidation,
        removeCourse,
        moveCourse,
        reorderCourses,
        getCompletedCourses,
        getTotalCredits,
        addProgram,
        removeProgram,
        validateCourseAddition,
        addTransferCredit,
        removeTransferCredit,
        setStartingYear,
        addSummerSemester,
        getCurrentAcademicYear,
        addNextSemester,
        getLastSemester,
        addInstructorPermission,
        removeInstructorPermission,
        hasInstructorPermission,
        saveScheduleVersion,
        loadScheduleVersion,
        deleteScheduleVersion,
        renameScheduleVersion,
        clearSchedule,
      }}
    >
      {children}
    </ScheduleContext.Provider>
  );
}

export const useSchedule = () => {
  const context = useContext(ScheduleContext);
  if (!context) {
    throw new Error('useSchedule must be used within a ScheduleProvider');
  }
  return context;
};