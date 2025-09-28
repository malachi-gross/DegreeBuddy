import type { Course } from '@/types/course';
import type { AdminCourse } from '@/types/admin';
import type { CourseFilterOptions } from '@/app/components/CourseFilters';

// Extract level from course number (e.g., "110" -> 1, "210" -> 2, "390" -> 3)
export function extractCourseLevel(courseNumber: string): number {
  const match = courseNumber.match(/^(\d)/);
  return match ? parseInt(match[1]) : 0;
}

// Extract level from course_id (e.g., "COMP 110" -> 1)
export function extractCourseLevelFromId(courseId: string): number {
  const parts = courseId.split(' ');
  if (parts.length >= 2) {
    return extractCourseLevel(parts[1]);
  }
  return 0;
}

// Check if a course has no prerequisites
export function hasNoRequisites(course: Course | AdminCourse): boolean {
  if ('requisites' in course) {
    // AdminCourse format
    return !course.requisites || course.requisites.length === 0;
  } else {
    // Regular Course format
    return !course.requisites || course.requisites.length === 0;
  }
}

// Normalize credits to number for comparison
export function normalizeCredits(credits: string | number | null): number {
  if (typeof credits === 'number') return credits;
  if (typeof credits === 'string') {
    const parsed = parseFloat(credits);
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

// Normalize gen ed fulfillments to array
export function normalizeGenEd(genEd: string[] | null | undefined): string[] {
  return genEd || [];
}

// Apply filters to regular Course array
export function filterCourses(
  courses: Course[],
  filters: CourseFilterOptions
): Course[] {
  return courses.filter(course => {
    // Department filter
    if (filters.department && course.department_code !== filters.department) {
      return false;
    }

    // Level filter
    if (filters.level !== undefined) {
      const courseLevel = extractCourseLevelFromId(course.course_id);
      if (courseLevel !== filters.level) {
        return false;
      }
    }

    // Gen Ed filter - course must fulfill at least one of the selected gen eds
    if (filters.genEd && filters.genEd.length > 0) {
      const genEdFulfillments = normalizeGenEd(course.gen_ed_fulfillments || course.gen_ed);
      const hasAtLeastOneGenEd = filters.genEd.some(selectedGenEd =>
        genEdFulfillments.includes(selectedGenEd)
      );
      if (!hasAtLeastOneGenEd) {
        return false;
      }
    }

    // Credits filter
    if (filters.credits !== undefined) {
      const courseCredits = normalizeCredits(course.credits);
      if (courseCredits !== filters.credits) {
        return false;
      }
    }

    // Grading status filter
    if (filters.gradingStatus && course.grading_status !== filters.gradingStatus) {
      return false;
    }

    // No requisites filter
    if (filters.noRequisites && !hasNoRequisites(course)) {
      return false;
    }

    return true;
  });
}

// Apply filters to AdminCourse array
export function filterAdminCourses(
  courses: AdminCourse[],
  filters: CourseFilterOptions
): AdminCourse[] {
  return courses.filter(course => {
    // Department filter
    if (filters.department && course.department !== filters.department) {
      return false;
    }

    // Level filter
    if (filters.level !== undefined) {
      const courseLevel = extractCourseLevel(course.courseNumber);
      if (courseLevel !== filters.level) {
        return false;
      }
    }

    // Gen Ed filter - course must fulfill at least one of the selected gen eds
    if (filters.genEd && filters.genEd.length > 0) {
      const hasAtLeastOneGenEd = filters.genEd.some(selectedGenEd =>
        course.genEdFulfillments.includes(selectedGenEd as any)
      );
      if (!hasAtLeastOneGenEd) {
        return false;
      }
    }

    // Credits filter
    if (filters.credits !== undefined) {
      if (course.credits !== filters.credits) {
        return false;
      }
    }

    // Grading status filter
    if (filters.gradingStatus && course.gradingStatus !== filters.gradingStatus) {
      return false;
    }

    // No requisites filter
    if (filters.noRequisites && !hasNoRequisites(course)) {
      return false;
    }

    return true;
  });
}

// Generic filter function that works with both types
export function applyCourseFilters<T extends Course | AdminCourse>(
  courses: T[],
  filters: CourseFilterOptions
): T[] {
  if (courses.length === 0) return courses;

  // Check the first item to determine the type
  const firstCourse = courses[0];
  if ('department' in firstCourse && 'courseNumber' in firstCourse) {
    // AdminCourse type
    return filterAdminCourses(courses as AdminCourse[], filters) as T[];
  } else {
    // Regular Course type
    return filterCourses(courses as Course[], filters) as T[];
  }
}