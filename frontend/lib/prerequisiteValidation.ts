import { Course } from '@/types/course';
import { PlannedCourse, Semester } from '@/types/planner';

export interface PrerequisiteValidation {
  courseId: string;
  isValid: boolean;
  errors: PrerequisiteError[];
  warnings: PrerequisiteWarning[];
  needsInstructorPermission?: boolean;
  instructorPermissionContext?: 'OR' | 'AND';
}

export interface PrerequisiteError {
  type: 'missing_prerequisite' | 'invalid_corequisite' | 'placement_error';
  message: string;
  missingCourses?: string[];
}

export interface PrerequisiteWarning {
  type: 'recommendation' | 'timing' | 'credit_limit';
  message: string;
}

export interface CourseWithRequisites extends Course {
  requisites?: {
    prerequisites?: any;
    corequisites?: any;
    restrictions?: any;
  };
}

/**
 * Expands a list of course IDs to include their "same as" equivalents.
 * For example, if STOR 435 is same as MATH 535, then having STOR 435
 * will also count as having MATH 535.
 */
function expandCoursesWithSameAs(
  courseIds: string[],
  courseDetailsMap: Map<string, CourseWithRequisites>
): string[] {
  const expanded = new Set<string>(courseIds);

  for (const courseId of courseIds) {
    const courseDetails = courseDetailsMap.get(courseId);
    if (courseDetails?.same_as_course_id) {
      expanded.add(courseDetails.same_as_course_id);
    }

    // Also check if any other course lists this course as their "same as"
    for (const [otherCourseId, otherCourse] of courseDetailsMap.entries()) {
      if (otherCourse.same_as_course_id === courseId) {
        expanded.add(otherCourseId);
      }
    }
  }

  return Array.from(expanded);
}

/**
 * Checks if an expression tree contains instructor permission and determines the context
 */
function checkForInstructorPermission(
  expression: any
): { hasPermission: boolean; context?: 'OR' | 'AND' } {
  if (!expression) {
    return { hasPermission: false };
  }

  // Check if this is the instructor permission course
  if (expression.type === 'course') {
    const courseId = expression.course?.id || expression.course_id || expression.courseId;
    if (courseId === 'INSTRUCTOR_PERMISSION') {
      return { hasPermission: true };
    }
  }

  // Check groups
  if (expression.type === 'group' && expression.children) {
    const childrenWithPermission = expression.children.filter((child: any) => {
      const result = checkForInstructorPermission(child);
      return result.hasPermission;
    });

    if (childrenWithPermission.length > 0) {
      // Determine context based on operator
      const operator = expression.operator;
      if (operator === 'OR') {
        return { hasPermission: true, context: 'OR' };
      } else if (operator === 'AND') {
        return { hasPermission: true, context: 'AND' };
      } else if (operator === 'CHOOSE_N') {
        // CHOOSE_N acts like OR for instructor permission
        return { hasPermission: true, context: 'OR' };
      }
      return { hasPermission: true, context: 'AND' };
    }
  }

  return { hasPermission: false };
}

export function validatePrerequisites(
  courseId: string,
  semesterId: string,
  semesters: Semester[],
  courseDetails?: CourseWithRequisites,
  transferCredits: Array<{ course_id: string }> = [],
  courseDetailsMap?: Map<string, CourseWithRequisites>,
  hasInstructorPermission: boolean = false
): PrerequisiteValidation {
  const errors: PrerequisiteError[] = [];
  const warnings: PrerequisiteWarning[] = [];

  if (!courseDetails?.requisites || !Array.isArray(courseDetails.requisites)) {
    return {
      courseId,
      isValid: true,
      errors,
      warnings
    };
  }

  let completedCourses = getCompletedCoursesBeforeSemester(semesterId, semesters, transferCredits);
  let concurrentCourses = getConcurrentCourses(semesterId, semesters);

  // Expand course lists to include "same as" equivalents if we have the course details map
  if (courseDetailsMap) {
    completedCourses = expandCoursesWithSameAs(completedCourses, courseDetailsMap);
    concurrentCourses = expandCoursesWithSameAs(concurrentCourses, courseDetailsMap);
  }

  // Check if expression contains instructor permission
  let needsInstructorPermission = false;
  let instructorPermissionContext: 'OR' | 'AND' | undefined = undefined;

  // Process each requisite rule
  for (const requisite of courseDetails.requisites) {
    const { requisiteType, expression } = requisite;

    // Check if this expression contains instructor permission
    const permissionInfo = checkForInstructorPermission(expression);
    if (permissionInfo.hasPermission) {
      needsInstructorPermission = true;
      instructorPermissionContext = permissionInfo.context;
    }

    switch (requisiteType) {
      case 'prerequisite':
        // Prerequisites must be completed before this semester
        const prereqValidation = validateRequisiteExpression(
          expression,
          completedCourses,
          [], // No concurrent courses allowed for prerequisites
          hasInstructorPermission
        );

        if (!prereqValidation.isValid) {
          errors.push({
            type: 'missing_prerequisite',
            message: `Missing prerequisites: ${prereqValidation.missingCourses.join(', ')}`,
            missingCourses: prereqValidation.missingCourses
          });
        }
        break;

      case 'pre_or_corequisite':
        // Can be completed before OR taken concurrently
        const preOrCoreqValidation = validateRequisiteExpression(
          expression,
          completedCourses,
          concurrentCourses,
          hasInstructorPermission
        );

        if (!preOrCoreqValidation.isValid) {
          errors.push({
            type: 'missing_prerequisite',
            message: `Missing pre-or-corequisites: ${preOrCoreqValidation.missingCourses.join(', ')}`,
            missingCourses: preOrCoreqValidation.missingCourses
          });
        }
        break;

      case 'corequisite':
        // Must be taken concurrently (same semester)
        const coreqValidation = validateRequisiteExpression(
          expression,
          [], // No completed courses count for corequisites
          concurrentCourses,
          hasInstructorPermission
        );

        if (!coreqValidation.isValid) {
          errors.push({
            type: 'invalid_corequisite',
            message: `Missing corequisites: ${coreqValidation.missingCourses.join(', ')}`,
            missingCourses: coreqValidation.missingCourses
          });
        }
        break;

      default:
        // Handle any other requisite types as prerequisites
        const defaultValidation = validateRequisiteExpression(
          expression,
          completedCourses,
          [],
          hasInstructorPermission
        );

        if (!defaultValidation.isValid) {
          errors.push({
            type: 'missing_prerequisite',
            message: `Missing requirements: ${defaultValidation.missingCourses.join(', ')}`,
            missingCourses: defaultValidation.missingCourses
          });
        }
        break;
    }
  }

  // Check credit limits
  const semesterCredits = calculateSemesterCredits(semesterId, semesters);
  const courseCredits = parseInt(courseDetails.credits || '0') || 0;

  if (semesterCredits + courseCredits > 18) {
    warnings.push({
      type: 'credit_limit',
      message: `Adding this course would result in ${semesterCredits + courseCredits} credits. Consider the credit limit.`
    });
  }

  // If there are errors and instructor permission is available, return special validation state
  const result: PrerequisiteValidation = {
    courseId,
    isValid: errors.length === 0,
    errors,
    warnings
  };

  // Add instructor permission info if available and there are errors
  if (needsInstructorPermission && errors.length > 0 && !hasInstructorPermission) {
    result.needsInstructorPermission = true;
    result.instructorPermissionContext = instructorPermissionContext;
  }

  return result;
}

export function validateBulkPrerequisites(
  semesters: Semester[],
  courseDetailsMap: Map<string, CourseWithRequisites>
): Map<string, PrerequisiteValidation> {
  const validations = new Map<string, PrerequisiteValidation>();

  for (const semester of semesters) {
    for (const course of semester.courses) {
      const courseDetails = courseDetailsMap.get(course.course_id);
      const validation = validatePrerequisites(
        course.course_id,
        semester.id,
        semesters,
        courseDetails,
        [],
        courseDetailsMap // Pass the map so "same as" courses are considered
      );
      validations.set(`${semester.id}-${course.course_id}`, validation);
    }
  }

  return validations;
}

function validateRequisiteExpression(
  expression: any,
  completedCourses: string[],
  concurrentCourses: string[],
  hasInstructorPermission: boolean = false
): { isValid: boolean; missingCourses: string[] } {
  if (!expression) {
    return { isValid: true, missingCourses: [] };
  }

  const allAvailableCourses = [...completedCourses, ...concurrentCourses];

  switch (expression.type) {
    case 'course':
      // Handle the actual API structure with expression.course.id
      const courseId = expression.course?.id || expression.course_id || expression.courseId;
      if (!courseId) {
        return { isValid: true, missingCourses: [] };
      }

      // Instructor permission always satisfies itself
      if (courseId === 'INSTRUCTOR_PERMISSION') {
        return { isValid: hasInstructorPermission, missingCourses: hasInstructorPermission ? [] : [courseId] };
      }

      if (allAvailableCourses.includes(courseId)) {
        return { isValid: true, missingCourses: [] };
      }
      return { isValid: false, missingCourses: [courseId] };

    case 'group':
      // Handle group expressions with operators
      const groupResults = expression.children?.map((child: any) =>
        validateRequisiteExpression(child, completedCourses, concurrentCourses, hasInstructorPermission)
      ) || [];

      switch (expression.operator) {
        case 'AND':
          const andMissing = groupResults.flatMap((result: any) => result.missingCourses);
          const andValid = groupResults.every((result: any) => result.isValid);
          return { isValid: andValid, missingCourses: andMissing };

        case 'OR':
          const orValid = groupResults.some((result: any) => result.isValid);
          const orMissing = orValid ? [] : groupResults[0]?.missingCourses || [];
          return { isValid: orValid, missingCourses: orMissing };

        case 'CHOOSE_N':
          const validCount = groupResults.filter((result: any) => result.isValid).length;
          const requiredCount = expression.selectCount || 1;

          if (validCount >= requiredCount) {
            return { isValid: true, missingCourses: [] };
          }

          const needed = requiredCount - validCount;
          const availableOptions = groupResults
            .filter((result: any) => !result.isValid)
            .slice(0, needed)
            .flatMap((result: any) => result.missingCourses);

          return { isValid: false, missingCourses: availableOptions };

        default:
          // Default to AND behavior
          const defaultMissing = groupResults.flatMap((result: any) => result.missingCourses);
          const defaultValid = groupResults.every((result: any) => result.isValid);
          return { isValid: defaultValid, missingCourses: defaultMissing };
      }

    case 'and':
      const andResults = expression.children?.map((child: any) =>
        validateRequisiteExpression(child, completedCourses, concurrentCourses, hasInstructorPermission)
      ) || [];

      const andMissing = andResults.flatMap((result: any) => result.missingCourses);
      const andValid = andResults.every((result: any) => result.isValid);

      return { isValid: andValid, missingCourses: andMissing };

    case 'or':
      const orResults = expression.children?.map((child: any) =>
        validateRequisiteExpression(child, completedCourses, concurrentCourses, hasInstructorPermission)
      ) || [];

      const orValid = orResults.some((result: any) => result.isValid);
      const orMissing = orValid ? [] : orResults[0]?.missingCourses || [];

      return { isValid: orValid, missingCourses: orMissing };

    case 'count':
      const countResults = expression.children?.map((child: any) =>
        validateRequisiteExpression(child, completedCourses, concurrentCourses, hasInstructorPermission)
      ) || [];

      const validCount = countResults.filter((result: any) => result.isValid).length;
      const requiredCount = expression.min || 1;

      if (validCount >= requiredCount) {
        return { isValid: true, missingCourses: [] };
      }

      const needed = requiredCount - validCount;
      const availableOptions = countResults
        .filter((result: any) => !result.isValid)
        .slice(0, needed)
        .flatMap((result: any) => result.missingCourses);

      return { isValid: false, missingCourses: availableOptions };

    default:
      return { isValid: true, missingCourses: [] };
  }
}

function getCompletedCoursesBeforeSemester(
  semesterId: string,
  semesters: Semester[],
  transferCredits: Array<{ course_id: string }> = []
): string[] {
  const completedCourses: string[] = [];

  // Include transfer credits as completed courses
  completedCourses.push(...transferCredits.map(c => c.course_id));

  for (const semester of semesters) {
    if (semester.id === semesterId) {
      break;
    }
    completedCourses.push(...semester.courses.map(c => c.course_id));
  }

  return completedCourses;
}

function getConcurrentCourses(semesterId: string, semesters: Semester[]): string[] {
  const semester = semesters.find(s => s.id === semesterId);
  return semester?.courses.map(c => c.course_id) || [];
}

function calculateSemesterCredits(semesterId: string, semesters: Semester[]): number {
  const semester = semesters.find(s => s.id === semesterId);
  if (!semester) return 0;

  return semester.courses.reduce((total, course) => {
    const credits = parseInt(course.credits) || 0;
    return total + credits;
  }, 0);
}

export function getPrerequisiteSuggestions(
  missingCourses: string[],
  semesters: Semester[]
): string[] {
  const availableSemesters = semesters.map(s => s.id);
  return missingCourses.filter(courseId =>
    !semesters.some(sem => sem.courses.some(c => c.course_id === courseId))
  );
}