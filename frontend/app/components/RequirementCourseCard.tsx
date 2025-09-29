'use client';

import { useDraggable } from '@dnd-kit/core';
import { CheckCircle, Circle, GripVertical, Plus } from 'lucide-react';
import { CourseOption } from '@/lib/requirementTracking';
import { cn } from '@/lib/utils';

interface RequirementCourseCardProps {
  course: CourseOption;
  programId: string;
  requirementId: string;
  onAddCourse?: (courseId: string) => void;
}

export function RequirementCourseCard({
  course,
  programId,
  requirementId,
  onAddCourse
}: RequirementCourseCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id: `requirement-${programId}-${requirementId}-${course.courseId}`,
    data: {
      type: 'requirement-course',
      course: {
        course_id: course.courseId,
        name: course.courseName || course.courseId,
        credits: course.credits || '3',
        department_code: course.courseId.split(' ')[0] || 'MISC'
      },
      programId,
      requirementId
    },
    disabled: course.isCompleted
  });

  const style = transform ? {
    transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
  } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'flex items-center gap-3 p-3 rounded-lg border transition-all',
        course.isCompleted
          ? 'bg-green-50 border-green-200'
          : course.isRequired
          ? 'bg-red-50 border-red-200 hover:bg-red-100'
          : 'bg-gray-50 border-gray-200 hover:bg-gray-100',
        isDragging && 'opacity-50 shadow-lg ring-2 ring-blue-300',
        !course.isCompleted && 'cursor-grab active:cursor-grabbing'
      )}
      {...(!course.isCompleted ? attributes : {})}
      {...(!course.isCompleted ? listeners : {})}
    >
      <div className="flex items-center gap-2">
        {course.isCompleted ? (
          <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" />
        ) : (
          <Circle className="w-4 h-4 text-gray-400 flex-shrink-0" />
        )}
        {!course.isCompleted && (
          <GripVertical className="w-4 h-4 text-gray-400 flex-shrink-0" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className={cn(
            'font-medium text-sm',
            course.isCompleted ? 'text-green-900' : 'text-gray-900'
          )}>
            {course.courseId}
          </span>
          {course.isRequired && !course.isCompleted && (
            <span className="px-1.5 py-0.5 text-xs bg-red-100 text-red-700 rounded">
              Required
            </span>
          )}
        </div>

        {course.courseName && course.courseName !== course.courseId && (
          <p className={cn(
            'text-xs truncate',
            course.isCompleted ? 'text-green-700' : 'text-gray-700'
          )}>
            {course.courseName}
          </p>
        )}

        {course.credits && (
          <p className={cn(
            'text-xs',
            course.isCompleted ? 'text-green-600' : 'text-gray-700'
          )}>
            {course.credits} credits
          </p>
        )}
      </div>

      {!course.isCompleted && onAddCourse && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onAddCourse(course.courseId);
          }}
          className="p-1 text-gray-400 hover:text-blue-600 transition-colors"
          title="Add to schedule"
        >
          <Plus className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}