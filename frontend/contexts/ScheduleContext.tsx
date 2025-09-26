// contexts/ScheduleContext.tsx
'use client';

import React, { createContext, useContext, useState, useCallback } from 'react';
import { Semester, PlannedCourse, Schedule } from '@/types/planner';
import { Program } from '@/types/program';
import { validateCoursePrerequisites, preloadScheduleCourses } from '@/lib/courseCache';
import { TransferCredit } from '@/app/components/TransferCreditManager';

export interface CourseValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

interface ScheduleContextType {
  schedule: Schedule;
  selectedPrograms: Program[];
  transferCredits: TransferCredit[];
  addSemester: () => void;
  removeSemester: (semesterId: string) => void;
  addCourse: (semesterId: string, course: PlannedCourse) => void;
  addCourseWithValidation: (semesterId: string, course: PlannedCourse) => Promise<CourseValidationResult>;
  removeCourse: (semesterId: string, courseId: string) => void;
  moveCourse: (fromSemesterId: string, toSemesterId: string, courseId: string) => void;
  getCompletedCourses: (beforeSemesterId?: string) => string[];
  getTotalCredits: (semesterId: string) => number;
  addProgram: (program: Program) => void;
  removeProgram: (programId: string) => void;
  validateCourseAddition: (semesterId: string, courseId: string) => Promise<CourseValidationResult>;
  addTransferCredit: (credit: TransferCredit) => void;
  removeTransferCredit: (creditId: string) => void;
}

const ScheduleContext = createContext<ScheduleContextType | undefined>(undefined);

export function ScheduleProvider({ children }: { children: React.ReactNode }) {
  const [schedule, setSchedule] = useState<Schedule>({
    id: '1',
    name: 'My Schedule',
    semesters: [
      {
        id: 'fall-2024',
        year: 2024,
        term: 'Fall',
        courses: [],
      },
      {
        id: 'spring-2025',
        year: 2025,
        term: 'Spring',
        courses: [],
      },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const [selectedPrograms, setSelectedPrograms] = useState<Program[]>([]);
  const [transferCredits, setTransferCredits] = useState<TransferCredit[]>([]);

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

  const validateCourseAddition = useCallback(async (
    semesterId: string,
    courseId: string
  ): Promise<CourseValidationResult> => {
    try {
      const validation = await validateCoursePrerequisites(courseId, semesterId, schedule.semesters, transferCredits);
      return validation;
    } catch (error) {
      console.error('Error validating course prerequisites:', error);
      return {
        isValid: false,
        errors: ['Unable to validate course prerequisites. Please try again.'],
        warnings: []
      };
    }
  }, [schedule.semesters, transferCredits]);

  const addCourseWithValidation = useCallback(async (
    semesterId: string,
    course: PlannedCourse
  ): Promise<CourseValidationResult> => {
    // Check if course is already in schedule
    const existingCourse = schedule.semesters.some(sem =>
      sem.courses.some(c => c.course_id === course.course_id)
    );

    if (existingCourse) {
      return {
        isValid: false,
        errors: [`${course.course_id} is already in your schedule`],
        warnings: []
      };
    }

    // Validate prerequisites
    const validation = await validateCourseAddition(semesterId, course.course_id);

    // If validation passes or only has warnings, add the course
    if (validation.isValid || validation.errors.length === 0) {
      addCourse(semesterId, course);
    }

    return validation;
  }, [schedule.semesters, validateCourseAddition, addCourse]);

  const addTransferCredit = useCallback((credit: TransferCredit) => {
    setTransferCredits((prev) => [...prev, credit]);
  }, []);

  const removeTransferCredit = useCallback((creditId: string) => {
    setTransferCredits((prev) => prev.filter(credit => credit.id !== creditId));
  }, []);

  return (
    <ScheduleContext.Provider
      value={{
        schedule,
        selectedPrograms,
        transferCredits,
        addSemester,
        removeSemester,
        addCourse,
        addCourseWithValidation,
        removeCourse,
        moveCourse,
        getCompletedCourses,
        getTotalCredits,
        addProgram,
        removeProgram,
        validateCourseAddition,
        addTransferCredit,
        removeTransferCredit,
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