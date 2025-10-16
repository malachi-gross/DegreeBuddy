// app/components/planner/CourseSearch.tsx
'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Plus, Loader2 } from 'lucide-react';
import { courseApi } from '@/lib/api';
import { useSchedule } from '@/contexts/ScheduleContext';
import { useDebounce } from '@/lib/hooks';
import { PlannedCourse } from '@/types/planner';
import { cn } from '@/lib/utils';
import { findCourseRequirementMatches } from '@/lib/requirementTracking';
import { ValidationModal } from '@/app/components/ValidationModal';
import { CourseValidationResult } from '@/contexts/ScheduleContext';

interface CourseSelectorProps {
  onAddCourse?: (course: PlannedCourse) => void;
  targetSemesterId?: string;
  genEdFilter?: string;
}

export function CourseSelector({ onAddCourse, targetSemesterId, genEdFilter }: CourseSelectorProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebounce(searchQuery, 300);
  const [validationModal, setValidationModal] = useState<{
    isOpen: boolean;
    validation: CourseValidationResult | null;
    course: PlannedCourse | null;
  }>({ isOpen: false, validation: null, course: null });

  const { schedule, selectedPrograms, addCourseWithValidation } = useSchedule();

  const { data: courses, isLoading } = useQuery({
    queryKey: ['courses', 'search', debouncedQuery, genEdFilter],
    queryFn: () => courseApi.searchCourses(debouncedQuery, 20, genEdFilter),
    enabled: debouncedQuery.length > 2 || (!!genEdFilter && debouncedQuery.length >= 0),
  }) as { data: any[], isLoading: boolean };

  // Get count of each course in the schedule (for repeat checking)
  const scheduledCourseCounts = new Map<string, number>();
  schedule.semesters.forEach(sem => {
    sem.courses.forEach(c => {
      scheduledCourseCounts.set(c.course_id, (scheduledCourseCounts.get(c.course_id) || 0) + 1);
    });
  });

  const handleAddCourse = async (course: any, hasInstructorPermission: boolean = false) => {
    const plannedCourse: PlannedCourse = {
      course_id: course.course_id,
      name: course.name,
      credits: course.credits || '0',
      department_code: course.department_code,
      repeat_credit_limit: course.repeat_credit_limit,
    };

    // If we have a target semester, validate before adding
    if (targetSemesterId) {
      try {
        const validation = await addCourseWithValidation(targetSemesterId, plannedCourse, hasInstructorPermission);

        if (validation.isValid || validation.errors.length === 0) {
          // Course was added successfully, call onAddCourse if provided
          if (onAddCourse) {
            onAddCourse(plannedCourse);
          }
        }

        // Show validation modal for both success and failure
        setValidationModal({
          isOpen: true,
          validation,
          course: plannedCourse
        });
      } catch (error) {
        console.error('Error adding course:', error);
        setValidationModal({
          isOpen: true,
          validation: {
            isValid: false,
            errors: ['An error occurred while adding the course. Please try again.'],
            warnings: []
          },
          course: plannedCourse
        });
      }
    } else {
      // No validation, just add the course
      if (onAddCourse) {
        onAddCourse(plannedCourse);
      }
    }
  };

  const handleInstructorPermission = () => {
    if (validationModal.course) {
      // Retry adding the course with instructor permission
      handleAddCourse(validationModal.course, true);
    }
  };

  return (
    <div>
      <div className="relative mb-4">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={genEdFilter ? `Search within ${genEdFilter} courses or browse all below...` : "Search for courses to add..."}
          className="w-full pr-4 py-2 pl-12 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        {isLoading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
        )}
      </div>

      {genEdFilter && (
        <div className="mb-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
          <p className="text-sm text-blue-800">
            <strong>Showing courses that fulfill: {genEdFilter}</strong>
            {searchQuery ? ` (filtered by "${searchQuery}")` : ' (showing all available courses)'}
          </p>
        </div>
      )}

      {courses && courses.length > 0 && (
        <div className="space-y-2 max-h-[400px] overflow-y-auto">
          {courses.map((course: any) => {
            const courseCount = scheduledCourseCounts.get(course.course_id) || 0;
            const repeatLimit = course.repeat_credit_limit;

            // Check if course can still be added
            let isScheduled = false;
            if (courseCount > 0) {
              // If course is not repeatable (null/undefined), block after first instance
              if (repeatLimit === null || repeatLimit === undefined) {
                isScheduled = true;
              }
              // If course has a specific repeat limit (not 0), check if we've hit it
              else if (repeatLimit > 0 && courseCount >= repeatLimit) {
                isScheduled = true;
              }
              // If repeatLimit is 0 (unlimited), never block
            }

            const requirementMatches = findCourseRequirementMatches(course.course_id, selectedPrograms);
            const hasRequirementMatch = requirementMatches.length > 0;

            return (
              <div
                key={course.course_id}
                className={cn(
                  'flex items-center justify-between p-3 bg-white border rounded-lg',
                  isScheduled && 'opacity-50',
                  hasRequirementMatch && 'border-blue-300 bg-blue-50'
                )}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <div className="font-medium text-sm text-gray-900">{course.course_id}</div>
                    {hasRequirementMatch && (
                      <span className="px-2 py-0.5 text-xs bg-blue-100 text-blue-800 rounded-full">
                        Fulfills Requirements
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-700 truncate">{course.name}</div>
                  <div className="text-xs text-gray-700">
                    {course.credits} credits • {course.department_code}
                  </div>
                  {hasRequirementMatch && (
                    <div className="text-xs text-blue-600 mt-1">
                      {requirementMatches.flatMap(match => match.requirementTitles).slice(0, 2).join(', ')}
                      {requirementMatches.flatMap(match => match.requirementTitles).length > 2 && '...'}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => handleAddCourse(course)}
                  disabled={isScheduled}
                  className={cn(
                    'p-2 rounded transition-colors',
                    isScheduled
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                      : hasRequirementMatch
                        ? 'bg-blue-500 text-white hover:bg-blue-600'
                        : 'bg-gray-500 text-white hover:bg-gray-600'
                  )}
                  title={
                    isScheduled
                      ? (repeatLimit !== null && repeatLimit !== undefined && repeatLimit > 0)
                        ? `Can only be taken ${repeatLimit} time${repeatLimit > 1 ? 's' : ''} (already added ${courseCount})`
                        : 'Already in schedule'
                      : 'Add to schedule'
                  }
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {genEdFilter && courses && courses.length === 0 && !isLoading && (
        <div className="text-center py-8 text-gray-700">
          <p>No courses found that fulfill <strong>{genEdFilter}</strong></p>
          <p className="text-sm mt-1">Try searching for specific course names or departments</p>
        </div>
      )}

      <ValidationModal
        isOpen={validationModal.isOpen}
        onClose={() => setValidationModal({ isOpen: false, validation: null, course: null })}
        validation={validationModal.validation}
        courseId={validationModal.course?.course_id}
        onInstructorPermission={handleInstructorPermission}
      />
    </div>
  );
}