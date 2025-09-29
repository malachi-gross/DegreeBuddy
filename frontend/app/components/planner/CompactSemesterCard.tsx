// app/components/planner/CompactSemesterCard.tsx
'use client';

import { useState } from 'react';
import { Semester } from '@/types/planner';
import { useSchedule } from '@/contexts/ScheduleContext';
import { Calendar, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { CourseCard } from './CourseCard';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { cn } from '@/lib/utils';

interface CompactSemesterCardProps {
  semester: Semester;
  onAddCourse: (semesterId: string) => void;
  isLast?: boolean;
}

export function CompactSemesterCard({ semester, onAddCourse, isLast = false }: CompactSemesterCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { removeSemester, getTotalCredits, schedule } = useSchedule();
  const totalCredits = getTotalCredits(semester.id);

  // Determine if this semester is part of the core 4-year plan or an extension
  const isExtensionSemester = () => {
    // Get the starting year from the first Fall semester
    const fallSemesters = schedule.semesters
      .filter(s => s.term === 'Fall')
      .sort((a, b) => a.year - b.year);

    if (fallSemesters.length === 0) return false;

    const startingYear = fallSemesters[0].year;
    const coreEndYear = startingYear + 3; // 4 academic years: startingYear, +1, +2, +3

    // Core plan includes:
    // Fall startingYear through Spring (startingYear + 4)
    if (semester.term === 'Fall') {
      return semester.year > coreEndYear;
    } else if (semester.term === 'Spring') {
      return semester.year > coreEndYear + 1;
    }

    // Summer sessions are always removable
    return true;
  };

  const { setNodeRef, isOver } = useDroppable({
    id: semester.id,
    data: { type: 'semester', semester },
  });

  const creditWarning = totalCredits > 18 || (totalCredits > 0 && totalCredits < 12);
  const isSummer = semester.term === 'Summer I' || semester.term === 'Summer II';

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex-shrink-0 bg-white rounded-lg shadow-sm border transition-all duration-200',
        // Desktop: Fixed widths, Mobile: Full width
        'w-full md:w-auto',
        isSummer ? 'md:w-48' : 'md:w-64',
        isOver && 'border-blue-500 bg-blue-50'
      )}
    >
      {/* Header */}
      <div
        className={cn(
          'p-3 border-b bg-gray-50 rounded-t-lg cursor-pointer',
          isSummer && 'bg-orange-50 border-orange-200'
        )}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Calendar className={cn('w-4 h-4', isSummer ? 'text-orange-600' : 'text-gray-700')} />
            <div>
              <h3 className={cn(
                'font-medium text-sm',
                isSummer ? 'text-orange-800' : 'text-gray-900'
              )}>
                {semester.term} {semester.year}
              </h3>
              <div className={cn(
                'text-xs',
                creditWarning ? 'text-amber-600' : isSummer ? 'text-orange-600' : 'text-gray-700'
              )}>
                {semester.courses.length} course{semester.courses.length !== 1 ? 's' : ''} • {totalCredits} credits
                {creditWarning && (
                  <span className="ml-1">
                    {totalCredits > 18 ? '(overload)' : totalCredits > 0 ? '(underload)' : ''}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center space-x-1">
            {isExtensionSemester() && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  removeSemester(semester.id);
                }}
                className="p-1 text-gray-400 hover:text-red-600 transition-colors"
                title={
                  semester.term === 'Summer I' || semester.term === 'Summer II'
                    ? "Remove summer session"
                    : "Remove extension semester"
                }
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
            {isExpanded ? (
              <ChevronUp className="w-4 h-4 text-gray-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gray-400" />
            )}
          </div>
        </div>
      </div>

      {/* Course List (Collapsible) */}
      <div
        className={cn(
          'transition-all duration-200 overflow-hidden',
          isExpanded ? 'max-h-96' : 'max-h-0'
        )}
      >
        <div className="p-3 flex flex-col h-full">
          {/* Scrollable Course List */}
          <div className="flex-1 overflow-y-auto max-h-64">
            <SortableContext
              items={semester.courses.map(c => c.course_id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2">
                {semester.courses.map((course) => (
                  <CourseCard
                    key={course.course_id}
                    course={course}
                    semesterId={semester.id}
                  />
                ))}
                {semester.courses.length === 0 && (
                  <div className="text-center py-4 text-gray-400 text-sm">
                    Drop courses here
                  </div>
                )}
              </div>
            </SortableContext>
          </div>

          {/* Add Course Button - Always visible at bottom */}
          <button
            onClick={() => onAddCourse(semester.id)}
            className="w-full mt-3 py-2 border-2 border-dashed border-gray-300 rounded-lg text-gray-700 hover:border-blue-500 hover:text-blue-600 transition-colors flex items-center justify-center gap-2 text-sm flex-shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Course
          </button>
        </div>
      </div>

      {/* Collapsed View Summary */}
      {!isExpanded && semester.courses.length > 0 && (
        <div className="p-3">
          <div className="text-xs text-gray-700">
            {semester.courses.slice(0, 3).map((course, index) => (
              <div key={course.course_id} className="truncate">
                {course.course_id}
              </div>
            ))}
            {semester.courses.length > 3 && (
              <div className="text-gray-400">
                +{semester.courses.length - 3} more...
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}