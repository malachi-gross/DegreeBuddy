import { Course } from '@/types/course';
import { courseApi } from '@/lib/api';

export interface CourseWithRequisites extends Course {
  requisites?: Array<{
    id: string;
    requisiteType: string;
    expression: any;
  }>;
}

class CourseCache {
  private cache = new Map<string, CourseWithRequisites>();
  private pendingFetches = new Map<string, Promise<CourseWithRequisites | null>>();

  async getCourse(courseId: string): Promise<CourseWithRequisites | null> {
    // Return from cache if available
    if (this.cache.has(courseId)) {
      return this.cache.get(courseId)!;
    }

    // Return pending fetch if already in progress
    if (this.pendingFetches.has(courseId)) {
      return this.pendingFetches.get(courseId)!;
    }

    // Start new fetch
    const fetchPromise = this.fetchCourse(courseId);
    this.pendingFetches.set(courseId, fetchPromise);

    try {
      const course = await fetchPromise;
      if (course) {
        this.cache.set(courseId, course);
      }
      return course;
    } finally {
      this.pendingFetches.delete(courseId);
    }
  }

  private async fetchCourse(courseId: string): Promise<CourseWithRequisites | null> {
    try {
      const course = await courseApi.getCourse(courseId);
      return course as CourseWithRequisites;
    } catch (error) {
      console.error(`Failed to fetch course ${courseId}:`, error);
      return null;
    }
  }

  async getMultipleCourses(courseIds: string[]): Promise<Map<string, CourseWithRequisites>> {
    const results = new Map<string, CourseWithRequisites>();

    // Fetch all courses in parallel
    const fetchPromises = courseIds.map(async (courseId) => {
      const course = await this.getCourse(courseId);
      if (course) {
        results.set(courseId, course);
      }
    });

    await Promise.all(fetchPromises);
    return results;
  }

  preloadCourses(courseIds: string[]): void {
    // Start fetching courses in the background without waiting
    courseIds.forEach((courseId) => {
      if (!this.cache.has(courseId) && !this.pendingFetches.has(courseId)) {
        this.getCourse(courseId).catch(() => {
          // Ignore errors in preloading
        });
      }
    });
  }

  invalidateCache(courseId?: string): void {
    if (courseId) {
      this.cache.delete(courseId);
      this.pendingFetches.delete(courseId);
    } else {
      this.cache.clear();
      this.pendingFetches.clear();
    }
  }

  getCacheStats(): { size: number; pending: number } {
    return {
      size: this.cache.size,
      pending: this.pendingFetches.size
    };
  }
}

// Export singleton instance
export const courseCache = new CourseCache();

// Helper functions for common operations
export async function validateCoursePrerequisites(
  courseId: string,
  semesterId: string,
  semesters: Array<{ id: string; courses: Array<{ course_id: string }> }>,
  transferCredits: Array<{ course_id: string }> = [],
  hasInstructorPermission: boolean = false
): Promise<{ isValid: boolean; errors: string[]; warnings: string[]; needsInstructorPermission?: boolean; instructorPermissionContext?: 'OR' | 'AND' }> {
  const course = await courseCache.getCourse(courseId);

  if (!course) {
    return {
      isValid: false,
      errors: [`Could not find course information for ${courseId}`],
      warnings: []
    };
  }

  // Get all courses from all semesters for the courseDetailsMap
  const allCourseIds = new Set<string>();
  semesters.forEach(sem => {
    sem.courses.forEach(c => allCourseIds.add(c.course_id));
  });
  transferCredits.forEach(c => allCourseIds.add(c.course_id));

  // Fetch all course details to build the map (for same_as_course_id resolution)
  const courseDetailsMap = await courseCache.getMultipleCourses(Array.from(allCourseIds));

  // Import validation function dynamically to avoid circular dependencies
  const { validatePrerequisites } = await import('./prerequisiteValidation');

  const validation = validatePrerequisites(courseId, semesterId, semesters, course, transferCredits, courseDetailsMap, hasInstructorPermission);

  return {
    isValid: validation.isValid,
    errors: validation.errors.map(e => e.message),
    warnings: validation.warnings.map(w => w.message),
    needsInstructorPermission: validation.needsInstructorPermission,
    instructorPermissionContext: validation.instructorPermissionContext
  };
}

export async function preloadScheduleCourses(
  semesters: Array<{ courses: Array<{ course_id: string }> }>
): Promise<void> {
  const allCourseIds = semesters.flatMap(sem => sem.courses.map(c => c.course_id));
  courseCache.preloadCourses(allCourseIds);
}