// app/components/planner/CourseCard.tsx
'use client';

import { PlannedCourse } from '@/types/planner';
import { useSchedule } from '@/contexts/ScheduleContext';
import { X, AlertCircle, CheckCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { findCourseRequirementMatches } from '@/lib/requirementTracking';

interface CourseCardProps {
  course: PlannedCourse;
  semesterId: string;
  onCourseClick?: (courseId: string) => void;
}

export function CourseCard({ course, semesterId, onCourseClick }: CourseCardProps) {
  const { removeCourse, selectedPrograms } = useSchedule();

  const requirementMatches = findCourseRequirementMatches(course.course_id, selectedPrograms);
  const hasRequirementMatch = requirementMatches.length > 0;

  return (
    <div
      onClick={() => onCourseClick?.(course.course_id)}
      className={cn(
        'bg-gray-50 p-2 rounded border flex items-center gap-2 group cursor-pointer hover:bg-gray-100 transition-colors',
        course.prereqsMet === false && 'border-red-300 bg-red-50 hover:bg-red-100'
      )}
    >

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-medium text-sm text-gray-900">{course.course_id}</span>
          {course.prereqsMet === false && (
            <div title="Missing prerequisites">
              <AlertCircle className="w-4 h-4 text-red-500" />
            </div>
          )}
          {hasRequirementMatch && (
            <div title="Fulfills program requirements">
              <CheckCircle className="w-4 h-4 text-green-500" />
            </div>
          )}
        </div>
        <p className="text-xs text-gray-700 truncate">{course.name}</p>
        <div className="flex items-center justify-between">
          <p className="text-xs text-gray-700">{course.credits} credits</p>
          {hasRequirementMatch && (
            <span className="text-xs text-green-600 font-medium">
              +{requirementMatches.length} req{requirementMatches.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>

      <button
        onClick={(e) => {
          e.stopPropagation();
          removeCourse(semesterId, course.course_id);
        }}
        className="opacity-0 group-hover:opacity-100 p-1 text-gray-700 hover:text-red-600 transition-all rounded hover:bg-red-50 ml-auto"
        title="Remove course from semester"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}